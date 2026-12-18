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
  UseGuards,
} from '@nestjs/common';
import { AuthService, type AuthenticatedPrincipal, signRenderUrlToken } from '@ai-news/auth';
import { buildSignedIframeEmbedHtml } from '@ai-news/block-renderer';
import { db } from '@ai-news/database';
import {
  MintSignedRenderUrlRequestSchema,
  StudioApiKeyInputSchema,
  StudioBatchRenderRequestSchema,
  StudioBrandKitInputSchema,
  StudioBrandKitUpdateSchema,
  StudioDataSourceInputSchema,
  StudioDataSourceUpdateSchema,
} from '@ai-news/schemas';
import { ForbiddenError, NotFoundError, ValidationError } from '@ai-news/shared';
import {
  BlockTemplateService,
  CustomBlockService,
  StudioApiKeyService,
  StudioBrandKitService,
  StudioDataSourceService,
  StudioPackService,
  StudioRenderJobService,
} from '@ai-news/stories';
import {
  NestAuthGuard,
  Principal,
  RequireScope,
  Roles,
  type AuthenticatedRequest,
} from '../../common/auth.guard';
import { assertApiKeyTemplateAllowed, principalAccessContext } from './render-response.helper';

@Controller('api')
@UseGuards(NestAuthGuard)
export class StudioPlatformController {
  private readonly templates = new BlockTemplateService(db);
  private readonly customBlocks = new CustomBlockService(db);
  private readonly brandKits = new StudioBrandKitService(db);
  private readonly apiKeys = new StudioApiKeyService(db);
  private readonly renderJobs = new StudioRenderJobService(db);
  private readonly dataSources = new StudioDataSourceService(db);
  private readonly packs = new StudioPackService(db);

  // ==================== Brand Kits ====================

  @Get('brand-kits')
  @RequireScope('news:read')
  listBrandKits(@Principal() principal: AuthenticatedPrincipal) {
    return this.brandKits.list(principalAccessContext(principal));
  }

  @Get('brand-kits/:idOrSlug')
  @RequireScope('news:read')
  async getBrandKit(
    @Param('idOrSlug') idOrSlug: string,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const kit = await this.brandKits.get(idOrSlug, principalAccessContext(principal));
    if (!kit) throw new NotFoundError('StudioBrandKit', idOrSlug);
    return kit;
  }

  @Post('brand-kits')
  @HttpCode(HttpStatus.CREATED)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  createBrandKit(@Body() body: unknown, @Principal() principal: AuthenticatedPrincipal) {
    const parsed = StudioBrandKitInputSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid brand kit payload.', parsed.error.issues);
    }
    return this.brandKits.create(parsed.data, principalAccessContext(principal));
  }

  @Put('brand-kits/:idOrSlug')
  @HttpCode(HttpStatus.OK)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async updateBrandKit(
    @Param('idOrSlug') idOrSlug: string,
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const parsed = StudioBrandKitUpdateSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid brand kit update.', parsed.error.issues);
    }
    const updated = await this.brandKits.update(
      idOrSlug,
      parsed.data,
      principalAccessContext(principal)
    );
    if (!updated) throw new NotFoundError('StudioBrandKit', idOrSlug);
    return updated;
  }

  @Delete('brand-kits/:idOrSlug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async deleteBrandKit(
    @Param('idOrSlug') idOrSlug: string,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const deleted = await this.brandKits.delete(idOrSlug, principalAccessContext(principal));
    if (!deleted) throw new NotFoundError('StudioBrandKit', idOrSlug);
  }

  // ==================== Scoped API Keys ====================

  @Get('studio-keys')
  @RequireScope('news:read')
  listApiKeys(@Principal() principal: AuthenticatedPrincipal) {
    return this.apiKeys.listKeys(principalAccessContext(principal));
  }

  @Post('studio-keys')
  @HttpCode(HttpStatus.CREATED)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  createApiKey(@Body() body: unknown, @Principal() principal: AuthenticatedPrincipal) {
    const parsed = StudioApiKeyInputSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid studio API key request.', parsed.error.issues);
    }
    return this.apiKeys.createKey(parsed.data, principal);
  }

  @Delete('studio-keys/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async revokeApiKey(@Param('id') id: string, @Principal() principal: AuthenticatedPrincipal) {
    const revoked = await this.apiKeys.revokeKey(id, principalAccessContext(principal));
    if (!revoked) throw new NotFoundError('StudioApiKey', id);
  }

  // ==================== Signed Render & Embed URLs ====================

  @Post('renders/signed-url')
  @HttpCode(HttpStatus.CREATED)
  @RequireScope('news:read')
  async mintSignedRenderUrl(
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() httpReq: AuthenticatedRequest
  ) {
    const parsed = MintSignedRenderUrlRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid signed render URL request: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    const req = parsed.data;
    const ctx = principalAccessContext(principal);
    let targetTitle = req.targetId;

    if (req.kind === 'custom_block') {
      const def = await this.customBlocks.get(req.targetId, ctx, req.version);
      if (!def) throw new NotFoundError('CustomBlock', req.targetId);
      targetTitle = def.name;
    } else {
      const tpl = await this.templates.get(req.targetId, ctx, req.version);
      if (!tpl) throw new NotFoundError('BlockTemplate', req.targetId);
      assertApiKeyTemplateAllowed(httpReq, tpl.id, tpl.slug);
      targetTitle = tpl.name;
    }

    if (req.brandId) {
      const kit = await this.brandKits.get(req.brandId, ctx);
      if (!kit) throw new NotFoundError('StudioBrandKit', req.brandId);
    }

    const token = signRenderUrlToken(
      {
        kind: req.kind,
        targetId: req.targetId,
        organizationId: principal.organizationId,
        createdBy: principal.id,
        version: req.version,
        data: req.data,
        format: req.format,
        theme: req.theme,
        width: req.width,
        height: req.height,
        deviceScaleFactor: req.deviceScaleFactor,
        brandId: req.brandId,
        locale: req.locale,
        flattenClientBlocks: req.flattenClientBlocks,
        interactive: req.interactive,
      },
      req.ttlSeconds
    );

    const hostHeader = httpReq.headers?.host;
    const protoHeader = httpReq.headers?.['x-forwarded-proto'];
    const proto = typeof protoHeader === 'string' ? protoHeader : 'http';
    const baseUrl = hostHeader ? `${proto}://${hostHeader}` : '';
    const publicPath = `/api/r/${token}`;
    const embedPath = `/api/embed/${token}`;
    const publicUrl = `${baseUrl}${publicPath}`;
    const embedUrl = `${baseUrl}${embedPath}`;
    const oEmbedUrl = `${baseUrl}/api/oembed?url=${encodeURIComponent(publicUrl)}`;

    return {
      token,
      expiresInSeconds: req.ttlSeconds,
      publicPath,
      embedPath,
      publicUrl,
      embedUrl,
      oEmbedUrl,
      iframeHtml: buildSignedIframeEmbedHtml({
        embedUrl: embedUrl || embedPath,
        title: targetTitle,
        width: req.width,
        height: req.height ?? 620,
      }),
    };
  }

  // ==================== Async Batch Render Queue ====================

  @Post('renders/batch')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireScope('news:read')
  async submitBatchRender(
    @Body() body: unknown,
    @Query('inline') inline: string | undefined,
    @Principal() principal: AuthenticatedPrincipal,
    @Req() httpReq: AuthenticatedRequest
  ) {
    const parsed = StudioBatchRenderRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError(
        `Invalid batch render request: ${parsed.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', ')}`,
        parsed.error.issues
      );
    }

    if (parsed.data.items.some((item) => item.delivery === 'upload')) {
      AuthService.requireScope(principal, 'news:media');
    }

    const ctx = principalAccessContext(principal);
    if (httpReq.studioApiKeyAllowedTemplates?.length) {
      for (const item of parsed.data.items) {
        if (item.kind === 'template' && item.targetId) {
          const tpl = await this.templates.get(item.targetId, ctx, item.version);
          assertApiKeyTemplateAllowed(httpReq, item.targetId, tpl?.id, tpl?.slug);
        }
      }
    }

    return this.renderJobs.submitBatch(parsed.data, ctx, {
      runInline: inline === 'true',
    });
  }

  @Get('renders/jobs')
  @RequireScope('news:read')
  listBatchJobs(@Principal() principal: AuthenticatedPrincipal) {
    return this.renderJobs.list(principalAccessContext(principal));
  }

  @Get('renders/jobs/:id')
  @RequireScope('news:read')
  async getBatchJob(@Param('id') id: string, @Principal() principal: AuthenticatedPrincipal) {
    const job = await this.renderJobs.get(id, principalAccessContext(principal));
    if (!job) throw new NotFoundError('StudioRenderJob', id);
    if (
      job.createdBy !== principal.id &&
      principal.role !== 'admin' &&
      !principal.scopes.includes('news:admin')
    ) {
      throw new ForbiddenError('You do not have permission to inspect this render job.');
    }
    return job;
  }

  // ==================== Live External Data Sources ====================

  @Get('data-sources')
  @RequireScope('news:read')
  listDataSources(@Principal() principal: AuthenticatedPrincipal) {
    return this.dataSources.list(principalAccessContext(principal));
  }

  @Get('data-sources/:id')
  @RequireScope('news:read')
  async getDataSource(@Param('id') id: string, @Principal() principal: AuthenticatedPrincipal) {
    const src = await this.dataSources.get(id, principalAccessContext(principal));
    if (!src) throw new NotFoundError('StudioDataSource', id);
    return src;
  }

  @Post('data-sources')
  @HttpCode(HttpStatus.CREATED)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  createDataSource(@Body() body: unknown, @Principal() principal: AuthenticatedPrincipal) {
    const parsed = StudioDataSourceInputSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid data source definition.', parsed.error.issues);
    }
    return this.dataSources.create(parsed.data, principalAccessContext(principal));
  }

  @Put('data-sources/:id')
  @HttpCode(HttpStatus.OK)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async updateDataSource(
    @Param('id') id: string,
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const parsed = StudioDataSourceUpdateSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid data source update.', parsed.error.issues);
    }
    const updated = await this.dataSources.update(
      id,
      parsed.data,
      principalAccessContext(principal)
    );
    if (!updated) throw new NotFoundError('StudioDataSource', id);
    return updated;
  }

  @Delete('data-sources/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  async deleteDataSource(@Param('id') id: string, @Principal() principal: AuthenticatedPrincipal) {
    const removed = await this.dataSources.delete(id, principalAccessContext(principal));
    if (!removed) throw new NotFoundError('StudioDataSource', id);
  }

  @Post('data-sources/:id/fetch')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  fetchDataSource(
    @Param('id') id: string,
    @Body() body: unknown,
    @Principal() principal: AuthenticatedPrincipal
  ) {
    const forceRefresh =
      typeof body === 'object' &&
      body !== null &&
      (body as { forceRefresh?: unknown }).forceRefresh === true;
    return this.dataSources.fetchAndMap(id, principalAccessContext(principal), { forceRefresh });
  }

  // ==================== Portable Starter Packs ====================

  @Get('packs')
  @RequireScope('news:read')
  listPacks() {
    return this.packs.listBuiltinPacks();
  }

  @Post('packs/export')
  @HttpCode(HttpStatus.OK)
  @RequireScope('news:read')
  exportWorkspacePack(@Body() body: unknown, @Principal() principal: AuthenticatedPrincipal) {
    const name =
      typeof body === 'object' &&
      body !== null &&
      typeof (body as { name?: unknown }).name === 'string'
        ? (body as { name: string }).name
        : undefined;
    return this.packs.exportUserWorkspacePack(principalAccessContext(principal), name);
  }

  @Post('packs/import')
  @HttpCode(HttpStatus.OK)
  @Roles('admin', 'editor', 'journalist', 'ai_agent')
  @RequireScope('news:write')
  importPack(@Body() body: unknown, @Principal() principal: AuthenticatedPrincipal) {
    return this.packs.importPack(body, principalAccessContext(principal));
  }
}
