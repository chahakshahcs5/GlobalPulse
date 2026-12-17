import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { AuthService, type AuthenticatedPrincipal } from '@ai-news/auth';
import { db } from '@ai-news/database';
import { BlockTemplateService } from '@ai-news/stories';
import { exportTemplate, exportTemplateSlots, uploadExportedAsset } from '@ai-news/block-renderer';
import { hydrateTemplate } from '@ai-news/block-studio';
import {
  BlockTemplateInputSchema,
  BlockTemplateUpdateSchema,
  BlocksRenderRequestSchema,
  TemplateRenderRequestSchema,
  type BlockTemplate,
  type BlockTemplateInput,
  type BlockTemplateUpdate,
} from '@ai-news/schemas';
import { NotFoundError, ValidationError } from '@ai-news/shared';
import { NestAuthGuard, RequireScope, Roles, Principal } from '../../common/auth.guard';

function safeDownloadFilename(raw: string | undefined, fallback: string, ext: string): string {
  const base = (raw || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  const stem = base.replace(/\.[a-z0-9]+$/i, '') || 'render';
  return `${stem}.${ext}`;
}

@Controller('api')
@UseGuards(NestAuthGuard)
export class BlockTemplatesController {
  private readonly templates: BlockTemplateService;

  constructor() {
    this.templates = new BlockTemplateService(db);
  }

  @Get('block-templates')
  @RequireScope('news:read')
  async list(
    @Query('category') category: string | undefined,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<BlockTemplate[]> {
    return this.templates.list(category, { organizationId: principal.organizationId });
  }

  @Get('block-templates/:id')
  @RequireScope('news:read')
  async get(
    @Param('id') id: string,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<BlockTemplate> {
    const template = await this.templates.get(id, { organizationId: principal.organizationId });
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    return template;
  }

  @Post('block-templates')
  @HttpCode(HttpStatus.CREATED)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async create(
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<BlockTemplate> {
    const parsed = BlockTemplateInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid block template: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }
    return this.templates.create(parsed.data as BlockTemplateInput, {
      organizationId: principal.organizationId,
      authorId: principal.id,
    });
  }

  @Put('block-templates/:id')
  @HttpCode(HttpStatus.OK)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<BlockTemplate> {
    const parsed = BlockTemplateUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid block template update: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }
    const updated = await this.templates.update(id, parsed.data as BlockTemplateUpdate, {
      organizationId: principal.organizationId,
    });
    if (!updated) {
      throw new NotFoundError('BlockTemplate', id);
    }
    return updated;
  }

  @Delete('block-templates/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async remove(
    @Param('id') id: string,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<void> {
    const removed = await this.templates.delete(id, { organizationId: principal.organizationId });
    if (!removed) {
      throw new NotFoundError('BlockTemplate', id);
    }
  }

  @Post('block-templates/:id/hydrate')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  async hydrate(
    @Param('id') id: string,
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const parsed = TemplateRenderRequestSchema.partial().safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid hydrate payload.', parsed.error.issues);
    }
    const template = await this.templates.get(id, { organizationId: principal.organizationId });
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    return hydrateTemplate(template, parsed.data.data ?? {}, {
      theme: parsed.data.theme,
      width: parsed.data.width,
      height: parsed.data.height,
      deviceScaleFactor: parsed.data.deviceScaleFactor,
      brand: parsed.data.brand,
    });
  }

  @Post('block-templates/:id/render')
  @RequireScope('news:read')
  async renderTemplate(
    @Param('id') id: string,
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const parsed = TemplateRenderRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid render request: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    const req = parsed.data;
    if (req.delivery === 'upload') {
      AuthService.requireScope(principal, 'news:media');
    }

    const template = await this.templates.get(id, { organizationId: principal.organizationId });
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }

    const exported = await exportTemplate(template, req.data, {
      format: req.format,
      theme: req.theme,
      width: req.width,
      height: req.height,
      deviceScaleFactor: req.deviceScaleFactor,
      flattenClientBlocks: req.flattenClientBlocks,
      splitSlides: req.splitSlides,
      brand: req.brand,
    });

    await this.sendRenderedResponse(reply, exported, {
      delivery: req.delivery,
      filenamePrefix: req.filename || template.slug,
      organizationId: principal.organizationId,
      altText: template.name,
      caption: template.description,
      templateId: template.id,
    });
  }

  @Post('blocks/render')
  @RequireScope('news:read')
  async renderAdHocBlocks(
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const parsed = BlocksRenderRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid ad-hoc render request: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    const req = parsed.data;
    if (req.delivery === 'upload') {
      AuthService.requireScope(principal, 'news:media');
    }

    const exported = await exportTemplateSlots(req.blocks, req.data, req.canvas ?? {}, {
      format: req.format,
      flattenClientBlocks: req.flattenClientBlocks,
      splitSlides: req.splitSlides,
      title: req.filename || 'Block Render',
    });

    await this.sendRenderedResponse(reply, exported, {
      delivery: req.delivery,
      filenamePrefix: req.filename || 'blocks-render',
      organizationId: principal.organizationId,
      altText: req.filename || 'Rendered block asset',
    });
  }

  private async sendRenderedResponse(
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
}
