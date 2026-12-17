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

export async function listBlockTemplates(category?: string): Promise<BlockTemplate[]> {
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  return request<BlockTemplate[]>(`/api/block-templates${query}`);
}

export async function getBlockTemplate(idOrSlug: string): Promise<BlockTemplate> {
  return request<BlockTemplate>(`/api/block-templates/${encodeURIComponent(idOrSlug)}`);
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

export async function downloadBlockTemplateBinary(
  idOrSlug: string,
  req: ClientTemplateRenderParams
): Promise<{ blob: Blob; contentType: string; filename: string }> {
  const baseUrl = typeof window !== 'undefined' ? '' : apiBaseUrl();
  const token = getAuthToken();
  const path = `/api/block-templates/${encodeURIComponent(idOrSlug)}/render`;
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
  const filename = match?.[1] || `${idOrSlug}.${req.format || 'png'}`;
  const blob = await res.blob();
  return { blob, contentType, filename };
}
