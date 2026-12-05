import { createElement } from "react";
import { build } from "vite";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  renderDocument,
  type ClientAssets,
  type ApodizeConfig,
  type ServerData,
} from "./index.ts";
import { loadConfig } from "./config.ts";
import { renderToHtml } from "./render.ts";

const clientOutput = "dist/apodize-client";
const viteOutput = "dist/vite";
const serverOutput = "dist/apodize-server";
const workerOutput = "dist/apodize-worker";
const assetsManifest = "dist/.apodize/client-assets.json";

async function buildClient(
  outputDirectory = clientOutput,
  manifestPath: string | null = assetsManifest,
): Promise<ClientAssets> {
  const result = await build({
    configFile: "vite.config.ts",
    build: {
      outDir: outputDirectory,
      emptyOutDir: true,
      copyPublicDir: true,
      target: "es2022",
      minify: "esbuild",
      cssMinify: true,
      sourcemap: false,
      rollupOptions: { input: "src/main.tsx" },
    },
  });
  const bundles = Array.isArray(result)
    ? result
    : result && "output" in result
      ? [result]
      : [];
  const output = bundles.flatMap((bundle) => bundle.output);
  const entry = output.find((file) => file.type === "chunk" && file.isEntry);
  if (!entry || entry.type !== "chunk") {
    throw new Error("apodize client build did not produce an entry bundle");
  }
  const assets: ClientAssets = {
    script: `/${entry.fileName}`,
    styles: output
      .filter((file) => file.type === "asset" && file.fileName.endsWith(".css"))
      .map((file) => `/${file.fileName}`),
  };
  if (manifestPath) {
    await mkdir(dirname(resolve(manifestPath)), { recursive: true });
    await writeFile(resolve(manifestPath), JSON.stringify(assets));
  }
  return assets;
}

async function readAssets(manifestPath: string): Promise<ClientAssets> {
  const value: unknown = JSON.parse(
    await readFile(resolve(manifestPath), "utf8"),
  );
  if (
    !value ||
    typeof value !== "object" ||
    !("script" in value) ||
    typeof value.script !== "string" ||
    !("styles" in value) ||
    !Array.isArray(value.styles) ||
    !value.styles.every((style) => typeof style === "string")
  ) {
    throw new Error(`Invalid apodize client manifest: ${manifestPath}`);
  }
  return { script: value.script, styles: value.styles };
}

async function buildVite(config: ApodizeConfig): Promise<void> {
  if (
    config.routes.some(
      (route) =>
        route.mode === "ssg" && route.guards?.length,
    )
  ) {
    throw new Error("SSG routes cannot use route or global guards.");
  }
  const assets = await buildClient(viteOutput, null);
  for (const route of config.routes) {
    const outputPath =
      route.path === "/" ? "index.html" : `${route.path.slice(1)}/index.html`;
    const output = resolve(viteOutput, outputPath);
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, renderDocument(config, route, assets));
  }
}

async function buildServer(config: ApodizeConfig): Promise<void> {
  await build({
    configFile: "vite.config.ts",
    build: {
      outDir: serverOutput,
      emptyOutDir: true,
      copyPublicDir: false,
      ssr: config.serverEntry,
      target: "es2022",
      minify: "esbuild",
      sourcemap: false,
      rollupOptions: {
        output: { entryFileNames: "apodize-server.js" },
      },
    },
  });
}

async function generateStaticPages(
  config: ApodizeConfig,
  assets: ClientAssets,
  outputDirectory = clientOutput,
  rejectSsrRoutes = false,
): Promise<void> {
  const serverEntry = pathToFileURL(
    resolve(serverOutput, "apodize-server.js"),
  ).href;
  const { default: App } = await import(serverEntry);
  for (const route of config.routes) {
    if (route.mode === "ssr") {
      if (rejectSsrRoutes) {
        throw new Error(
          `static builds cannot include SSR route ${route.path}; use SSG or CSR for Pages.`,
        );
      }
      continue;
    }
    if (route.mode === "ssg" && route.guards?.length) {
      throw new Error(`SSG route ${route.path} cannot use guards.`);
    }
    const context = { pathname: route.path, headers: {} };
    const data: ServerData =
      route.mode === "ssg" && route.getData ? await route.getData(context) : {};
    const markup =
      route.mode === "ssg"
        ? await renderToHtml(createElement(App, { pathname: route.path }))
        : "";
    const html = renderDocument(config, route, assets, markup, data);
    const outputPath =
      route.path === "/" ? "index.html" : `${route.path.slice(1)}/index.html`;
    const output = resolve(outputDirectory, outputPath);
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, html);
  }
}

function importPath(from: string, target: string): string {
  const path = relative(dirname(from), target).split(sep).join("/");
  return path.startsWith(".") ? path : `./${path}`;
}

async function buildWorker(config: ApodizeConfig): Promise<void> {
  const entry = resolve("dist/.apodize/worker-entry.ts");
  const assets = await readAssets(assetsManifest);
  const packageJson = JSON.parse(
    await readFile(resolve("package.json"), "utf8"),
  ) as { name?: unknown };
  const name =
    typeof packageJson.name === "string"
      ? packageJson.name.toLowerCase().replace(/[^a-z0-9-]/g, "-")
      : "apodize-app";
  const imports = [
    `import config from "${importPath(entry, resolve("apodize.config.ts"))}";`,
    `import App from "${importPath(entry, resolve(config.serverEntry))}";`,
    `import { createApodizeWorker } from "${importPath(
      entry,
      fileURLToPath(
        new URL(
          `./worker${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`,
          import.meta.url,
        ),
      ),
    )}";`,
    `export default createApodizeWorker(config, App, ${JSON.stringify(assets)});`,
  ].join("\n");
  await mkdir(dirname(entry), { recursive: true });
  await writeFile(entry, imports);
  try {
    await build({
      configFile: "vite.config.ts",
      ssr: { noExternal: true },
      build: {
        outDir: workerOutput,
        emptyOutDir: true,
        copyPublicDir: false,
        ssr: entry,
        target: "es2022",
        minify: "esbuild",
        sourcemap: false,
        rollupOptions: {
          output: {
            format: "es",
            entryFileNames: "apodize-worker.js",
            chunkFileNames: "chunks/[name]-[hash].js",
          },
        },
      },
    });
  } finally {
    await rm(entry, { force: true });
  }

  const wranglerConfig = {
    name,
    main: "./apodize-worker.js",
    compatibility_date: new Date().toISOString().slice(0, 10),
    assets: {
      directory: "../apodize-client",
      binding: "ASSETS",
      run_worker_first: true,
    },
  };
  await writeFile(
    resolve(workerOutput, "wrangler.jsonc"),
    `${JSON.stringify(wranglerConfig, null, 2)}\n`,
  );
}

async function buildApodize(
  config: ApodizeConfig,
  target: "all" | "node" | "pages" | "worker",
): Promise<void> {
  if (target === "pages" && config.routes.some(({ mode }) => mode === "ssr")) {
    const route = config.routes.find(({ mode }) => mode === "ssr");
    throw new Error(
      `static builds cannot include SSR route ${route?.path}; use SSG or CSR for Pages.`,
    );
  }
  await buildClient();
  await buildServer(config);
  const assets = await readAssets(assetsManifest);
  await generateStaticPages(config, assets, clientOutput, target === "pages");
  if (target === "all" || target === "worker") {
    await buildWorker(config);
  }
}

const config = await loadConfig();
const command = process.argv[2] ?? "all";
function isBuildTarget(
  value: string,
): value is "all" | "node" | "pages" | "worker" {
  return ["all", "node", "pages", "worker"].includes(value);
}

if (command === "client") {
  await buildClient();
} else if (command === "server") {
  await buildServer(config);
} else if (command === "ssg") {
  await generateStaticPages(config, await readAssets(assetsManifest));
} else if (command === "vite") {
  await buildVite(config);
} else if (isBuildTarget(command)) {
  await buildApodize(config, command);
} else {
  throw new Error(
    "Use apodize build [--target all|node|pages|worker], or build.ts with client, server, ssg, or vite",
  );
}
