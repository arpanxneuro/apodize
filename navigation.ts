import { resolveRoute } from "./index.ts";
import { evaluateRouteGuards } from "./guards.ts";
import type {
  NavigationEngine,
  NavigationOptions,
  NavigationResult,
} from "./types.ts";

export type {
  NavigationEngine,
  NavigationOptions,
  NavigationResult,
} from "./types.ts";

export function toLocalPath(path: string): string {
  const url = new URL(path, "http://apodize.local");
  if (url.origin !== "http://apodize.local") {
    throw new Error("Navigation only supports same-origin paths.");
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function createNavigationEngine(
  options: NavigationOptions,
): NavigationEngine {
  let currentPath = options.currentPath;
  let activeController: AbortController | undefined;
  async function navigate(
    requestedPath: string,
    navigationOptions: { replace?: boolean } = {},
  ): Promise<NavigationResult> {
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    let targetPath = toLocalPath(requestedPath);
    let redirected = false;
    for (let redirectCount = 0; redirectCount < 5; redirectCount += 1) {
      const targetUrl = new URL(targetPath, "http://apodize.local");
      const targetRoute = resolveRoute(targetUrl.pathname, options.routes);
      if (!targetRoute) return { status: "not-found", allowed: false };
      const currentRoute = resolveRoute(
        new URL(currentPath, "http://apodize.local").pathname,
        options.routes,
      );
      const decision = await evaluateRouteGuards(
        targetRoute,
        { pathname: targetUrl.pathname, headers: {} },
        {
          currentPath,
          currentRoute,
          targetPath,
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted) {
        return {
          status: "denied",
          allowed: false,
          guard: "Navigation",
          reason: "Navigation was superseded.",
        };
      }
      if (decision.redirect) {
        targetPath = toLocalPath(decision.redirect);
        redirected = true;
        continue;
      }
      if (!decision.allowed) return { status: "denied", ...decision };
      currentPath = targetPath;
      options.commit(targetPath, navigationOptions.replace ?? false);
      return {
        status: redirected ? "redirected" : "allowed",
        allowed: true,
      };
    }
    return {
      status: "denied",
      allowed: false,
      guard: "Navigation",
      reason: "Too many navigation redirects.",
    };
  }
  return {
    navigate,
    cancel() {
      activeController?.abort();
    },
  };
}
