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
import { buildCustomBlockSampleData, parseHtmlSnippetToCustomBlock } from '@ai-news/block-studio';
import { exportCustomBlock } from '@ai-news/block-renderer';
import { db } from '@ai-news/database';
import {
  CustomBlockCategorySchema,
  CustomBlockDefinitionInputSchema,
  CustomBlockDefinitionUpdateSchema,
  ResourceVisibilitySchema,
  TemplateRenderRequestSchema,
  customBlockFieldsToJsonSchema,
  listBlockDefinitions,
  mergeBrandWithKit,
  zodToJsonSchema,
  type CustomBlockDefinition,
  type CustomBlockDefinitionInput,
  type CustomBlockDefinitionUpdate,
} from '@ai-news/schemas';
import { NotFoundError, ValidationError } from '@ai-news/shared';
import { CustomBlockService, StudioBrandKitService, StudioVersionService } from '@ai-news/stories';
import {
  NestAuthGuard,
  Principal,
  RequireScope,
  Roles,
  type AuthenticatedRequest,
} from '../../common/auth.guard';
import { principalAccessContext, sendRenderedAssetReply } from './render-response.helper';

const ImportHtmlSnippetSchema = z.object({
  html: z.string().min(1).max(120000),
  css: z.string().max(60000).optional(),
  script: z.string().max(80000).optional(),
  name: z.string().min(1).max(200).optional(),
  blockType: z.string().min(2).max(64).optional(),
  description: z.string().max(1000).optional(),
  category: CustomBlockCategorySchema.optional(),
  visibility: ResourceVisibilitySchema.optional(),
  save: z.boolean().default(false),
});

@Controller('api')
@UseGuards(NestAuthGuard)
export class CustomBlocksController {
  private readonly customBlocks: CustomBlockService;
  private readonly versions: StudioVersionService;
  private readonly brandKits: StudioBrandKitService;

  constructor() {
    this.customBlocks = new CustomBlockService(db);
    this.versions = new StudioVersionService(db);
    this.brandKits = new StudioBrandKitService(db);
  }

  /**
   * Unified block discovery endpoint returning built-in system blocks AND the
   * authenticated user's custom blocks (strictly scoped per user/org).
   */
  @Get('blocks/catalog')
  @RequireScope('news:read')
  async catalog(
    @Query('category') category: string | undefined,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const ctx = principalAccessContext(principal);
    const builtInDefs = listBlockDefinitions().filter((d) => !category || d.category === category);
    const userCustom = await this.customBlocks.list(category, ctx);

    return {
      total: builtInDefs.length + userCustom.length,
      builtInCount: builtInDefs.length,
      customCount: userCustom.length,
      builtIn: builtInDefs.map((def) => ({
        blockType: def.type,
        category: def.category,
        description: def.description,
        schemaVersion: def.schemaVersion,
        recommendedFor: def.recommendedFor,
        builtIn: true,
        jsonSchema: zodToJsonSchema(def.schema),
      })),
      custom: userCustom.map((def) => ({
        ...def,
        jsonSchema: customBlockFieldsToJsonSchema(def.fields),
        sampleData: buildCustomBlockSampleData(def),
      })),
    };
  }

  @Get('custom-blocks')
  @RequireScope('news:read')
  async list(
    @Query('category') category: string | undefined,
    @Query('mineOnly') mineOnly: string | undefined,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<CustomBlockDefinition[]> {
    const ctx = principalAccessContext(principal);
    const list = await this.customBlocks.list(category, ctx);
    if (mineOnly === 'true') {
      return list.filter((b) => b.createdBy === principal.id);
    }
    return list;
  }

  @Post('custom-blocks/import-html')
  @HttpCode(HttpStatus.OK)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async importHtmlSnippet(@Body() body: unknown, @Principal() principal: AuthenticatedPrincipal) {
    const parsed = ImportHtmlSnippetSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid HTML snippet import payload: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    const definitionInput = parseHtmlSnippetToCustomBlock(parsed.data);
    if (parsed.data.save) {
      const saved = await this.customBlocks.create(
        definitionInput,
        principalAccessContext(principal)
      );
      return {
        saved: true,
        customBlock: {
          ...saved,
          jsonSchema: customBlockFieldsToJsonSchema(saved.fields),
          sampleData: buildCustomBlockSampleData(saved),
        },
      };
    }

    return {
      saved: false,
      definition: definitionInput,
    };
  }

  @Get('custom-blocks/:idOrType')
  @RequireScope('news:read')
  async get(
    @Param('idOrType') idOrType: string,
    @Query('version') versionRaw: string | undefined,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const version = versionRaw ? Number(versionRaw) : undefined;
    if (versionRaw !== undefined && (!Number.isInteger(version) || (version ?? 0) < 1)) {
      throw new ValidationError('Query parameter "version" must be a positive integer.');
    }

    const ctx = principalAccessContext(principal);
    const def = await this.customBlocks.get(idOrType, ctx, version);
    if (!def) {
      throw new NotFoundError('CustomBlock', idOrType);
    }
    return {
      ...def,
      jsonSchema: customBlockFieldsToJsonSchema(def.fields),
      sampleData: buildCustomBlockSampleData(def),
    };
  }

  @Get('custom-blocks/:idOrType/versions')
  @RequireScope('news:read')
  async listVersions(
    @Param('idOrType') idOrType: string,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const ctx = principalAccessContext(principal);
    const def = await this.customBlocks.get(idOrType, ctx);
    if (!def) {
      throw new NotFoundError('CustomBlock', idOrType);
    }
    return this.versions.listVersions('custom_block', def.id);
  }

  @Get('custom-blocks/:idOrType/versions/diff')
  @RequireScope('news:read')
  async diffVersions(
    @Param('idOrType') idOrType: string,
    @Query('from') fromRaw: string | undefined,
    @Query('to') toRaw: string | undefined,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const fromVer = Number(fromRaw);
    const toVer = Number(toRaw);
    if (!Number.isInteger(fromVer) || fromVer < 1 || !Number.isInteger(toVer) || toVer < 1) {
      throw new ValidationError('Query parameters "from" and "to" must be positive integers.');
    }

    const ctx = principalAccessContext(principal);
    const def = await this.customBlocks.get(idOrType, ctx);
    if (!def) {
      throw new NotFoundError('CustomBlock', idOrType);
    }
    return this.versions.diffVersions('custom_block', def.id, fromVer, toVer);
  }

  @Post('custom-blocks')
  @HttpCode(HttpStatus.CREATED)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async create(
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<CustomBlockDefinition> {
    const parsed = CustomBlockDefinitionInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid custom block definition: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }
    return this.customBlocks.create(
      parsed.data as CustomBlockDefinitionInput,
      principalAccessContext(principal)
    );
  }

  @Put('custom-blocks/:idOrType')
  @HttpCode(HttpStatus.OK)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async update(
    @Param('idOrType') idOrType: string,
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<CustomBlockDefinition> {
    const parsed = CustomBlockDefinitionUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid custom block update: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }
    const updated = await this.customBlocks.update(
      idOrType,
      parsed.data as CustomBlockDefinitionUpdate,
      principalAccessContext(principal)
    );
    if (!updated) {
      throw new NotFoundError('CustomBlock', idOrType);
    }
    return updated;
  }

  @Delete('custom-blocks/:idOrType')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async remove(
    @Param('idOrType') idOrType: string,
    @Principal() principal: AuthenticatedPrincipal
  ): Promise<void> {
    const removed = await this.customBlocks.delete(idOrType, principalAccessContext(principal));
    if (!removed) {
      throw new NotFoundError('CustomBlock', idOrType);
    }
  }

  @Post('custom-blocks/:idOrType/render')
  @RequireScope('news:read')
  async render(
    @Param('idOrType') idOrType: string,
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
    const def = await this.customBlocks.get(idOrType, ctx, req.version);
    if (!def) {
      throw new NotFoundError('CustomBlock', idOrType);
    }

    const brandKit = req.brandId ? await this.brandKits.get(req.brandId, ctx) : null;
    if (req.brandId && !brandKit) {
      throw new NotFoundError('StudioBrandKit', req.brandId);
    }
    const mergedBrand = mergeBrandWithKit(undefined, brandKit, req.brand);
    const effectiveLocale = req.locale ?? brandKit?.locale?.locale;
    const effectiveRtl = req.rtl ?? brandKit?.locale?.rtl;

    const mergedData = {
      ...buildCustomBlockSampleData(def),
      ...(req.data ?? {}),
    };

    const exported = await exportCustomBlock(
      def,
      mergedData,
      {
        ...(req.width ? { width: req.width } : {}),
        ...(req.height !== undefined ? { height: req.height } : {}),
        ...(req.theme ? { theme: req.theme } : {}),
        ...(req.deviceScaleFactor ? { deviceScaleFactor: req.deviceScaleFactor } : {}),
        ...(mergedBrand ? { brand: mergedBrand } : {}),
      },
      {
        format: req.format,
        version: def.version,
        theme: req.theme,
        width: req.width,
        height: req.height,
        deviceScaleFactor: req.deviceScaleFactor,
        flattenClientBlocks: req.flattenClientBlocks,
        interactive: req.interactive,
        brand: mergedBrand,
        locale: effectiveLocale,
        rtl: effectiveRtl,
        bleedMm: req.bleedMm,
        cropMarks: req.cropMarks,
        skipCache: req.skipCache,
        fps: req.fps,
        durationMs: req.durationMs,
      }
    );

    await sendRenderedAssetReply(
      reply,
      exported,
      {
        delivery: req.delivery,
        filenamePrefix: req.filename || def.blockType,
        organizationId: principal.organizationId,
        altText: def.name,
        caption: def.description,
        templateId: def.id,
      },
      httpReq
    );
  }
}
