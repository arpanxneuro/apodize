import { createElement, type ComponentType } from "react";
import {
  evaluateRouteGuards,
  renderDocument,
  resolveRoute,
  type AppProps,
  type ApodizeConfig,
  type ClientAssets,
  type RouteContext,
  type ServerData,
} from "./index.ts";
import { renderToHtml } from "./render.ts";

interface ApodizeWorkerEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

export function createApodizeWorker(
  config: ApodizeConfig,
  App: ComponentType<AppProps>,
  assets: ClientAssets,
) {
  return {
    async fetch(
      request: Request,
      env: ApodizeWorkerEnv,
    ): Promise<Response> {
      const url = new URL(request.url);
      const route = resolveRoute(url.pathname, config.routes);
      if (!route || route.mode === "ssg") {
        return env.ASSETS.fetch(request);
      }
      const context: RouteContext = {
        pathname: url.pathname,
        headers: Object.fromEntries(request.headers),
      };
      const decision = await evaluateRouteGuards(route, context, {
        targetPath: `${url.pathname}${url.search}`,
      });
      if (decision.redirect) {
        return Response.redirect(new URL(decision.redirect, url), 302);
      }
      if (!decision.allowed) {
        return new Response("Forbidden", { status: 403 });
      }
      if (route.mode === "csr") {
        return new Response(renderDocument(config, route, assets), {
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      const data: ServerData = route.getData
        ? await route.getData(context)
        : {};
      const markup = await renderToHtml(
        createElement(App, { pathname: route.path }),
      );
      return new Response(renderDocument(config, route, assets, markup, data), {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    },
  };
}
