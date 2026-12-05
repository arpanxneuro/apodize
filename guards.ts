import type {
  GuardContext,
  GuardDecision,
  GuardEvaluationOptions,
  GuardResult,
  RouteContext,
  RouteDefinition,
} from "./types.ts";

export async function evaluateRouteGuards(
  route: RouteDefinition,
  context: RouteContext,
  options: GuardEvaluationOptions = {},
): Promise<GuardDecision> {
  const targetPath = options.targetPath ?? context.pathname;
  const targetUrl = new URL(targetPath, "http://apodize.local");
  const guardContext: GuardContext = {
    ...context,
    currentPath: options.currentPath ?? context.pathname,
    pathname: targetUrl.pathname,
    currentRoute: options.currentRoute,
    targetRoute: route,
    targetPath,
    params: options.params ?? {},
    query: Object.fromEntries(targetUrl.searchParams),
    signal: options.signal,
  };
  for (const guard of route.guards ?? []) {
    if (guardContext.signal?.aborted) {
      return denied("Navigation", "Navigation was superseded.");
    }
    const name =
      typeof guard === "function"
        ? guard.name || "anonymous guard"
        : guard.constructor.name || "custom guard";
    let result: GuardResult;
    try {
      result =
        typeof guard === "function"
          ? await guard(guardContext)
          : await guard.canActivate(guardContext);
    } catch (error) {
      return denied(
        name,
        error instanceof Error ? error.message : "Guard execution failed.",
      );
    }
    if (result === true) continue;
    if (
      result &&
      typeof result === "object" &&
      typeof result.redirect === "string" &&
      result.redirect.startsWith("/") &&
      !result.redirect.startsWith("//")
    ) {
      return { allowed: false, redirect: result.redirect, guard: name };
    }
    return denied(name, "Guard denied navigation.");
  }
  return guardContext.signal?.aborted
    ? denied("Navigation", "Navigation was superseded.")
    : { allowed: true };
}

function denied(guard: string, reason: string): GuardDecision {
  return { allowed: false, guard, reason };
}
