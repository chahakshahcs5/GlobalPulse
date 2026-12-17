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
  Res,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { AuthService, type AuthenticatedPrincipal } from '@ai-news/auth';
import { buildCustomBlockSampleData } from '@ai-news/block-studio';
import { exportCustomBlock } from '@ai-news/block-renderer';
import { db } from '@ai-news/database';
import {
  CustomBlockDefinitionInputSchema,
  CustomBlockDefinitionUpdateSchema,
  TemplateRenderRequestSchema,
  customBlockFieldsToJsonSchema,
  listBlockDefinitions,
  zodToJsonSchema,
  type CustomBlockDefinition,
  type CustomBlockDefinitionInput,
  type CustomBlockDefinitionUpdate,
} from '@ai-news/schemas';
import { NotFoundError, ValidationError } from '@ai-news/shared';
import { CustomBlockService } from '@ai-news/stories';
import { NestAuthGuard, Principal, RequireScope, Roles } from '../../common/auth.guard';
import { principalAccessContext, sendRenderedAssetReply } from './render-response.helper';

@Controller('api')
@UseGuards(NestAuthGuard)
export class CustomBlocksController {
  private readonly customBlocks: CustomBlockService;

  constructor() {
    this.customBlocks = new CustomBlockService(db);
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

  @Get('custom-blocks/:idOrType')
  @RequireScope('news:read')
  async get(@Param('idOrType') idOrType: string, @Principal() principal: AuthenticatedPrincipal) {
    const ctx = principalAccessContext(principal);
    const def = await this.customBlocks.get(idOrType, ctx);
    if (!def) {
      throw new NotFoundError('CustomBlock', idOrType);
    }
    return {
      ...def,
      jsonSchema: customBlockFieldsToJsonSchema(def.fields),
      sampleData: buildCustomBlockSampleData(def),
    };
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
    const def = await this.customBlocks.get(idOrType, ctx);
    if (!def) {
      throw new NotFoundError('CustomBlock', idOrType);
    }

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
        ...(req.brand ? { brand: req.brand } : {}),
      },
      {
        format: req.format,
        theme: req.theme,
        width: req.width,
        height: req.height,
        deviceScaleFactor: req.deviceScaleFactor,
        flattenClientBlocks: req.flattenClientBlocks,
        interactive: req.interactive,
        brand: req.brand,
      }
    );

    await sendRenderedAssetReply(reply, exported, {
      delivery: req.delivery,
      filenamePrefix: req.filename || def.blockType,
      organizationId: principal.organizationId,
      altText: def.name,
      caption: def.description,
      templateId: def.id,
    });
  }
}
