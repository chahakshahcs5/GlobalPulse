import { z } from 'zod';
import { ResourceVisibilitySchema, type ResourceVisibility } from './custom-block';
import type { BlockTemplateBrand } from './block-template';

export const STUDIO_RTL_LANGUAGE_CODES = new Set(['ar', 'he', 'iw', 'fa', 'ur', 'ps', 'sd', 'yi']);

export function isRtlLocale(locale?: string): boolean {
  if (!locale) return false;
  const base = locale.trim().toLowerCase().split(/[-_]/)[0];
  return STUDIO_RTL_LANGUAGE_CODES.has(base);
}

export const StudioLocaleConfigSchema = z.object({
  locale: z.string().min(2).max(32).default('en-US'),
  rtl: z.boolean().optional(),
  currency: z.string().min(3).max(3).default('USD').optional(),
  dateStyle: z.enum(['short', 'medium', 'long']).default('medium').optional(),
  timeZone: z.string().max(64).optional(),
});
export type StudioLocaleConfig = z.infer<typeof StudioLocaleConfigSchema>;

export const ExtendedBrandTokensSchema = z.object({
  name: z.string().max(160).optional(),
  logoUrl: z.string().url().optional(),
  logoSvg: z.string().max(60000).optional(),
  accentColor: z.string().max(40).optional(),
  primaryColor: z.string().max(40).optional(),
  surfaceColor: z.string().max(40).optional(),
  textColor: z.string().max(40).optional(),
  fontFamily: z.string().max(200).optional(),
  fontUrls: z.array(z.string().url()).max(8).optional(),
  headerText: z.string().max(240).optional(),
  footerText: z.string().max(400).optional(),
  watermarkText: z.string().max(120).optional(),
});
export type ExtendedBrandTokens = z.infer<typeof ExtendedBrandTokensSchema>;

export const StudioBrandKitInputSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  slug: z
    .string()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be kebab-case alphanumeric')
    .optional(),
  name: z.string().min(1).max(200),
  description: z.string().max(1000).default(''),
  visibility: ResourceVisibilitySchema.default('private'),
  brand: ExtendedBrandTokensSchema,
  locale: StudioLocaleConfigSchema.optional(),
});
export type StudioBrandKitInput = z.infer<typeof StudioBrandKitInputSchema>;
export type StudioBrandKitCreateInput = z.input<typeof StudioBrandKitInputSchema>;

export const StudioBrandKitUpdateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(1000).optional(),
  visibility: ResourceVisibilitySchema.optional(),
  brand: ExtendedBrandTokensSchema.partial().optional(),
  locale: StudioLocaleConfigSchema.optional(),
});
export type StudioBrandKitUpdate = z.infer<typeof StudioBrandKitUpdateSchema>;

export interface StudioBrandKit {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: ResourceVisibility;
  organizationId?: string;
  createdBy: string;
  brand: ExtendedBrandTokens;
  locale?: StudioLocaleConfig;
  createdAt: string;
  updatedAt: string;
}

export function mergeBrandWithKit(
  templateBrand?: Partial<BlockTemplateBrand> | Partial<ExtendedBrandTokens>,
  kit?: Pick<StudioBrandKit, 'brand'> | null,
  requestOverride?: Partial<BlockTemplateBrand> | Partial<ExtendedBrandTokens>
): ExtendedBrandTokens | undefined {
  const merged: ExtendedBrandTokens = {
    ...(kit?.brand ?? {}),
    ...(templateBrand ?? {}),
    ...(requestOverride ?? {}),
  };
  return Object.keys(merged).length > 0 ? merged : undefined;
}

/**
 * Project/user-scoped long-lived API keys for external applications and pipelines.
 */
export const StudioApiKeyInputSchema = z.object({
  name: z.string().min(1).max(160),
  scopes: z
    .array(
      z.enum([
        'news:read',
        'news:search',
        'news:write',
        'news:publish',
        'news:media',
        'news:sources',
        'news:topics',
        'news:admin',
      ])
    )
    .min(1)
    .default(['news:read', 'news:write', 'news:media']),
  allowedTemplates: z.array(z.string().min(1).max(140)).max(100).optional(),
  rateLimitPerMin: z.number().int().min(1).max(6000).default(120),
  expiresInDays: z.number().int().min(1).max(3650).optional(),
});
export type StudioApiKeyInput = z.infer<typeof StudioApiKeyInputSchema>;

export interface StudioApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  role: 'admin' | 'editor' | 'journalist' | 'reader' | 'ai_agent';
  organizationId: string;
  createdBy: string;
  scopes: string[];
  allowedTemplates: string[];
  rateLimitPerMin: number;
  lastUsedAt?: string;
  expiresAt?: string;
  revokedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudioApiKeyCreated extends StudioApiKey {
  plainTextKey: string;
}

export const MintSignedRenderUrlRequestSchema = z.object({
  kind: z.enum(['template', 'custom_block']).default('template'),
  targetId: z.string().min(1).max(140),
  version: z.number().int().min(1).optional(),
  data: z.record(z.string(), z.unknown()).default({}),
  format: z
    .enum(['html', 'email_html', 'png', 'webp', 'jpeg', 'pdf', 'svg', 'json'])
    .default('png'),
  theme: z.enum(['light', 'dark']).optional(),
  width: z.number().int().min(240).max(4096).optional(),
  height: z.number().int().min(200).max(8192).nullable().optional(),
  deviceScaleFactor: z.number().min(1).max(3).optional(),
  brandId: z.string().min(1).max(120).optional(),
  locale: z.string().min(2).max(32).optional(),
  flattenClientBlocks: z.boolean().optional(),
  interactive: z.boolean().optional(),
  ttlSeconds: z.number().int().min(60).max(31536000).default(604800),
});
export type MintSignedRenderUrlRequest = z.infer<typeof MintSignedRenderUrlRequestSchema>;

export interface SignedRenderTokenPayload {
  kind: 'template' | 'custom_block';
  targetId: string;
  organizationId: string;
  createdBy: string;
  version?: number;
  data: Record<string, unknown>;
  format: 'html' | 'email_html' | 'png' | 'webp' | 'jpeg' | 'pdf' | 'svg' | 'json';
  theme?: 'light' | 'dark';
  width?: number;
  height?: number | null;
  deviceScaleFactor?: number;
  brandId?: string;
  locale?: string;
  flattenClientBlocks?: boolean;
  interactive?: boolean;
  exp: number;
}

export const StudioVersionResourceTypeSchema = z.enum(['block_template', 'custom_block']);
export type StudioVersionResourceType = z.infer<typeof StudioVersionResourceTypeSchema>;

export interface StudioVersionSnapshot {
  id: string;
  resourceType: StudioVersionResourceType;
  resourceId: string;
  version: number;
  snapshot: Record<string, unknown>;
  createdBy: string;
  changelog?: string;
  createdAt: string;
}

export interface StudioVersionDiffChange {
  path: string;
  kind: 'added' | 'removed' | 'changed';
  before?: unknown;
  after?: unknown;
}

export interface StudioVersionDiff {
  resourceType: StudioVersionResourceType;
  resourceId: string;
  fromVersion: number;
  toVersion: number;
  changes: StudioVersionDiffChange[];
}

export function diffVersionSnapshots(
  fromObj: Record<string, unknown>,
  toObj: Record<string, unknown>,
  prefix = ''
): StudioVersionDiffChange[] {
  const changes: StudioVersionDiffChange[] = [];
  const keys = new Set([...Object.keys(fromObj), ...Object.keys(toObj)]);
  for (const key of Array.from(keys).sort()) {
    const path = prefix ? `${prefix}.${key}` : key;
    const hasFrom = Object.prototype.hasOwnProperty.call(fromObj, key);
    const hasTo = Object.prototype.hasOwnProperty.call(toObj, key);
    if (!hasFrom) {
      changes.push({ path, kind: 'added', after: toObj[key] });
      continue;
    }
    if (!hasTo) {
      changes.push({ path, kind: 'removed', before: fromObj[key] });
      continue;
    }
    const a = fromObj[key];
    const b = toObj[key];
    if (
      typeof a === 'object' &&
      a !== null &&
      !Array.isArray(a) &&
      typeof b === 'object' &&
      b !== null &&
      !Array.isArray(b)
    ) {
      changes.push(
        ...diffVersionSnapshots(a as Record<string, unknown>, b as Record<string, unknown>, path)
      );
      continue;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      changes.push({ path, kind: 'changed', before: a, after: b });
    }
  }
  return changes;
}

/**
 * Preflight render inspection report returned for AI agents and Studio QA.
 */
export interface RenderPreflightIssue {
  severity: 'error' | 'warning' | 'info';
  code:
    | 'HORIZONTAL_OVERFLOW'
    | 'CLIPPED_CONTENT'
    | 'BROKEN_IMAGE'
    | 'OVERLAPPING_GEO_LABELS'
    | 'CONSOLE_ERROR'
    | 'PAGE_ERROR'
    | 'LOW_CONTRAST'
    | 'SANDBOX_TIMEOUT';
  message: string;
  selector?: string;
  details?: Record<string, unknown>;
}

export interface RenderPreflightReport {
  ok: boolean;
  viewportWidth: number;
  documentScrollWidth: number;
  documentScrollHeight: number;
  clippedElementCount: number;
  brokenImageCount: number;
  overlappingGeoLabelCount: number;
  consoleErrors: string[];
  issues: RenderPreflightIssue[];
  previewThumbnailBase64?: string;
}

export const StudioBatchRenderItemSchema = z.object({
  itemId: z.string().min(1).max(120).optional(),
  kind: z.enum(['template', 'custom_block', 'blocks']).default('template'),
  targetId: z.string().min(1).max(140).optional(),
  version: z.number().int().min(1).optional(),
  blocks: z.array(z.record(z.string(), z.unknown())).optional(),
  data: z.record(z.string(), z.unknown()).default({}),
  format: z
    .enum([
      'html',
      'email_html',
      'png',
      'webp',
      'jpeg',
      'pdf',
      'svg',
      'json',
      'mp4',
      'webm',
      'gif',
      'pptx',
      'docx',
    ])
    .default('png'),
  delivery: z.enum(['upload', 'base64']).default('upload'),
  theme: z.enum(['light', 'dark']).optional(),
  width: z.number().int().min(240).max(4096).optional(),
  height: z.number().int().min(200).max(8192).nullable().optional(),
  deviceScaleFactor: z.number().min(1).max(3).optional(),
  brandId: z.string().min(1).max(120).optional(),
  locale: z.string().min(2).max(32).optional(),
  filename: z.string().min(1).max(180).optional(),
});
export type StudioBatchRenderItem = z.infer<typeof StudioBatchRenderItemSchema>;

export const StudioBatchRenderRequestSchema = z.object({
  items: z.array(StudioBatchRenderItemSchema).min(1).max(50),
  idempotencyKey: z.string().min(1).max(140).optional(),
  webhookUrl: z.string().url().optional(),
  webhookSecret: z.string().min(8).max(200).optional(),
});
export type StudioBatchRenderRequest = z.infer<typeof StudioBatchRenderRequestSchema>;

export interface StudioBatchRenderItemResult {
  itemId: string;
  status: 'completed' | 'failed';
  format: string;
  mimeType?: string;
  width?: number;
  height?: number | null;
  url?: string;
  key?: string;
  bufferBase64?: string;
  error?: string;
  durationMs?: number;
}

export interface StudioRenderJob {
  id: string;
  idempotencyKey?: string;
  organizationId: string;
  createdBy: string;
  status: 'queued' | 'processing' | 'completed' | 'partial' | 'failed';
  items: StudioBatchRenderItem[];
  results: StudioBatchRenderItemResult[];
  webhookUrl?: string;
  webhookSecret?: string;
  webhookDeliveredAt?: string;
  totalCount: number;
  completedCount: number;
  failedCount: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export const StudioDataSourceInputSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  name: z.string().min(1).max(200),
  description: z.string().max(1000).default(''),
  visibility: ResourceVisibilitySchema.default('private'),
  sourceType: z.enum(['json_url', 'csv_url', 'geojson_url']).default('json_url'),
  url: z.string().url(),
  headers: z.record(z.string(), z.string()).default({}),
  mapping: z.record(z.string(), z.string()).default({}),
  ttlSeconds: z.number().int().min(10).max(86400).default(300),
  scheduleCron: z.string().max(100).optional(),
  targetTemplateId: z.string().max(140).optional(),
  targetFormat: z.string().max(32).optional(),
  webhookUrl: z.string().url().optional(),
});
export type StudioDataSourceInput = z.infer<typeof StudioDataSourceInputSchema>;

export const StudioDataSourceUpdateSchema = StudioDataSourceInputSchema.partial();
export type StudioDataSourceUpdate = z.infer<typeof StudioDataSourceUpdateSchema>;

export interface StudioDataSource {
  id: string;
  name: string;
  description: string;
  visibility: ResourceVisibility;
  organizationId?: string;
  createdBy: string;
  sourceType: 'json_url' | 'csv_url' | 'geojson_url';
  url: string;
  headers: Record<string, string>;
  mapping: Record<string, string>;
  ttlSeconds: number;
  scheduleCron?: string;
  targetTemplateId?: string;
  targetFormat?: string;
  webhookUrl?: string;
  lastFetchedAt?: string;
  lastData?: Record<string, unknown>;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export const StudioStarterPackSchema = z.object({
  packVersion: z.string().default('1.0'),
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).default(''),
  category: z.string().max(80).default('general'),
  brandKits: z.array(StudioBrandKitInputSchema).default([]),
  customBlocks: z.array(z.record(z.string(), z.unknown())).default([]),
  templates: z.array(z.record(z.string(), z.unknown())).default([]),
});
export type StudioStarterPack = z.infer<typeof StudioStarterPackSchema>;
