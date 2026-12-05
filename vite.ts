import react from "@vitejs/plugin-react-swc";
import type { Plugin, PluginOption } from "vite";
import {
  evaluateRouteGuards,
  renderDocument,
  resolveRoute,
} from "./index.ts";
import type { ClientAssets } from "./index.ts";
import { validateConfig } from "./config.ts";

export function apodizePlugins(): PluginOption[] {
  return [react(), apodizeHtml()];
}

function apodizeHtml(): Plugin {
  return {
    name: "apodize-html",
    configurePreviewServer(server) {
      server.middlewares.use((request, _response, next) => {
        let url: URL;
        try {
          url = new URL(request.url ?? "/", "http://localhost");
        } catch (error) {
          next(error instanceof Error ? error : new Error(String(error)));
          return;
        }
        if (url.pathname !== "/" && !url.pathname.includes(".")) {
          request.url = `${url.pathname.replace(/\/$/, "")}/index.html${url.search}`;
        }
        next();
      });
    },
    configureServer(server) {
      const configPromise = server
        .ssrLoadModule("/apodize.config.ts")
        .then((module) => validateConfig(module.default));
      server.middlewares.use((request, response, next) => {
        let pathname: string;
        try {
          pathname = new URL(request.url ?? "/", "http://localhost").pathname;
        } catch (error) {
          next(error instanceof Error ? error : new Error(String(error)));
          return;
        }
        void configPromise
          .then(async (config) => {
            const route = resolveRoute(pathname, config.routes);
            if (!route) {
              next();
              return;
            }
            const decision = await evaluateRouteGuards(route, {
              pathname,
              headers: request.headers,
            }, {
              targetPath: request.url ?? pathname,
            });
            if (decision.redirect) {
              response.statusCode = 302;
              response.setHeader("location", decision.redirect);
              response.end();
              return;
            }
            if (!decision.allowed) {
              response.statusCode = 403;
              response.setHeader("content-type", "text/plain; charset=utf-8");
              response.end("Forbidden");
              return;
            }
            const html = renderDocument(config, route, {
              script: "/src/main.tsx",
              styles: [],
            } satisfies ClientAssets);
            const transformed = await server.transformIndexHtml(pathname, html);
            response.statusCode = 200;
            response.setHeader("content-type", "text/html; charset=utf-8");
            response.end(transformed);
          })
          .catch(next);
      });
    },
  };
}
