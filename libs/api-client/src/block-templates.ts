/**
 * API Client — Block Templates & Multi-Format Export
 *
 * Lets any external web, server, or studio app list templates, create
 * reusable multi-block layouts, hydrate data, and export PNG/WebP/JPEG/PDF/HTML/SVG.
 */
import type {
  BlockTemplate,
  BlockTemplateInput,
  BlockTemplateUpdate,
  BlocksRenderRequest,
  CustomBlockDefinition,
  CustomBlockDefinitionCreateInput,
  CustomBlockDefinitionUpdate,
  GeoAnalyzeRequest,
  GeoRenderScenesRequest,
  MintSignedRenderUrlRequest,
  RenderPreflightReport,
  StudioApiKey,
  StudioApiKeyCreated,
  StudioApiKeyInput,
  StudioBatchRenderRequest,
  StudioBrandKit,
  StudioBrandKitCreateInput,
  StudioBrandKitUpdate,
  StudioDataSource,
  StudioDataSourceInput,
  StudioDataSourceUpdate,
  StudioRenderJob,
  StudioStarterPack,
  StudioVersionDiff,
  StudioVersionSnapshot,
  TemplateCanvasPreset,
  TemplateRenderRequest,
} from '@ai-news/schemas';
import { ApiError, getAuthToken, request } from './core';
import { apiBaseUrl } from '@ai-news/shared';

export interface RenderedBase64Slide {
  index: number;
  mimeType: string;
  width: number;
  height: number;
  bufferBase64: string;
}

export interface RenderedBase64Response {
  templateId?: string;
  format: string;
  mimeType: string;
  extension: string;
  width: number;
  height: number | null;
  slideCount: number;
  durationMs: number;
  bufferBase64: string;
  slides?: RenderedBase64Slide[];
}

export interface UploadedRenderResponse {
  id: string;
  key: string;
  url: string;
  bucket: string;
  format: string;
  mimeType: string;
  width: number;
  height: number | null;
  bytes: number;
  slideCount: number;
  durationMs: number;
  templateId?: string;
  slides?: Array<{
    index: number;
    key: string;
    url: string;
    mimeType: string;
    width: number;
    height: number;
  }>;
}

export async function listBlockTemplates(
  category?: string,
  mineOnly?: boolean
): Promise<BlockTemplate[]> {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (mineOnly) params.set('mineOnly', 'true');
  const qs = params.toString();
  return request<BlockTemplate[]>(`/api/block-templates${qs ? `?${qs}` : ''}`);
}

export async function getBlockTemplate(idOrSlug: string, version?: number): Promise<BlockTemplate> {
  const qs = version !== undefined ? `?version=${encodeURIComponent(String(version))}` : '';
  return request<BlockTemplate>(`/api/block-templates/${encodeURIComponent(idOrSlug)}${qs}`);
}

export async function createBlockTemplate(input: BlockTemplateInput): Promise<BlockTemplate> {
  return request<BlockTemplate>('/api/block-templates', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateBlockTemplate(
  idOrSlug: string,
  update: BlockTemplateUpdate
): Promise<BlockTemplate> {
  return request<BlockTemplate>(`/api/block-templates/${encodeURIComponent(idOrSlug)}`, {
    method: 'PUT',
    body: JSON.stringify(update),
  });
}

export async function deleteBlockTemplate(idOrSlug: string): Promise<void> {
  await request<void>(`/api/block-templates/${encodeURIComponent(idOrSlug)}`, {
    method: 'DELETE',
  });
}

export async function hydrateBlockTemplate(
  idOrSlug: string,
  payload: Partial<TemplateRenderRequest>
): Promise<{
  ok: boolean;
  issues: Array<{ path: string; message: string }>;
  blocks: unknown[];
  slides: unknown[];
}> {
  return request(`/api/block-templates/${encodeURIComponent(idOrSlug)}/hydrate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export type ClientTemplateRenderParams = Omit<TemplateRenderRequest, 'delivery' | 'data'> & {
  data?: Record<string, unknown>;
};

export type ClientBlocksRenderParams = Omit<BlocksRenderRequest, 'delivery' | 'data'> & {
  data?: Record<string, unknown>;
};

export async function renderBlockTemplateBase64(
  idOrSlug: string,
  req: ClientTemplateRenderParams
): Promise<RenderedBase64Response> {
  return request<RenderedBase64Response>(
    `/api/block-templates/${encodeURIComponent(idOrSlug)}/render`,
    {
      method: 'POST',
      body: JSON.stringify({ data: {}, ...req, delivery: 'base64' }),
    }
  );
}

export async function renderAndUploadBlockTemplate(
  idOrSlug: string,
  req: ClientTemplateRenderParams
): Promise<UploadedRenderResponse> {
  return request<UploadedRenderResponse>(
    `/api/block-templates/${encodeURIComponent(idOrSlug)}/render`,
    {
      method: 'POST',
      body: JSON.stringify({ data: {}, ...req, delivery: 'upload' }),
    }
  );
}

export async function renderBlocksBase64(
  req: ClientBlocksRenderParams
): Promise<RenderedBase64Response> {
  return request<RenderedBase64Response>('/api/blocks/render', {
    method: 'POST',
    body: JSON.stringify({ data: {}, ...req, delivery: 'base64' }),
  });
}

export async function renderAndUploadBlocks(
  req: ClientBlocksRenderParams
): Promise<UploadedRenderResponse> {
  return request<UploadedRenderResponse>('/api/blocks/render', {
    method: 'POST',
    body: JSON.stringify({ data: {}, ...req, delivery: 'upload' }),
  });
}

async function downloadRenderedBinary(
  path: string,
  fallbackBasename: string,
  req: ClientTemplateRenderParams
): Promise<{ blob: Blob; contentType: string; filename: string }> {
  const baseUrl = typeof window !== 'undefined' ? '' : apiBaseUrl();
  const token = getAuthToken();
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ data: {}, ...req, delivery: 'binary' }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(`Render failed with status ${res.status}`, res.status, body);
  }

  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const disp = res.headers.get('content-disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match?.[1] || `${fallbackBasename}.${req.format || 'png'}`;
  const blob = await res.blob();
  return { blob, contentType, filename };
}

export async function downloadBlockTemplateBinary(
  idOrSlug: string,
  req: ClientTemplateRenderParams
): Promise<{ blob: Blob; contentType: string; filename: string }> {
  return downloadRenderedBinary(
    `/api/block-templates/${encodeURIComponent(idOrSlug)}/render`,
    idOrSlug,
    req
  );
}

export interface GeoAnalyzeResponse {
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  totalAreaSqKm: number;
  totalLengthKm: number;
  bbox: [number, number, number, number] | null;
  centroid: [number, number] | null;
  convexHull?: Record<string, unknown> | null;
  bufferPolygon?: Record<string, unknown>;
}

export interface GeoRenderedScenesResponse {
  id?: string;
  title: string;
  format: string;
  count: number;
  scenes: Array<{
    sceneId: string;
    title: string;
    index: number;
    mimeType: string;
    width: number;
    height: number;
    bytes: number;
    bufferBase64?: string;
    key?: string;
    url?: string;
  }>;
}

export async function analyzeGeoJsonData(req: GeoAnalyzeRequest): Promise<GeoAnalyzeResponse> {
  return request<GeoAnalyzeResponse>('/api/geo/analyze', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export async function renderGeoStoryScenes(
  req: Partial<GeoRenderScenesRequest> & Pick<GeoRenderScenesRequest, 'geoStory'>
): Promise<GeoRenderedScenesResponse> {
  return request<GeoRenderedScenesResponse>('/api/geo/render-scenes', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export interface BlockCatalogBuiltInItem {
  blockType: string;
  category: string;
  description: string;
  schemaVersion: string;
  recommendedFor?: string[];
  builtIn: true;
  jsonSchema: Record<string, unknown>;
}

export interface BlockCatalogCustomItem extends CustomBlockDefinition {
  jsonSchema: Record<string, unknown>;
  sampleData: Record<string, unknown>;
}

export interface BlockCatalogResponse {
  total: number;
  builtInCount: number;
  customCount: number;
  builtIn: BlockCatalogBuiltInItem[];
  custom: BlockCatalogCustomItem[];
}

export async function listBlockCatalog(category?: string): Promise<BlockCatalogResponse> {
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  return request<BlockCatalogResponse>(`/api/blocks/catalog${query}`);
}

export async function listCustomBlocks(
  category?: string,
  mineOnly?: boolean
): Promise<CustomBlockDefinition[]> {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (mineOnly) params.set('mineOnly', 'true');
  const qs = params.toString();
  return request<CustomBlockDefinition[]>(`/api/custom-blocks${qs ? `?${qs}` : ''}`);
}

export async function getCustomBlock(
  idOrType: string,
  version?: number
): Promise<BlockCatalogCustomItem> {
  const qs = version !== undefined ? `?version=${encodeURIComponent(String(version))}` : '';
  return request<BlockCatalogCustomItem>(`/api/custom-blocks/${encodeURIComponent(idOrType)}${qs}`);
}

export async function createCustomBlock(
  input: CustomBlockDefinitionCreateInput
): Promise<CustomBlockDefinition> {
  return request<CustomBlockDefinition>('/api/custom-blocks', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateCustomBlock(
  idOrType: string,
  update: CustomBlockDefinitionUpdate
): Promise<CustomBlockDefinition> {
  return request<CustomBlockDefinition>(`/api/custom-blocks/${encodeURIComponent(idOrType)}`, {
    method: 'PUT',
    body: JSON.stringify(update),
  });
}

export async function deleteCustomBlock(idOrType: string): Promise<void> {
  await request<void>(`/api/custom-blocks/${encodeURIComponent(idOrType)}`, {
    method: 'DELETE',
  });
}

export type OptionalFormatRenderParams = Omit<ClientTemplateRenderParams, 'format'> & {
  format?: ClientTemplateRenderParams['format'];
};

export async function renderCustomBlockBase64(
  idOrType: string,
  req: OptionalFormatRenderParams = {}
): Promise<RenderedBase64Response> {
  return request<RenderedBase64Response>(
    `/api/custom-blocks/${encodeURIComponent(idOrType)}/render`,
    {
      method: 'POST',
      body: JSON.stringify({ data: {}, format: 'png', ...req, delivery: 'base64' }),
    }
  );
}

export async function renderAndUploadCustomBlock(
  idOrType: string,
  req: OptionalFormatRenderParams = {}
): Promise<UploadedRenderResponse> {
  return request<UploadedRenderResponse>(
    `/api/custom-blocks/${encodeURIComponent(idOrType)}/render`,
    {
      method: 'POST',
      body: JSON.stringify({ data: {}, format: 'png', ...req, delivery: 'upload' }),
    }
  );
}

export async function downloadCustomBlockBinary(
  idOrType: string,
  req: OptionalFormatRenderParams = {}
): Promise<{ blob: Blob; contentType: string; filename: string }> {
  return downloadRenderedBinary(
    `/api/custom-blocks/${encodeURIComponent(idOrType)}/render`,
    idOrType,
    { format: 'png', ...req }
  );
}

// ==================== Platform Features: Versioning, Audit, Preflight, Codegen ====================

export async function listBlockTemplateVersions(
  idOrSlug: string
): Promise<StudioVersionSnapshot[]> {
  return request<StudioVersionSnapshot[]>(
    `/api/block-templates/${encodeURIComponent(idOrSlug)}/versions`
  );
}

export async function diffBlockTemplateVersions(
  idOrSlug: string,
  fromVersion: number,
  toVersion: number
): Promise<StudioVersionDiff> {
  return request<StudioVersionDiff>(
    `/api/block-templates/${encodeURIComponent(idOrSlug)}/versions/diff?from=${fromVersion}&to=${toVersion}`
  );
}

export async function listCustomBlockVersions(idOrType: string): Promise<StudioVersionSnapshot[]> {
  return request<StudioVersionSnapshot[]>(
    `/api/custom-blocks/${encodeURIComponent(idOrType)}/versions`
  );
}

export async function diffCustomBlockVersions(
  idOrType: string,
  fromVersion: number,
  toVersion: number
): Promise<StudioVersionDiff> {
  return request<StudioVersionDiff>(
    `/api/custom-blocks/${encodeURIComponent(idOrType)}/versions/diff?from=${fromVersion}&to=${toVersion}`
  );
}

export async function autoPaginateBlockTemplate(
  idOrSlug: string,
  options?: { targetPreset?: TemplateCanvasPreset; apply?: boolean }
): Promise<BlockTemplate> {
  return request<BlockTemplate>(
    `/api/block-templates/${encodeURIComponent(idOrSlug)}/auto-paginate`,
    {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    }
  );
}

export interface BlueprintAuditResult {
  ok: boolean;
  score: number;
  suggestions: Array<{
    code: string;
    severity: 'error' | 'warning' | 'info';
    message: string;
    path?: string;
  }>;
}

export async function auditBlockTemplate(idOrSlug: string): Promise<BlueprintAuditResult> {
  return request<BlueprintAuditResult>(
    `/api/block-templates/${encodeURIComponent(idOrSlug)}/audit`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

export async function auditInlineTemplateBlueprint(
  template: BlockTemplateInput
): Promise<BlueprintAuditResult> {
  return request<BlueprintAuditResult>('/api/block-templates/audit', {
    method: 'POST',
    body: JSON.stringify({ template }),
  });
}

export async function verifyRenderOutput(payload: {
  templateId?: string;
  version?: number;
  blocks?: unknown[];
  data?: Record<string, unknown>;
  canvas?: Record<string, unknown>;
  theme?: 'light' | 'dark';
  width?: number;
  height?: number | null;
  brandId?: string;
  locale?: string;
  rtl?: boolean;
  interactive?: boolean;
  includePreviewThumbnail?: boolean;
}): Promise<RenderPreflightReport> {
  return request<RenderPreflightReport>('/api/renders/verify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function generateStudioSdk(payload: {
  language: 'typescript' | 'python' | 'zod';
  templateIds?: string[];
  customBlockTypes?: string[];
  baseUrl?: string;
}): Promise<{
  language: 'typescript' | 'python' | 'zod';
  templateCount: number;
  customBlockCount: number;
  code: string;
}> {
  return request('/api/studio/codegen', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function importHtmlToCustomBlock(payload: {
  html: string;
  css?: string;
  script?: string;
  name?: string;
  blockType?: string;
  description?: string;
  category?: string;
  visibility?: 'private' | 'organization' | 'public';
  save?: boolean;
}): Promise<{
  saved: boolean;
  customBlock?: BlockCatalogCustomItem;
  definition?: CustomBlockDefinitionCreateInput;
}> {
  return request('/api/custom-blocks/import-html', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function joinTabularToGeoJsonApi(payload: {
  rows?: Array<Record<string, unknown>>;
  csv?: string;
  regionKey?: string;
  valueKey?: string;
  latKey?: string;
  lngKey?: string;
  propertyName?: string;
  pointBufferKm?: number;
  colorPalette?: string[];
}): Promise<Record<string, unknown>> {
  return request('/api/geo/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ==================== Brand Kits, API Keys, Signed URLs, Batch Jobs, Connectors, Packs ====================

export async function listBrandKits(): Promise<StudioBrandKit[]> {
  return request<StudioBrandKit[]>('/api/brand-kits');
}

export async function getBrandKit(idOrSlug: string): Promise<StudioBrandKit> {
  return request<StudioBrandKit>(`/api/brand-kits/${encodeURIComponent(idOrSlug)}`);
}

export async function createBrandKit(input: StudioBrandKitCreateInput): Promise<StudioBrandKit> {
  return request<StudioBrandKit>('/api/brand-kits', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateBrandKit(
  idOrSlug: string,
  update: StudioBrandKitUpdate
): Promise<StudioBrandKit> {
  return request<StudioBrandKit>(`/api/brand-kits/${encodeURIComponent(idOrSlug)}`, {
    method: 'PUT',
    body: JSON.stringify(update),
  });
}

export async function deleteBrandKit(idOrSlug: string): Promise<void> {
  await request<void>(`/api/brand-kits/${encodeURIComponent(idOrSlug)}`, {
    method: 'DELETE',
  });
}

export async function listStudioApiKeys(): Promise<StudioApiKey[]> {
  return request<StudioApiKey[]>('/api/studio-keys');
}

export async function createStudioApiKey(input: StudioApiKeyInput): Promise<StudioApiKeyCreated> {
  return request<StudioApiKeyCreated>('/api/studio-keys', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function revokeStudioApiKey(id: string): Promise<void> {
  await request<void>(`/api/studio-keys/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export interface SignedRenderUrlResponse {
  token: string;
  expiresInSeconds: number;
  publicPath: string;
  embedPath: string;
  publicUrl: string;
  embedUrl: string;
  oEmbedUrl: string;
  iframeHtml: string;
}

export async function mintSignedRenderUrl(
  input: Partial<MintSignedRenderUrlRequest> & Pick<MintSignedRenderUrlRequest, 'targetId'>
): Promise<SignedRenderUrlResponse> {
  return request<SignedRenderUrlResponse>('/api/renders/signed-url', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function submitBatchRenderJob(
  payload: StudioBatchRenderRequest,
  options?: { inline?: boolean }
): Promise<StudioRenderJob> {
  const qs = options?.inline ? '?inline=true' : '';
  return request<StudioRenderJob>(`/api/renders/batch${qs}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listBatchRenderJobs(): Promise<StudioRenderJob[]> {
  return request<StudioRenderJob[]>('/api/renders/jobs');
}

export async function getBatchRenderJob(id: string): Promise<StudioRenderJob> {
  return request<StudioRenderJob>(`/api/renders/jobs/${encodeURIComponent(id)}`);
}

export async function listStudioDataSources(): Promise<StudioDataSource[]> {
  return request<StudioDataSource[]>('/api/data-sources');
}

export async function getStudioDataSource(id: string): Promise<StudioDataSource> {
  return request<StudioDataSource>(`/api/data-sources/${encodeURIComponent(id)}`);
}

export async function createStudioDataSource(
  input: StudioDataSourceInput
): Promise<StudioDataSource> {
  return request<StudioDataSource>('/api/data-sources', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateStudioDataSource(
  id: string,
  update: StudioDataSourceUpdate
): Promise<StudioDataSource> {
  return request<StudioDataSource>(`/api/data-sources/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(update),
  });
}

export async function deleteStudioDataSource(id: string): Promise<void> {
  await request<void>(`/api/data-sources/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function fetchStudioDataSource(
  id: string,
  forceRefresh = false
): Promise<{ source: StudioDataSource; data: Record<string, unknown>; cached: boolean }> {
  return request(`/api/data-sources/${encodeURIComponent(id)}/fetch`, {
    method: 'POST',
    body: JSON.stringify({ forceRefresh }),
  });
}

export async function listStarterPacks(): Promise<StudioStarterPack[]> {
  return request<StudioStarterPack[]>('/api/packs');
}

export async function exportWorkspaceStarterPack(name?: string): Promise<StudioStarterPack> {
  return request<StudioStarterPack>('/api/packs/export', {
    method: 'POST',
    body: JSON.stringify(name ? { name } : {}),
  });
}

export async function importStarterPack(
  pack: StudioStarterPack
): Promise<{ importedBrandKits: number; importedCustomBlocks: number; importedTemplates: number }> {
  return request('/api/packs/import', {
    method: 'POST',
    body: JSON.stringify(pack),
  });
}
