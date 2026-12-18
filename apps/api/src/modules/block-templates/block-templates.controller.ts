import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { AuthService, type AuthenticatedPrincipal } from '@ai-news/auth';
import { db } from '@ai-news/database';
import {
  BlockTemplateService,
  CustomBlockService,
  StudioBrandKitService,
  StudioVersionService,
} from '@ai-news/stories';
import {
  exportTemplate,
  exportTemplateSlots,
  inspectTemplateRender,
} from '@ai-news/block-renderer';
import {
  auditTemplateBlueprint,
  autoPaginateTemplateSlots,
  generateTypedClientSdk,
  hydrateTemplate,
} from '@ai-news/block-studio';
import {
  BlockTemplateBrandSchema,
  BlockTemplateCanvasSchema,
  BlockTemplateInputSchema,
  BlockTemplateSlotSchema,
  BlockTemplateUpdateSchema,
  BlocksRenderRequestSchema,
  TemplateCanvasPresetSchema,
  TemplateRenderRequestSchema,
  mergeBrandWithKit,
  type BlockTemplate,
  type BlockTemplateCanvas,
  type BlockTemplateInput,
  type BlockTemplateUpdate,
} from '@ai-news/schemas';
import { NotFoundError, ValidationError } from '@ai-news/shared';
import {
  NestAuthGuard,
  Principal,
  RequireScope,
  Roles,
  type AuthenticatedRequest,
} from '../../common/auth.guard';
import {
  assertApiKeyTemplateAllowed,
  principalAccessContext,
  sendRenderedAssetReply,
} from './render-response.helper';

const VerifyRenderRequestSchema = z
  .object({
    templateId: z.string().min(1).max(140).optional(),
    version: z.number().int().min(1).optional(),
    blocks: z.array(BlockTemplateSlotSchema).min(1).optional(),
    data: z.record(z.string(), z.unknown()).default({}),
    canvas: BlockTemplateCanvasSchema.partial().optional(),
    theme: z.enum(['light', 'dark']).optional(),
    width: z.number().int().min(240).max(4096).optional(),
    height: z.number().int().min(200).max(8192).nullable().optional(),
    brandId: z.string().min(1).max(120).optional(),
    brand: BlockTemplateBrandSchema.partial().optional(),
    locale: z.string().min(2).max(32).optional(),
    rtl: z.boolean().optional(),
    interactive: z.boolean().optional(),
    includePreviewThumbnail: z.boolean().optional(),
  })
  .refine((v) => Boolean(v.templateId) || Boolean(v.blocks?.length), {
    message: 'Provide either templateId or non-empty blocks array.',
  });

const CodegenRequestSchema = z.object({
  language: z.enum(['typescript', 'python', 'zod']).default('typescript'),
  templateIds: z.array(z.string().min(1).max(140)).max(50).optional(),
  customBlockTypes: z.array(z.string().min(1).max(140)).max(50).optional(),
  baseUrl: z.string().url().optional(),
});

const AutoPaginateRequestSchema = z.object({
  targetPreset: TemplateCanvasPresetSchema.optional(),
  apply: z.boolean().optional(),
});

@Controller('api')
@UseGuards(NestAuthGuard)
export class BlockTemplatesController {
  private readonly templates: BlockTemplateService;
  private readonly customBlocks: CustomBlockService;
  private readonly brandKits: StudioBrandKitService;
  private readonly versions: StudioVersionService;

  constructor() {
    this.templates = new BlockTemplateService(db);
    this.customBlocks = new CustomBlockService(db);
    this.brandKits = new StudioBrandKitService(db);
    this.versions = new StudioVersionService(db);
  }

  private async resolveBrandAndLocale(
    ctx: ReturnType<typeof principalAccessContext>,
    options: {
      brandId?: string;
      templateBrand?: BlockTemplateCanvas['brand'];
      requestBrand?: BlockTemplateCanvas['brand'];
      locale?: string;
      rtl?: boolean;
    }
  ) {
    const brandKit = options.brandId ? await this.brandKits.get(options.brandId, ctx) : null;
    if (options.brandId && !brandKit) {
      throw new NotFoundError('StudioBrandKit', options.brandId);
    }
    return {
      brand: mergeBrandWithKit(options.templateBrand, brandKit, options.requestBrand),
      locale: options.locale ?? brandKit?.locale?.locale,
      rtl: options.rtl ?? brandKit?.locale?.rtl,
    };
  }

  @Get('block-templates')
  @RequireScope('news:read')
  async list(
    @Query('category') category: string | undefined,
    @Query('mineOnly') mineOnly: string | undefined,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() req: AuthenticatedRequest
  ): Promise<BlockTemplate[]> {
    const list = await this.templates.list(category, principalAccessContext(principal));
    const allowed = req.studioApiKeyAllowedTemplates;
    return list.filter((t) => {
      if (mineOnly === 'true' && (t.builtIn || t.createdBy !== principal.id)) {
        return false;
      }
      if (allowed && allowed.length > 0) {
        return allowed.includes(t.id) || allowed.includes(t.slug);
      }
      return true;
    });
  }

  @Post('block-templates/audit')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  async auditBlueprint(@Body() body: unknown, @Principal() principal: AuthenticatedPrincipal) {
    const candidate =
      typeof body === 'object' && body !== null && 'template' in body
        ? (body as { template: unknown }).template
        : body;
    const customBlocks = await this.customBlocks.list(undefined, principalAccessContext(principal));
    return auditTemplateBlueprint(candidate as BlockTemplateInput, { customBlocks });
  }

  @Post('renders/verify')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  async verifyRender(
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() httpReq: AuthenticatedRequest
  ) {
    const parsed = VerifyRenderRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid preflight verify request: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    const req = parsed.data;
    const ctx = principalAccessContext(principal);
    const customBlocks = await this.customBlocks.list(undefined, ctx);

    let targetTemplate: Pick<BlockTemplate, 'name' | 'canvas' | 'variables' | 'blocks'>;
    if (req.templateId) {
      const tpl = await this.templates.get(req.templateId, ctx, req.version);
      if (!tpl) throw new NotFoundError('BlockTemplate', req.templateId);
      assertApiKeyTemplateAllowed(httpReq, tpl.id, tpl.slug);
      targetTemplate = tpl;
    } else {
      targetTemplate = {
        name: 'Ad-hoc Verify Canvas',
        canvas: {
          preset: 'auto',
          width: 1200,
          height: null,
          padding: 40,
          gap: 24,
          theme: 'dark',
          layout: 'stack',
          columns: 1,
          deviceScaleFactor: 2,
          ...(req.canvas ?? {}),
        },
        variables: [],
        blocks: req.blocks!,
      };
    }

    const resolved = await this.resolveBrandAndLocale(ctx, {
      brandId: req.brandId,
      templateBrand: targetTemplate.canvas.brand,
      requestBrand: req.brand,
      locale: req.locale,
      rtl: req.rtl,
    });

    return inspectTemplateRender(targetTemplate, req.data, {
      theme: req.theme,
      width: req.width,
      height: req.height,
      brand: resolved.brand,
      locale: resolved.locale,
      rtl: resolved.rtl,
      interactive: req.interactive,
      includePreviewThumbnail: req.includePreviewThumbnail,
      customBlocks,
    });
  }

  @Post('studio/codegen')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  async codegen(
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() httpReq: AuthenticatedRequest
  ) {
    const parsed = CodegenRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid codegen request.', parsed.error.issues);
    }

    const req = parsed.data;
    const ctx = principalAccessContext(principal);
    const [allTemplates, allCustomBlocks] = await Promise.all([
      this.templates.list(undefined, ctx),
      this.customBlocks.list(undefined, ctx),
    ]);

    const allowed = httpReq.studioApiKeyAllowedTemplates;
    const templates = allTemplates.filter((t) => {
      if (allowed && allowed.length > 0 && !allowed.includes(t.id) && !allowed.includes(t.slug)) {
        return false;
      }
      if (req.templateIds?.length) {
        return req.templateIds.includes(t.id) || req.templateIds.includes(t.slug);
      }
      return true;
    });

    const customBlocks = req.customBlockTypes?.length
      ? allCustomBlocks.filter(
          (cb) =>
            req.customBlockTypes!.includes(cb.blockType) || req.customBlockTypes!.includes(cb.id)
        )
      : allCustomBlocks;

    const code = generateTypedClientSdk({
      templates,
      customBlocks,
      language: req.language,
      baseUrl: req.baseUrl,
    });

    return {
      language: req.language,
      templateCount: templates.length,
      customBlockCount: customBlocks.length,
      code,
    };
  }

  @Get('block-templates/:id')
  @RequireScope('news:read')
  async get(
    @Param('id') id: string,
    @Query('version') versionRaw: string | undefined,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() req: AuthenticatedRequest
  ): Promise<BlockTemplate> {
    const version = versionRaw ? Number(versionRaw) : undefined;
    if (versionRaw !== undefined && (!Number.isInteger(version) || (version ?? 0) < 1)) {
      throw new ValidationError('Query parameter "version" must be a positive integer.');
    }

    const template = await this.templates.get(id, principalAccessContext(principal), version);
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    assertApiKeyTemplateAllowed(req, template.id, template.slug);
    return template;
  }

  @Get('block-templates/:id/versions')
  @RequireScope('news:read')
  async listVersions(
    @Param('id') id: string,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() req: AuthenticatedRequest
  ) {
    const template = await this.templates.get(id, principalAccessContext(principal));
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    assertApiKeyTemplateAllowed(req, template.id, template.slug);
    return this.versions.listVersions('block_template', template.id);
  }

  @Get('block-templates/:id/versions/diff')
  @RequireScope('news:read')
  async diffVersions(
    @Param('id') id: string,
    @Query('from') fromRaw: string | undefined,
    @Query('to') toRaw: string | undefined,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() req: AuthenticatedRequest
  ) {
    const fromVer = Number(fromRaw);
    const toVer = Number(toRaw);
    if (!Number.isInteger(fromVer) || fromVer < 1 || !Number.isInteger(toVer) || toVer < 1) {
      throw new ValidationError('Query parameters "from" and "to" must be positive integers.');
    }
    const template = await this.templates.get(id, principalAccessContext(principal));
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    assertApiKeyTemplateAllowed(req, template.id, template.slug);
    return this.versions.diffVersions('block_template', template.id, fromVer, toVer);
  }

  @Post('block-templates/:id/auto-paginate')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  async autoPaginate(
    @Param('id') id: string,
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() req: AuthenticatedRequest
  ): Promise<BlockTemplate> {
    const parsed = AutoPaginateRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid auto-paginate request.', parsed.error.issues);
    }

    const ctx = principalAccessContext(principal);
    const template = await this.templates.get(id, ctx);
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    assertApiKeyTemplateAllowed(req, template.id, template.slug);

    const paginated = autoPaginateTemplateSlots(template, parsed.data.targetPreset);
    if (parsed.data.apply && !template.builtIn) {
      AuthService.requireScope(principal, 'news:write');
      const updated = await this.templates.update(
        template.id,
        { canvas: paginated.canvas, blocks: paginated.blocks },
        ctx
      );
      if (updated) return updated;
    }
    return paginated;
  }

  @Post('block-templates/:id/audit')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  async auditSavedTemplate(
    @Param('id') id: string,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() req: AuthenticatedRequest
  ) {
    const ctx = principalAccessContext(principal);
    const template = await this.templates.get(id, ctx);
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    assertApiKeyTemplateAllowed(req, template.id, template.slug);
    const customBlocks = await this.customBlocks.list(undefined, ctx);
    return auditTemplateBlueprint(template, { customBlocks });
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
    @Principal() principal: AuthenticatedPrincipal,
    @Req() req: AuthenticatedRequest
  ): Promise<BlockTemplate> {
    assertApiKeyTemplateAllowed(req, id);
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
    @Principal() principal: AuthenticatedPrincipal,
    @Req() req: AuthenticatedRequest
  ): Promise<void> {
    assertApiKeyTemplateAllowed(req, id);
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
    @Principal() principal: AuthenticatedPrincipal,
    @Req() httpReq: AuthenticatedRequest
  ) {
    const parsed = TemplateRenderRequestSchema.partial().safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid hydrate payload.', parsed.error.issues);
    }
    const ctx = principalAccessContext(principal);
    const template = await this.templates.get(id, ctx, parsed.data.version);
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    assertApiKeyTemplateAllowed(httpReq, template.id, template.slug);

    const [customBlocks, resolved] = await Promise.all([
      this.customBlocks.list(undefined, ctx),
      this.resolveBrandAndLocale(ctx, {
        brandId: parsed.data.brandId,
        templateBrand: template.canvas.brand,
        requestBrand: parsed.data.brand,
        locale: parsed.data.locale,
        rtl: parsed.data.rtl,
      }),
    ]);

    return hydrateTemplate(template, parsed.data.data ?? {}, {
      theme: parsed.data.theme,
      width: parsed.data.width,
      height: parsed.data.height,
      deviceScaleFactor: parsed.data.deviceScaleFactor,
      brand: resolved.brand,
      locale: resolved.locale,
      rtl: resolved.rtl,
      bleedMm: parsed.data.bleedMm,
      cropMarks: parsed.data.cropMarks,
      customBlocks,
    });
  }

  @Post('block-templates/:id/render')
  @RequireScope('news:read')
  async renderTemplate(
    @Param('id') id: string,
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() httpReq: AuthenticatedRequest,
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
    const template = await this.templates.get(id, ctx, req.version);
    if (!template) {
      throw new NotFoundError('BlockTemplate', id);
    }
    assertApiKeyTemplateAllowed(httpReq, template.id, template.slug);

    const [customBlocks, resolved] = await Promise.all([
      this.customBlocks.list(undefined, ctx),
      this.resolveBrandAndLocale(ctx, {
        brandId: req.brandId,
        templateBrand: template.canvas.brand,
        requestBrand: req.brand,
        locale: req.locale,
        rtl: req.rtl,
      }),
    ]);

    const exported = await exportTemplate(template, req.data, {
      format: req.format,
      version: template.version,
      theme: req.theme,
      width: req.width,
      height: req.height,
      deviceScaleFactor: req.deviceScaleFactor,
      flattenClientBlocks: req.flattenClientBlocks,
      interactive: req.interactive,
      splitSlides: req.splitSlides,
      brand: resolved.brand,
      locale: resolved.locale,
      rtl: resolved.rtl,
      bleedMm: req.bleedMm,
      cropMarks: req.cropMarks,
      skipCache: req.skipCache,
      fps: req.fps,
      durationMs: req.durationMs,
      customBlocks,
    });

    await sendRenderedAssetReply(
      reply,
      exported,
      {
        delivery: req.delivery,
        filenamePrefix: req.filename || template.slug,
        organizationId: principal.organizationId,
        altText: template.name,
        caption: template.description,
        templateId: template.id,
      },
      httpReq
    );
  }

  @Post('blocks/render')
  @RequireScope('news:read')
  async renderAdHocBlocks(
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() httpReq: AuthenticatedRequest,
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

    const ctx = principalAccessContext(principal);
    const [customBlocks, resolved] = await Promise.all([
      this.customBlocks.list(undefined, ctx),
      this.resolveBrandAndLocale(ctx, {
        brandId: req.brandId,
        templateBrand: req.canvas?.brand,
        requestBrand: req.brand,
        locale: req.locale,
        rtl: req.rtl,
      }),
    ]);

    const exported = await exportTemplateSlots(req.blocks, req.data, req.canvas ?? {}, {
      format: req.format,
      flattenClientBlocks: req.flattenClientBlocks,
      interactive: req.interactive,
      splitSlides: req.splitSlides,
      title: req.filename || 'Block Render',
      brand: resolved.brand,
      locale: resolved.locale,
      rtl: resolved.rtl,
      bleedMm: req.bleedMm,
      cropMarks: req.cropMarks,
      skipCache: req.skipCache,
      fps: req.fps,
      durationMs: req.durationMs,
      customBlocks,
    });

    await sendRenderedAssetReply(
      reply,
      exported,
      {
        delivery: req.delivery,
        filenamePrefix: req.filename || 'blocks-render',
        organizationId: principal.organizationId,
        altText: req.filename || 'Rendered block asset',
      },
      httpReq
    );
  }
}
