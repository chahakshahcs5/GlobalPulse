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
import { BlockTemplateService, CustomBlockService } from '@ai-news/stories';
import { exportTemplate, exportTemplateSlots } from '@ai-news/block-renderer';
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
import { principalAccessContext, sendRenderedAssetReply } from './render-response.helper';

@Controller('api')
@UseGuards(NestAuthGuard)
export class BlockTemplatesController {
  private readonly templates: BlockTemplateService;
  private readonly customBlocks: CustomBlockService;

  constructor() {
    this.templates = new BlockTemplateService(db);
    this.customBlocks = new CustomBlockService(db);
  }

  @Get('block-templates')
  @RequireScope('news:read')
  async list(
    @Query('category') category: string | undefined,
    @Query('mineOnly') mineOnly: string | undefined,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<BlockTemplate[]> {
    const list = await this.templates.list(category, principalAccessContext(principal));
    if (mineOnly === 'true') {
      return list.filter((t) => !t.builtIn && t.createdBy === principal.id);
    }
    return list;
  }

  @Get('block-templates/:id')
  @RequireScope('news:read')
  async get(
    @Param('id') id: string,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<BlockTemplate> {
    const template = await this.templates.get(id, principalAccessContext(principal));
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
    return this.templates.create(
      parsed.data as BlockTemplateInput,
      principalAccessContext(principal)
    );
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
    const updated = await this.templates.update(
      id,
      parsed.data as BlockTemplateUpdate,
      principalAccessContext(principal)
    );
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
    const removed = await this.templates.delete(id, principalAccessContext(principal));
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
    const ctx = principalAccessContext(principal);
    const template = await this.templates.get(id, ctx);
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    const customBlocks = await this.customBlocks.list(undefined, ctx);
    return hydrateTemplate(template, parsed.data.data ?? {}, {
      theme: parsed.data.theme,
      width: parsed.data.width,
      height: parsed.data.height,
      deviceScaleFactor: parsed.data.deviceScaleFactor,
      brand: parsed.data.brand,
      customBlocks,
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

    const ctx = principalAccessContext(principal);
    const template = await this.templates.get(id, ctx);
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }

    const customBlocks = await this.customBlocks.list(undefined, ctx);
    const exported = await exportTemplate(template, req.data, {
      format: req.format,
      theme: req.theme,
      width: req.width,
      height: req.height,
      deviceScaleFactor: req.deviceScaleFactor,
      flattenClientBlocks: req.flattenClientBlocks,
      interactive: req.interactive,
      splitSlides: req.splitSlides,
      brand: req.brand,
      customBlocks,
    });

    await sendRenderedAssetReply(reply, exported, {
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

    const customBlocks = await this.customBlocks.list(undefined, principalAccessContext(principal));
    const exported = await exportTemplateSlots(req.blocks, req.data, req.canvas ?? {}, {
      format: req.format,
      flattenClientBlocks: req.flattenClientBlocks,
      interactive: req.interactive,
      splitSlides: req.splitSlides,
      title: req.filename || 'Block Render',
      customBlocks,
    });

    await sendRenderedAssetReply(reply, exported, {
      delivery: req.delivery,
      filenamePrefix: req.filename || 'blocks-render',
      organizationId: principal.organizationId,
      altText: req.filename || 'Rendered block asset',
    });
  }
}
