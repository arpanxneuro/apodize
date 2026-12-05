import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import fastifyStatic from "@fastify/static";
import { createElement } from "react";
import type { ComponentType } from "react";
import type { FastifyReply } from "fastify";
import { performance } from "node:perf_hooks";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  evaluateRouteGuards,
  renderDocument,
  resolveRoute,
  type ClientAssets,
  type ApodizeConfig,
  type RouteContext,
  type ServerData,
} from "./index.ts";
import { loadConfig } from "./config.ts";
import { renderToHtml } from "./render.ts";

const clientOutput = resolve("dist/apodize-client");
const starts = new WeakMap<FastifyRequest, number>();
const colorsEnabled = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);

function color(value: string, code: number): string {
  return colorsEnabled ? `\u001b[${code}m${value}\u001b[0m` : value;
}
function logRequests(server: FastifyInstance): void {
  server.addHook("onRequest", (request, _reply, done) => {
    starts.set(request, performance.now());
    process.stdout.write(
      `${color(new Date().toLocaleTimeString(), 90)} ${color("→", 36)} ${color(request.method, 36)} ${request.url}\n`,
    );
    done();
  });
  server.addHook("onResponse", (request, reply, done) => {
    const elapsed = Math.round(
      performance.now() - (starts.get(request) ?? performance.now()),
    );
    const status = reply.statusCode;

    process.stdout.write(
      `${color(new Date().toLocaleTimeString(), 90)} ${color("←", 36)} ${color(String(status), status >= 500 ? 31 : status >= 400 ? 33 : 32)} ${request.method} ${request.url} ${color(`${elapsed}ms`, 90)}\n`,
    );
    done();
  });
}
async function loadAssets(): Promise<ClientAssets> {
  const file = resolve("dist/.apodize/client-assets.json");
  const value: unknown = JSON.parse(await readFile(file, "utf8"));
  if (
    !value ||
    typeof value !== "object" ||
    !("script" in value) ||
    typeof value.script !== "string" ||
    !("styles" in value) ||
    !Array.isArray(value.styles) ||
    !value.styles.every((style) => typeof style === "string")
  ) {
    throw new Error(`Invalid apodize client manifest: ${file}`);
  }
  return { script: value.script, styles: value.styles };
}

async function serveStatic(
  pathname: string,
  reply: FastifyReply,
): Promise<boolean> {
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch (error) {
    if (error instanceof URIError) {
      return false;
    }
    throw error;
  }
  if (decodedPath.includes("\0") || decodedPath.includes("\\")) {
    return false;
  }
  const segments = decodedPath.split("/").filter(Boolean);
  if (segments.includes("..")) {
    return false;
  }
  const requested = resolve(clientOutput, ...segments);
  const relativePath = relative(clientOutput, requested);
  if (
    relativePath === ".." ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    return false;
  }
  try {
    const initialStats = await stat(requested);
    const file = initialStats.isDirectory()
      ? resolve(requested, "index.html")
      : requested;
    if (!(await stat(file)).isFile()) {
      return false;
    }
    await reply.sendFile(relative(clientOutput, file).split(sep).join("/"));
    return true;
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return false;
    }
    throw error;
  }
}

async function registerRoutes(
  server: FastifyInstance,
  config: ApodizeConfig,
  assets: ClientAssets,
  App: ComponentType<{ pathname: string }>,
): Promise<void> {
  server.get("/*", async (request, reply) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const route = resolveRoute(pathname, config.routes);
    if (route) {
      const context: RouteContext = {
        pathname,
        headers: request.headers,
      };
      const decision = await evaluateRouteGuards(route, context, {
        targetPath: request.url,
      });
      if (decision.redirect) {
        return reply.redirect(decision.redirect);
      }
      if (!decision.allowed) {
        return reply.code(403).type("text/plain").send("Forbidden");
      }
    }
    if (route?.mode === "ssg" && (await serveStatic(pathname, reply))) {
      return;
    }
    if (!route && (await serveStatic(pathname, reply))) {
      return;
    }
    if (!route) {
      return reply.code(404).type("text/plain").send("Not Found");
    }
    if (route.mode === "csr") {
      return reply
        .type("text/html; charset=utf-8")
        .send(renderDocument(config, route, assets));
    }
    const data: ServerData = route.getData
      ? await route.getData({
          pathname,
          headers: request.headers,
        })
      : {};
    const markup = await renderToHtml(
      createElement(App, { pathname: route.path }),
    );
    return reply
      .type("text/html; charset=utf-8")
      .send(renderDocument(config, route, assets, markup, data));
  });
}

async function createServer(config: ApodizeConfig): Promise<FastifyInstance> {
  const server = Fastify({ logger: false });
  const assets = await loadAssets();
  const entry = pathToFileURL(
    resolve("dist/apodize-server/apodize-server.js"),
  ).href;
  const { default: App } = await import(entry);
  await server.register(fastifyStatic, {
    root: clientOutput,
    prefix: "/",
    wildcard: false,
  });
  logRequests(server);
  await registerRoutes(server, config, assets, App);
  return server;
}
const config = await loadConfig();
const server = await createServer(config);
try {
  const address = await server.listen({
    port: 3157,
    host: process.env.HOST ?? "0.0.0.0",
  });
  process.stdout.write(
    `\n${color("◆ apodize READY", 32)} ${color(address, 1)}\n`,
  );
  for (const route of config.routes) {
    process.stdout.write(
      `  ${color(route.mode.toUpperCase(), 35)} ${route.path}  ${color(route.seo.title, 90)}\n`,
    );
  }
  process.stdout.write("\n");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
