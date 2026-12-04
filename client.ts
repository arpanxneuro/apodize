import { createElement, type ComponentType } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import type { AppProps, ServerData } from "./index.ts";

declare global {
  interface Window {
    __apodize_DATA__?: ServerData;
  }
}

export function hydrate(App: ComponentType<AppProps>): void {
  const root = document.getElementById("root");
  if (!root) {
    throw new Error("apodize requires a #root element");
  }
  const element = createElement(App, { pathname: window.location.pathname });
  if (root.hasChildNodes()) {
    hydrateRoot(root, element);
  } else {
    createRoot(root).render(element);
  }
}

export function initialData(): ServerData {
  return window.__apodize_DATA__ ?? {};
}
