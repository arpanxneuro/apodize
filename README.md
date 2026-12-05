<div align="center">
  <img
    src="assets/apodize_logo.png"
    alt="Apodize Logo"
    width="190"
  />
  <h1>Apodize.js</h1>
  <p>
    Apodize is a React 19 framework for building sites with client-side rendering
    (CSR), server-side rendering (SSR), and static site generation (SSG). It uses
    Vite for development and builds, provides a Fastify Node.js server, and can
    build a Workers adapter.
  </p>
  <p>
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/CSR-SSR-SSG-466CE8" alt="CSR SSR SSG" />
    <img src="https://img.shields.io/badge/Powered%20by-Vite-646CFF?logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/License-MIT-green" alt="MIT License" />
  </p>
</div>

> **Pre-1.0 software:** Apodize is currently `0.x`. The API may change between
> minor releases; review the changelog and test upgrades before updating a
> production app.

## Requirements

- Node.js `>=22.12.0`
- React and React DOM `^19.0.0`

## Install

```sh
npm install apodize react react-dom
```

Apodize includes Vite, its React SWC plugin, and `tsx` as dependencies for its
CLI and build pipeline.

## Quick start

Add the Apodize Vite plugin:

```ts
// vite.config.ts
import { defineConfig } from "vite";
import { apodizePlugins } from "apodize/vite";

export default defineConfig({
  plugins: apodizePlugins(),
});
```

Create a route configuration. Route components describe the pages; your
application component selects the matching route using the requested pathname.

```tsx
// src/pages/Home.tsx
export default function Home() {
  return (
    <main>
      <h1>Welcome</h1>
    </main>
  );
}
```

```tsx
// src/App.tsx
import { resolveRoute } from "apodize";
import type { AppProps } from "apodize";
import { routes } from "./routes";

export default function App({ pathname }: AppProps) {
  const route = resolveRoute(pathname, routes);
  const Page = route?.component;
  return Page ? <Page /> : <main>Not found</main>;
}
```

```ts
// src/routes.ts
import type { RouteDefinition } from "apodize";
import Home from "./pages/Home";

export const routes: RouteDefinition[] = [
  {
    path: "/",
    mode: "ssg",
    component: Home,
    seo: {
      title: "Home",
      description: "Welcome to my site.",
    },
  },
];
```

```ts
// apodize.config.ts
import { defineConfig } from "apodize";
import { routes } from "./src/routes";

export default defineConfig({
  serverEntry: "src/App.tsx",
  siteName: "Example",
  routes,
});
```

Create the browser entry point and connect it to Apodize's hydration helper:

```tsx
// src/main.tsx
import App from "./App";
import { hydrate } from "apodize/client";

hydrate(App);
```

Add scripts to `package.json`:

```json
{
  "scripts": {
    "dev": "apodize dev",
    "build": "apodize build",
    "start": "apodize start"
  }
}
```

Each route requires a slash-prefixed `path`, a `mode` (`csr`, `ssr`, or
`ssg`), a React `component`, and SEO `title` and `description`. SSR and SSG
routes can also define asynchronous `getData` functions. Routes can define
request `guards`; SSG routes cannot use guards.

## Route guards

Routes are public unless guards are configured. Guards execute sequentially
before the destination is rendered. Apodize provides one generic guard contract;
authentication and other app-specific checks are implemented in the project.
Guards may be functions or objects implementing `RouteGuard`. Return `true`,
`false`, or `{ redirect: "/path" }`.

```ts
import type {
  GuardContext,
  GuardFunction,
  RouteDefinition,
  RouteGuard,
} from "apodize";

const authGuard: GuardFunction = (context) =>
  context.headers.cookie?.includes("session=valid")
    ? true
    : { redirect: `/login?returnTo=${encodeURIComponent(context.targetPath)}` };

class RoleGuard implements RouteGuard {
  canActivate(context: GuardContext) {
    return context.headers.cookie?.includes("role=admin") ?? false;
  }
}

const routes: RouteDefinition[] = [
  {
    path: "/admin",
    mode: "csr",
    component: AdminPage,
    guards: [authGuard, new RoleGuard()],
    seo: { title: "Admin", description: "Admin dashboard" },
  },
];
```

`GuardContext` provides the current and target routes, paths, request headers,
query parameters, and an abort signal. Guards can be synchronous or
asynchronous. The first denial or local redirect stops the pipeline; thrown
errors fail closed, and superseded navigation cannot commit. Guards are
configured on routes only—there are no built-in auth, role, permission, or
global guard systems. Use CSR for guarded routes so their components are not
rendered before authorization. Apodize evaluates route guards in its browser,
Fastify, Vite, and Worker adapters. They are navigation controls, not security
boundaries; protect sensitive data and actions independently on the backend.

## Commands and build targets

```sh
npx apodize dev
npx apodize build
npx apodize start
```

`dev` watches the project, builds the Node target, and runs its server on port
`3157`. `build` generates the Node, static, and Worker outputs; `start` runs the
Node server using existing build output.

Build a single deployment target with:

```sh
npx apodize build --target node
npx apodize build --target pages
npx apodize build --target worker
```

- `node`: Node server bundle in `dist/apodize-server` and client/static output
  in `dist/apodize-client`. Run it with `npx apodize start`.
- `pages`: static site in `dist/apodize-client`. Pages builds accept CSR and
  SSG routes, but not SSR routes.
- `worker`: Worker bundle and Wrangler configuration in `dist/apodize-worker`;
  it uses the client assets in `dist/apodize-client`.
- Default (`all`): builds all targets.

The package exports its main configuration and route APIs from `apodize`,
browser helpers from `apodize/client`, the Vite plugin from `apodize/vite`,
config utilities from `apodize/config`, and the adapter from
`apodize/worker`.

## Versioning and publishing

Apodize uses npm SemVer. While the package is `0.x`, patch versions are intended
for compatible fixes and minor versions may introduce features or API changes.
Once the API reaches `1.0.0`, use patch releases for compatible fixes, minor
releases for backward-compatible features, and major releases for breaking
changes. Use prerelease versions such as `0.2.0-beta.0` when a release needs
early testing.

Publishing is a maintainer action; installing Apodize in an application does
not require publishing it. From the `apodize` package directory:

1. Confirm the npm package name is available and the intended registry/account
   is selected:

   ```sh
   npm view apodize
   npm whoami
   ```

   `npm view` returning `E404` can mean the name is not published yet; confirm
   availability in npm before the first release.

2. Update the version. For example, before the first `0.1.0` release, keep
   `0.1.0` if it is unused. For a subsequent compatible fix, run:

   ```sh
   npm version patch --no-git-tag-version
   ```

   Use `minor` or `major` when appropriate. Commit the changed
   `package.json` (and `package-lock.json`, if present) and create the release
   tag in your normal source-control workflow.

3. Build and verify the package contents:

   ```sh
   npm install
   npm run build
   npm pack --dry-run
   ```

   Check that the output includes `dist/`, `README.md`, and `LICENSE`, and
   excludes source files and development dependencies.

4. Sign in to npm if needed and publish the public package:

   ```sh
   npm login
   npm publish --access public
   ```

   The `prepare` script builds the distribution before packing and publishing.

5. Verify the published version:

   ```sh
   npm view apodize version
   npm view apodize@<version> dist.tarball
   ```

Do not publish from an application workspace or publish a version that has
already been released; npm versions are immutable. Publish a new version for
each release.

## License

MIT
