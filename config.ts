import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type {
  ApodizeConfig,
  RouteDefinition,
  StructuredData,
  StructuredDataValue,
} from './index.ts'

export async function loadConfig(
  configPath = 'apodize.config.ts',
): Promise<ApodizeConfig> {
  const moduleUrl = pathToFileURL(resolve(configPath)).href
  const configModule = await import(moduleUrl)
  return validateConfig(configModule.default, configPath)
}

export function validateConfig(
  value: unknown,
  configPath = 'apodize.config.ts',
): ApodizeConfig {
  if (
    !value ||
    typeof value !== 'object' ||
    !('serverEntry' in value) ||
    !('siteName' in value) ||
    !('routes' in value) ||
    typeof value.serverEntry !== 'string' ||
    typeof value.siteName !== 'string' ||
    !Array.isArray(value.routes) ||
    !value.routes.every(isRoute) ||
    ('siteUrl' in value &&
      value.siteUrl !== undefined &&
      typeof value.siteUrl !== 'string') ||
    ('favicon' in value &&
      value.favicon !== undefined &&
      typeof value.favicon !== 'string') ||
    ('structuredData' in value &&
      value.structuredData !== undefined &&
      !isStructuredDataValue(value.structuredData))
  ) {
    throw new Error(`Invalid apodize config: ${configPath}`)
  }
  return value as ApodizeConfig
}

function isRoute(value: unknown): value is RouteDefinition {
  if (!value || typeof value !== 'object') {
    return false
  }
  const route = value as Record<string, unknown>
  const seo = route.seo
  return (
    typeof route.path === 'string' &&
    route.path.startsWith('/') &&
    !route.path.split('/').includes('..') &&
    ['ssr', 'ssg', 'csr'].includes(String(route.mode)) &&
    Boolean(route.component) &&
    (!route.guards ||
      (Array.isArray(route.guards) &&
        route.guards.every((guard) => typeof guard === 'function'))) &&
    Boolean(seo) &&
    typeof seo === 'object' &&
    typeof (seo as Record<string, unknown>).title === 'string' &&
    typeof (seo as Record<string, unknown>).description === 'string' &&
    isOptionalString((seo as Record<string, unknown>).author) &&
    isOptionalStringArray((seo as Record<string, unknown>).keywords) &&
    isOptionalStructuredData((seo as Record<string, unknown>).structuredData)
  )
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string'
}

function isOptionalStringArray(value: unknown): boolean {
  return (
    value === undefined ||
    (Array.isArray(value) && value.every((item) => typeof item === 'string'))
  )
}

function isOptionalStructuredData(value: unknown): boolean {
  return value === undefined || isStructuredDataValue(value)
}

function isStructuredDataValue(value: unknown): value is StructuredDataValue {
  return Array.isArray(value)
    ? value.every(isStructuredData)
    : isStructuredData(value)
}

function isStructuredData(value: unknown): value is StructuredData {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
