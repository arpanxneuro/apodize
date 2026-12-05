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

export interface GuardContext extends RouteContext {
  currentPath: string;
  currentRoute?: RouteDefinition;
  targetRoute: RouteDefinition;
  targetPath: string;
  params: Readonly<Record<string, string>>;
  query: Readonly<Record<string, string>>;
  signal?: AbortSignal;
}

export type GuardResult = true | false | { redirect: string };

export type GuardFunction = (
  context: GuardContext,
) => GuardResult | Promise<GuardResult>;

export interface RouteGuard {
  canActivate(context: GuardContext): GuardResult | Promise<GuardResult>;
}

export type GuardReference = GuardFunction | RouteGuard;

export interface GuardDecision {
  allowed: boolean;
  redirect?: string;
  guard?: string;
  reason?: string;
}

export interface GuardEvaluationOptions {
  currentPath?: string;
  currentRoute?: RouteDefinition;
  targetPath?: string;
  params?: Readonly<Record<string, string>>;
  signal?: AbortSignal;
}

export interface RouteDefinition {
  path: string;
  mode: RenderMode;
  seo: SeoMetadata;
  component: ElementType;
  guards?: readonly GuardReference[];
  metadata?: Record<string, unknown>;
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

export interface HydrateOptions {
  routes?: RouteDefinition[];
}

export interface NavigationOptions {
  routes: RouteDefinition[];
  currentPath: string;
  commit(path: string, replace: boolean): void;
}

export interface NavigationResult extends GuardDecision {
  status: "allowed" | "redirected" | "denied" | "not-found";
}

export interface NavigationEngine {
  navigate(
    path: string,
    options?: { replace?: boolean },
  ): Promise<NavigationResult>;
  cancel(): void;
}
