import { createRequire } from "node:module";
import { resolve } from "node:path";
import type { ReactNode } from "react";

const appRequire = createRequire(resolve(process.cwd(), "package.json"));
const { renderToReadableStream } = appRequire(
  "react-dom/server.edge",
) as typeof import("react-dom/server.edge");

export async function renderToHtml(element: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(element);
  await stream.allReady;
  return new Response(stream).text();
}
