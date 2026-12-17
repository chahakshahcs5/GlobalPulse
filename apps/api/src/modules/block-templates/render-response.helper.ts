import { HttpStatus } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { AuthenticatedPrincipal } from '@ai-news/auth';
import { exportTemplate, uploadExportedAsset } from '@ai-news/block-renderer';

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
  }
): Promise<void> {
  if (meta.delivery === 'upload') {
    const uploaded = await uploadExportedAsset(exported, {
      organizationId: meta.organizationId,
      filenamePrefix: meta.filenamePrefix,
      altText: meta.altText,
      caption: meta.caption,
    });
    reply.status(HttpStatus.CREATED).send({
      ...uploaded,
      templateId: meta.templateId,
      slideCount: exported.slideCount,
      durationMs: exported.durationMs,
    });
    return;
  }

  if (meta.delivery === 'base64') {
    reply.status(HttpStatus.OK).send({
      templateId: meta.templateId,
      format: exported.format,
      mimeType: exported.mimeType,
      extension: exported.extension,
      width: exported.width,
      height: exported.height,
      slideCount: exported.slideCount,
      durationMs: exported.durationMs,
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

  const filename = safeDownloadFilename(meta.filenamePrefix, 'render', exported.extension);
  reply
    .status(HttpStatus.OK)
    .header('Content-Type', exported.mimeType)
    .header('Content-Disposition', `inline; filename="${filename}"`)
    .header('X-Render-Width', String(exported.width))
    .header('X-Render-Height', String(exported.height ?? 'auto'))
    .header('X-Render-Slides', String(exported.slideCount))
    .header('X-Render-Duration-Ms', String(exported.durationMs))
    .send(exported.buffer);
}
