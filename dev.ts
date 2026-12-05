/// <reference types="node" />
import { spawn, type ChildProcess } from "node:child_process";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { watch } from "chokidar";

const projectRoot = process.cwd();
const ignoredDirectories = new Set([
  ".git",
  ".next",
  ".turbo",
  ".vercel",
  ".wrangler",
  "arpanfolio",
  "coverage",
  "dist",
  "node_modules",
]);
const watcher = watch(".", {
  cwd: projectRoot,
  ignoreInitial: true,
  awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
  ignored: (path) =>
    relative(projectRoot, resolve(projectRoot, path))
      .split(sep)
      .some((part) => ignoredDirectories.has(part)),
});

let serverProcess: ChildProcess | undefined;
let rebuilding = false;
let rebuildQueued = false;
let shutdownRequested = false;
let debounceTimer: ReturnType<typeof setTimeout> | undefined;

function runBuild(): Promise<boolean> {
  return new Promise((resolveBuild) => {
    const cliPath = fileURLToPath(
      new URL(
        `./cli${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`,
        import.meta.url,
      ),
    );
    const buildProcess = spawn(
      process.execPath,
      ["--import", "tsx", cliPath, "build", "--target", "node"],
      { cwd: projectRoot, stdio: "inherit" },
    );
    buildProcess.once("error", (error) => {
      console.error("[apodize dev] Build process failed to start:", error);
      resolveBuild(false);
    });
    buildProcess.once("exit", (code, signal) => {
      if (code !== 0 || signal !== null) {
        console.error(
          `[apodize dev] Build exited (code=${code}, signal=${signal ?? "none"}).`,
        );
      }
      resolveBuild(code === 0 && signal === null);
    });
  });
}

async function stopServer(): Promise<void> {
  const child = serverProcess;
  serverProcess = undefined;
  if (!child || child.exitCode !== null) {
    return;
  }
  const exited = new Promise<void>((resolveExit) => {
    child.once("exit", () => resolveExit());
  });
  child.kill("SIGTERM");
  await exited;
}

function startServer(): void {
  const serverPath = fileURLToPath(
    new URL(
      `./server${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`,
      import.meta.url,
    ),
  );
  const child = spawn(process.execPath, ["--import", "tsx", serverPath], {
    cwd: projectRoot,
    stdio: "inherit",
  });
  serverProcess = child;
  child.once("error", (error) => {
    console.error("[apodize dev] Server process failed to start:", error);
  });
  child.once("exit", (code, signal) => {
    if (serverProcess === child) {
      serverProcess = undefined;
    }
    if (!shutdownRequested) {
      console.error(
        `[apodize dev] Server exited (code=${code}, signal=${signal ?? "none"}).`,
      );
    }
  });
}

async function rebuild(reason: string): Promise<void> {
  if (rebuilding) {
    rebuildQueued = true;
    return;
  }
  rebuilding = true;
  try {
    do {
      rebuildQueued = false;
      if (shutdownRequested) {
        break;
      }
      console.log(`\n[apodize dev] ${reason}; rebuilding...`);
      await stopServer();
      if (await runBuild()) {
        if (!shutdownRequested) {
          startServer();
        }
      } else {
        console.error("[apodize dev] Build failed; server was not restarted.");
      }
      reason = "Changes detected during build";
    } while (rebuildQueued && !shutdownRequested);
  } catch (error) {
    console.error("[apodize dev] Rebuild failed:", error);
  } finally {
    rebuilding = false;
  }
}

function scheduleRebuild(path: string): void {
  if (shutdownRequested) {
    return;
  }
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    void rebuild(`Change detected in ${path}`);
  }, 200);
}

async function shutdown(): Promise<void> {
  if (shutdownRequested) {
    return;
  }
  shutdownRequested = true;
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  await watcher.close();
  await stopServer();
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
watcher.on("all", (_event, path) => scheduleRebuild(path));
watcher.on("error", (error) => {
  console.error("[apodize dev] File watcher failed:", error);
});

await new Promise<void>((ready, reject) => {
  watcher.once("ready", ready);
  watcher.once("error", reject);
});
await rebuild("Starting development server");
