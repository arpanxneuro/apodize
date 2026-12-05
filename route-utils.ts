import type { RouteDefinition } from "./types.ts";

export function resolveRoute(
  pathname: string,
  routes: RouteDefinition[],
): RouteDefinition | undefined {
  const path = normalizePath(pathname);
  return routes.find((route) => normalizePath(route.path) === path);
}

function normalizePath(pathname: string): string {
  const path = pathname.replace(/\/+/g, "/").replace(/\/$/, "");
  return path || "/";
}
