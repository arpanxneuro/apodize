import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateRouteGuards,
  type GuardContext,
  type RouteDefinition,
  type RouteGuard,
} from "../index.ts";
import { createNavigationEngine } from "../navigation.ts";

const page = () => null;
const seo = { title: "Test", description: "Test route" };

function route(
  path: string,
  guards: RouteDefinition["guards"] = [],
): RouteDefinition {
  return { path, mode: "csr", component: page, seo, guards };
}

test("routes without guards remain public", async () => {
  const decision = await evaluateRouteGuards(route("/public"), {
    pathname: "/public",
    headers: {},
  });
  assert.equal(decision.allowed, true);
});

test("functional and class guards execute sequentially", async () => {
  const order: string[] = [];
  class CustomGuard implements RouteGuard {
    canActivate(context: GuardContext): boolean {
      order.push(`class:${context.targetRoute.path}`);
      return true;
    }
  }
  const decision = await evaluateRouteGuards(
    route("/ordered", [
      async () => {
        await Promise.resolve();
        order.push("async");
        return true;
      },
      new CustomGuard(),
    ]),
    { pathname: "/ordered", headers: {} },
  );
  assert.equal(decision.allowed, true);
  assert.deepEqual(order, ["async", "class:/ordered"]);
});

test("denial short-circuits and redirects stay within the app", async () => {
  let laterGuardRan = false;
  const denied = await evaluateRouteGuards(
    route("/denied", [
      () => false,
      () => {
        laterGuardRan = true;
        return true;
      },
    ]),
    { pathname: "/denied", headers: {} },
  );
  assert.equal(denied.allowed, false);
  assert.equal(laterGuardRan, false);

  const redirected = await evaluateRouteGuards(
    route("/private", [() => ({ redirect: "/login?returnTo=%2Fprivate" })]),
    { pathname: "/private", headers: {} },
  );
  assert.equal(redirected.redirect, "/login?returnTo=%2Fprivate");

  const externalRedirect = await evaluateRouteGuards(
    route("/unsafe", [() => ({ redirect: "//outside.example" })]),
    { pathname: "/unsafe", headers: {} },
  );
  assert.equal(externalRedirect.allowed, false);
  assert.equal(externalRedirect.redirect, undefined);
});

test("guard errors fail closed", async () => {
  const decision = await evaluateRouteGuards(
    route("/error", [
      () => {
        throw new Error("guard failed");
      },
    ]),
    { pathname: "/error", headers: {} },
  );
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, "guard failed");
});

test("new navigations supersede stale asynchronous guards", async () => {
  let release: (() => void) | undefined;
  const routes = [
    route("/slow", [
      () =>
        new Promise<boolean>((resolve) => {
          release = () => resolve(true);
        }),
    ]),
    route("/fast"),
  ];
  const committed: string[] = [];
  const navigation = createNavigationEngine({
    routes,
    currentPath: "/",
    commit: (path) => committed.push(path),
  });
  const stale = navigation.navigate("/slow");
  const latest = await navigation.navigate("/fast");
  release?.();
  const staleResult = await stale;

  assert.equal(latest.allowed, true);
  assert.equal(staleResult.allowed, false);
  assert.deepEqual(committed, ["/fast"]);
});
