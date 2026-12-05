import { createElement, type ComponentType } from "react";
import {
  createRoot,
  hydrateRoot,
  type Root,
} from "react-dom/client";
import {
  resolveRoute,
  type AppProps,
  type ServerData,
  type HydrateOptions,
} from "./index.ts";
import { createNavigationEngine } from "./navigation.ts";
import type { NavigationEngine } from "./types.ts";

export type { HydrateOptions } from "./types.ts";

declare global {
  interface Window {
    __apodize_DATA__?: ServerData;
  }
}

export async function hydrate(
  App: ComponentType<AppProps>,
  options: HydrateOptions = {},
): Promise<NavigationEngine | undefined> {
  const root = document.getElementById("root");
  if (!root) {
    throw new Error("apodize requires a #root element");
  }
  const initialPath =
    window.location.pathname + window.location.search + window.location.hash;
  const initialRoute = options.routes
    ? resolveRoute(window.location.pathname, options.routes)
    : undefined;
  const guardedInitialRoute = Boolean(
    initialRoute?.guards?.length,
  );
  let reactRoot: Root;

  if (guardedInitialRoute) {
    if (root.hasChildNodes()) {
      throw new Error(
        "Routes with guards must use CSR rendering to avoid rendering before authorization.",
      );
    }
    reactRoot = createRoot(root);
  } else {
    const element = createElement(App, { pathname: window.location.pathname });
    if (root.hasChildNodes()) {
      reactRoot = hydrateRoot(root, element);
    } else {
      reactRoot = createRoot(root);
      reactRoot.render(element);
    }
  }

  const navigation = options.routes
    ? createNavigationEngine({
        routes: options.routes,
        currentPath: initialPath,
        commit(path, replace) {
          if (replace) history.replaceState(null, "", path);
          else history.pushState(null, "", path);
          lastCommittedPath = path;
          reactRoot.render(
            createElement(App, {
              pathname: new URL(path, window.location.href).pathname,
            }),
          );
          window.scrollTo(0, 0);
        },
      })
    : undefined;

  if (guardedInitialRoute && navigation) {
    const decision = await navigation.navigate(initialPath, { replace: true });
    if (!decision.allowed) {
      reactRoot.render(
        createElement(
          "main",
          { role: "alert", className: "apodize-navigation-denied" },
          decision.reason ?? "This route is unavailable.",
        ),
      );
      return navigation;
    }
  }

  if (navigation) installNavigationListeners(navigation);
  return navigation;
}

export function initialData(): ServerData {
  return window.__apodize_DATA__ ?? {};
}

let lastCommittedPath =
  window.location.pathname + window.location.search + window.location.hash;

function installNavigationListeners(navigation: NavigationEngine): void {
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest("a[href]");
    if (
      !(anchor instanceof HTMLAnchorElement) ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      anchor.target ||
      anchor.hasAttribute("download")
    ) {
      return;
    }
    const url = new URL(anchor.href);
    if (url.origin !== window.location.origin) return;
    event.preventDefault();
    void navigation.navigate(url.pathname + url.search + url.hash);
  });

  window.addEventListener("popstate", () => {
    const requestedPath =
      window.location.pathname + window.location.search + window.location.hash;
    void navigation.navigate(requestedPath, { replace: true }).then((result) => {
      if (!result.allowed) history.replaceState(null, "", lastCommittedPath);
    });
  });
}
