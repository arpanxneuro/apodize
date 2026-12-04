import type { ElementType } from "react";

export type RenderMode = "ssr" | "ssg" | "csr";
export type ServerData = Record<string, unknown>;
export type RequestHeaders = Record<string, string | string[] | undefined>;

export interface AppProps {
  pathname: string;
}

export interface OpenGraphImage {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
}

export interface OpenGraphMetadata {
  title?: string;
  description?: string;
  type?: string;
  url?: string;
  siteName?: string;
  locale?: string;
  images?: (string | OpenGraphImage)[];
}

export interface TwitterMetadata {
  card?: "summary" | "summary_large_image";
  title?: string;
  description?: string;
  images?: string[];
  site?: string;
  creator?: string;
}

export type StructuredData = Record<string, unknown>;
export type StructuredDataValue = StructuredData | StructuredData[];

export interface SeoMetadata {
  title: string;
  description: string;
  author?: string;
  keywords?: string[];
  image?: string;
  noIndex?: boolean;
  openGraph?: OpenGraphMetadata;
  twitter?: TwitterMetadata;
  structuredData?: StructuredDataValue;
}

export interface RouteContext {
  pathname: string;
  headers: RequestHeaders;
}

export type RouteGuard = (context: RouteContext) => boolean | Promise<boolean>;

export interface RouteDefinition {
  path: string;
  mode: RenderMode;
  seo: SeoMetadata;
  component: ElementType;
  guards?: RouteGuard[];
  getData?: (context: RouteContext) => Promise<ServerData>;
}

export interface ApodizeConfig {
  serverEntry: string;
  siteName: string;
  siteUrl?: string;
  favicon?: string;
  structuredData?: StructuredDataValue;
  routes: RouteDefinition[];
}

export interface ClientAssets {
  script: string;
  styles: string[];
}

export function defineConfig<T extends ApodizeConfig>(config: T): T {
  return config;
}

export function resolveRoute(
  pathname: string,
  routes: RouteDefinition[],
): RouteDefinition | undefined {
  const path = normalizePath(pathname);
  return routes.find((route) => normalizePath(route.path) === path);
}

export async function authorizeRoute(
  route: RouteDefinition,
  context: RouteContext,
): Promise<boolean> {
  for (const guard of route.guards ?? []) {
    if (!(await guard(context))) {
      return false;
    }
  }
  return true;
}

export function renderDocument(
  config: ApodizeConfig,
  route: RouteDefinition,
  assets: ClientAssets,
  markup = "",
  data: ServerData = {},
): string {
  const title = escapeHtml(route.seo.title);
  const description = escapeHtml(route.seo.description);
  const canonical = config.siteUrl
    ? new URL(route.path, config.siteUrl).href
    : undefined;
  const openGraph = route.seo.openGraph;
  const openGraphUrl = openGraph?.url
    ? resolveUrl(openGraph.url, config.siteUrl)
    : canonical;
  const openGraphImages =
    openGraph?.images ?? (route.seo.image ? [route.seo.image] : []);
  const twitter = route.seo.twitter;
  const twitterImages =
    twitter?.images ??
    openGraphImages.map((image) =>
      typeof image === "string" ? image : image.url,
    );
  const author = route.seo.author
    ? `<meta name="author" content="${escapeHtml(route.seo.author)}">`
    : "";
  const canonicalTag = canonical
    ? `<link rel="canonical" href="${escapeHtml(canonical)}">`
    : "";
  const openGraphUrlTag = openGraphUrl
    ? `<meta property="og:url" content="${escapeHtml(openGraphUrl)}">`
    : "";
  const keywords = route.seo.keywords?.length
    ? `<meta name="keywords" content="${escapeHtml(route.seo.keywords.join(", "))}">`
    : "";
  const openGraphImageTags = openGraphImages
    .map((image) => {
      const details = typeof image === "string" ? { url: image } : image;
      const url = resolveUrl(details.url, config.siteUrl);
      const dimensions = `${details.width ? `<meta property="og:image:width" content="${details.width}">` : ""}${details.height ? `<meta property="og:image:height" content="${details.height}">` : ""}`;
      const alt = details.alt
        ? `<meta property="og:image:alt" content="${escapeHtml(details.alt)}">`
        : "";
      return `<meta property="og:image" content="${escapeHtml(url)}">${dimensions}${alt}`;
    })
    .join("");
  const twitterImageTags = twitterImages
    .map(
      (image) =>
        `<meta name="twitter:image" content="${escapeHtml(resolveUrl(image, config.siteUrl))}">`,
    )
    .join("");
  const styles = assets.styles
    .map((style) => `<link rel="stylesheet" href="${escapeHtml(style)}">`)
    .join("");
  const schema = [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: config.siteName,
      url: config.siteUrl,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: route.seo.title,
      description: route.seo.description,
      url: canonical,
    },
    ...asStructuredData(config.structuredData),
    ...asStructuredData(route.seo.structuredData),
  ]
    .map(
      (item) =>
        `<script type="application/ld+json">${serializeForScript(item)}</script>`,
    )
    .join("");
  const icon = config.favicon
    ? `<link rel="icon" href="${escapeHtml(config.favicon)}">`
    : "";
  const initialData = markup
    ? `<script>window.__apodize_DATA__=${serializeForScript(data)}</script>`
    : "";
  const ogTitle = escapeHtml(openGraph?.title ?? route.seo.title);
  const ogDescription = escapeHtml(
    openGraph?.description ?? route.seo.description,
  );
  const ogSiteName = escapeHtml(openGraph?.siteName ?? config.siteName);
  const twitterTitle = escapeHtml(twitter?.title ?? route.seo.title);
  const twitterDescription = escapeHtml(
    twitter?.description ?? route.seo.description,
  );
  const twitterCard =
    twitter?.card ?? (twitterImages.length ? "summary_large_image" : "summary");
  const twitterSite = twitter?.site
    ? `<meta name="twitter:site" content="${escapeHtml(twitter.site)}">`
    : "";
  const twitterCreator = twitter?.creator
    ? `<meta name="twitter:creator" content="${escapeHtml(twitter.creator)}">`
    : "";
  const ogLocale = openGraph?.locale
    ? `<meta property="og:locale" content="${escapeHtml(openGraph.locale)}">`
    : "";

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#111317"><title>${title}</title><meta name="description" content="${description}">${author}<meta name="robots" content="${route.seo.noIndex ? "noindex, nofollow" : "index, follow"}">${keywords}${canonicalTag}<meta property="og:type" content="${escapeHtml(openGraph?.type ?? "website")}"><meta property="og:site_name" content="${ogSiteName}"><meta property="og:title" content="${ogTitle}"><meta property="og:description" content="${ogDescription}">${openGraphUrlTag}${ogLocale}${openGraphImageTags}<meta name="twitter:card" content="${twitterCard}"><meta name="twitter:title" content="${twitterTitle}"><meta name="twitter:description" content="${twitterDescription}">${twitterSite}${twitterCreator}${twitterImageTags}${icon}${schema}${styles}</head><body><div id="root">${markup}</div><script type="module" src="${escapeHtml(assets.script)}"></script>${initialData}</body></html>`;
}

function normalizePath(pathname: string): string {
  const path = pathname.replace(/\/+/g, "/").replace(/\/$/, "");
  return path || "/";
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function asStructuredData(value?: StructuredDataValue): StructuredData[] {
  if (!value) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function resolveUrl(value: string, base?: string): string {
  return base ? new URL(value, base).href : value;
}

function serializeForScript(value: unknown): string {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => {
    const replacements: Record<string, string> = {
      "<": "\\u003c",
      ">": "\\u003e",
      "&": "\\u0026",
      "\u2028": "\\u2028",
      "\u2029": "\\u2029",
    };
    return replacements[character];
  });
}
