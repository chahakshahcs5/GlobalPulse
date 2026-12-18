import { HttpStatus } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { AuthenticatedPrincipal } from '@ai-news/auth';
import { exportTemplate, uploadExportedAsset } from '@ai-news/block-renderer';
import { ForbiddenError } from '@ai-news/shared';
import type { AuthenticatedRequest } from '../../common/auth.guard';

export function safeDownloadFilename(
  raw: string | undefined,
  fallback: string,
  ext: string
): string {
  const base = (raw || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  const stem = base.replace(/\.[a-z0-9]+$/i, '') || 'render';
  return `${stem}.${ext}`;
}

export function principalAccessContext(principal: AuthenticatedPrincipal) {
  return {
    organizationId: principal.organizationId,
    userId: principal.id,
    authorId: principal.id,
    isAdmin: principal.role === 'admin' || principal.scopes.includes('news:admin'),
  };
}

/**
 * Enforces optional per-API-key `allowedTemplates` allow-listing without affecting
 * JWT / OAuth sessions or keys configured for unrestricted workspace access.
 */
export function assertApiKeyTemplateAllowed(
  req: AuthenticatedRequest | undefined,
  ...identifiers: Array<string | undefined>
): void {
  const allowed = req?.studioApiKeyAllowedTemplates;
  if (!allowed || allowed.length === 0) return;
  const matched = identifiers.some((id) => id && allowed.includes(id));
  if (!matched) {
    throw new ForbiddenError('API key is restricted and not allowed to access this template.');
  }
}

export async function sendRenderedAssetReply(
  reply: FastifyReply,
  exported: Awaited<ReturnType<typeof exportTemplate>>,
  meta: {
    delivery: 'binary' | 'base64' | 'upload';
    filenamePrefix: string;
    organizationId: string;
    altText?: string;
    caption?: string;
    templateId?: string;
    cacheControl?: string;
  },
  req?: AuthenticatedRequest
): Promise<void> {
  const cacheStatus = exported.cacheHit ? 'HIT' : 'MISS';

  if (meta.delivery === 'upload') {
    const uploaded = await uploadExportedAsset(exported, {
      organizationId: meta.organizationId,
      filenamePrefix: meta.filenamePrefix,
      altText: meta.altText,
      caption: meta.caption,
    });
    if (exported.etag) {
      reply.header('ETag', exported.etag);
    }
    reply
      .header('X-Render-Cache', cacheStatus)
      .status(HttpStatus.CREATED)
      .send({
        ...uploaded,
        templateId: meta.templateId,
        slideCount: exported.slideCount,
        durationMs: exported.durationMs,
        etag: exported.etag,
        cacheHit: exported.cacheHit ?? false,
      });
    return;
  }

  if (meta.delivery === 'base64') {
    if (exported.etag) {
      reply.header('ETag', exported.etag);
    }
    reply
      .header('X-Render-Cache', cacheStatus)
      .status(HttpStatus.OK)
      .send({
        templateId: meta.templateId,
        format: exported.format,
        mimeType: exported.mimeType,
        extension: exported.extension,
        width: exported.width,
        height: exported.height,
        slideCount: exported.slideCount,
        durationMs: exported.durationMs,
        etag: exported.etag,
        cacheHit: exported.cacheHit ?? false,
        bufferBase64: exported.buffer.toString('base64'),
        slides: exported.slides?.map((slide) => ({
          index: slide.index,
          mimeType: slide.mimeType,
          width: slide.width,
          height: slide.height,
          bufferBase64: slide.buffer.toString('base64'),
        })),
      });
    return;
  }

  const rawIfNoneMatch = req?.headers?.['if-none-match'];
  const headerEtag = typeof rawIfNoneMatch === 'string' ? rawIfNoneMatch.trim() : undefined;
  if (exported.etag && headerEtag === exported.etag) {
    reply
      .status(HttpStatus.NOT_MODIFIED)
      .header('ETag', exported.etag)
      .header('Cache-Control', meta.cacheControl ?? 'private, max-age=300')
      .header('X-Render-Cache', cacheStatus)
      .send();
    return;
  }

  const filename = safeDownloadFilename(meta.filenamePrefix, 'render', exported.extension);
  if (exported.etag) {
    reply.header('ETag', exported.etag);
  }
  reply
    .status(HttpStatus.OK)
    .header('Content-Type', exported.mimeType)
    .header('Content-Disposition', `inline; filename="${filename}"`)
    .header('Cache-Control', meta.cacheControl ?? 'private, max-age=300')
    .header('X-Render-Cache', cacheStatus)
    .header('X-Render-Width', String(exported.width))
    .header('X-Render-Height', String(exported.height ?? 'auto'))
    .header('X-Render-Slides', String(exported.slideCount))
    .header('X-Render-Duration-Ms', String(exported.durationMs))
    .send(exported.buffer);
}
