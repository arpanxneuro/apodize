#!/usr/bin/env node
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

type BuildTarget = "all" | "node" | "pages" | "worker";

function usage(): string {
  return [
    "Usage: apodize <dev|build|start>",
    "  apodize build [--target all|node|pages|worker]",
  ].join("\n");
}

function parseBuildTarget(args: string[]): BuildTarget {
  if (args.length === 0) {
    return "all";
  }
  if (args.length !== 2 || args[0] !== "--target") {
    throw new Error(usage());
  }
  switch (args[1]) {
    case "all":
    case "node":
    case "pages":
    case "worker":
      return args[1];
    default:
      throw new Error(usage());
  }
}

const [command, ...args] = process.argv.slice(2);
if (command === "help" || command === "--help" || command === undefined) {
  process.stdout.write(`${usage()}\n`);
} else {
  const scripts: Record<string, string> = {
    dev: "dev",
    start: "server",
  };
  let script = scripts[command];
  let scriptArgs: string[] = [];
  if (command === "build") {
    script = "build";
    scriptArgs = [parseBuildTarget(args)];
  } else if (args.length > 0) {
    throw new Error(usage());
  }
  if (!script) {
    throw new Error(usage());
  }

  const child = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      fileURLToPath(
        new URL(
          `./${script}${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`,
          import.meta.url,
        ),
      ),
      ...scriptArgs,
    ],
    { stdio: "inherit" },
  );
  child.once("error", (error) => {
    console.error(`[apodize] Failed to start ${command}:`, error);
    process.exitCode = 1;
  });
  child.once("exit", (code, signal) => {
    process.exitCode = signal ? 1 : (code ?? 1);
  });
}
