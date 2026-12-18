import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { verifyRenderUrlToken } from '@ai-news/auth';
import { buildOEmbedResponse, exportCustomBlock, exportTemplate } from '@ai-news/block-renderer';
import { buildCustomBlockSampleData } from '@ai-news/block-studio';
import { db } from '@ai-news/database';
import { mergeBrandWithKit } from '@ai-news/schemas';
import { NotFoundError, ValidationError } from '@ai-news/shared';
import { BlockTemplateService, CustomBlockService, StudioBrandKitService } from '@ai-news/stories';
import type { AuthenticatedRequest } from '../../common/auth.guard';
import { sendRenderedAssetReply } from './render-response.helper';

/**
 * Un-guarded signed render & oEmbed endpoints. Security relies on cryptographic
 * HMAC-SHA256 signature verification (`verifyRenderUrlToken`) scoped back to the
 * token minter's workspace (`organizationId` + `createdBy`).
 */
@Controller('api')
export class PublicRenderController {
  private readonly templates = new BlockTemplateService(db);
  private readonly customBlocks = new CustomBlockService(db);
  private readonly brandKits = new StudioBrandKitService(db);

  private async renderFromToken(
    token: string,
    overrides?: { forceFormat?: 'html'; forceInteractive?: boolean }
  ) {
    const claims = verifyRenderUrlToken(token);
    const minterCtx = {
      organizationId: claims.organizationId,
      userId: claims.createdBy,
    };

    const brandKit = claims.brandId ? await this.brandKits.get(claims.brandId, minterCtx) : null;
    const customBlocks = await this.customBlocks.list(undefined, minterCtx);
    const mergedBrand = mergeBrandWithKit(undefined, brandKit);
    const locale = claims.locale ?? brandKit?.locale?.locale;
    const rtl = brandKit?.locale?.rtl;
    const format = overrides?.forceFormat ?? claims.format;
    const interactive = overrides?.forceInteractive ?? claims.interactive;

    if (claims.kind === 'custom_block') {
      const def = await this.customBlocks.get(claims.targetId, minterCtx, claims.version);
      if (!def) throw new NotFoundError('CustomBlock', claims.targetId);
      const mergedData = {
        ...buildCustomBlockSampleData(def),
        ...claims.data,
      };
      const exported = await exportCustomBlock(
        def,
        mergedData,
        {
          ...(claims.width ? { width: claims.width } : {}),
          ...(claims.height !== undefined ? { height: claims.height } : {}),
          ...(claims.theme ? { theme: claims.theme } : {}),
          ...(claims.deviceScaleFactor ? { deviceScaleFactor: claims.deviceScaleFactor } : {}),
          ...(mergedBrand ? { brand: mergedBrand } : {}),
        },
        {
          format,
          version: def.version,
          theme: claims.theme,
          width: claims.width,
          height: claims.height,
          deviceScaleFactor: claims.deviceScaleFactor,
          flattenClientBlocks: claims.flattenClientBlocks,
          interactive,
          brand: mergedBrand,
          locale,
          rtl,
        }
      );
      return { claims, title: def.name, slug: def.blockType, id: def.id, exported };
    }

    const template = await this.templates.get(claims.targetId, minterCtx, claims.version);
    if (!template) throw new NotFoundError('BlockTemplate', claims.targetId);

    const templateBrand = mergeBrandWithKit(template.canvas.brand, brandKit);
    const exported = await exportTemplate(template, claims.data, {
      format,
      version: template.version,
      theme: claims.theme,
      width: claims.width,
      height: claims.height,
      deviceScaleFactor: claims.deviceScaleFactor,
      flattenClientBlocks: claims.flattenClientBlocks,
      interactive,
      brand: templateBrand,
      locale,
      rtl,
      customBlocks,
    });
    return { claims, title: template.name, slug: template.slug, id: template.id, exported };
  }

  @Get('r/:token')
  async serveSignedRender(
    @Param('token') token: string,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const result = await this.renderFromToken(token);
    await sendRenderedAssetReply(
      reply,
      result.exported,
      {
        delivery: 'binary',
        filenamePrefix: result.slug,
        organizationId: result.claims.organizationId,
        altText: result.title,
        templateId: result.id,
        cacheControl: 'public, max-age=300',
      },
      req as unknown as AuthenticatedRequest
    );
  }

  @Get('embed/:token')
  async serveSignedEmbed(
    @Param('token') token: string,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const result = await this.renderFromToken(token, {
      forceFormat: 'html',
      forceInteractive: true,
    });
    await sendRenderedAssetReply(
      reply,
      result.exported,
      {
        delivery: 'binary',
        filenamePrefix: result.slug,
        organizationId: result.claims.organizationId,
        altText: result.title,
        templateId: result.id,
        cacheControl: 'public, max-age=300',
      },
      req as unknown as AuthenticatedRequest
    );
  }

  @Get('oembed')
  async oembed(@Query('url') urlRaw: string | undefined, @Req() req: FastifyRequest) {
    if (!urlRaw) {
      throw new ValidationError('Missing required query parameter "url".');
    }
    const match = urlRaw.match(/\/api\/(?:r|embed)\/([^/?#]+)/);
    if (!match || !match[1]) {
      throw new ValidationError(
        'oEmbed url must point to a signed /api/r/:token or /api/embed/:token resource.'
      );
    }

    const token = decodeURIComponent(match[1]);
    const claims = verifyRenderUrlToken(token);
    const minterCtx = {
      organizationId: claims.organizationId,
      userId: claims.createdBy,
    };

    let title = claims.targetId;
    if (claims.kind === 'custom_block') {
      const def = await this.customBlocks.get(claims.targetId, minterCtx, claims.version);
      if (def) title = def.name;
    } else {
      const tpl = await this.templates.get(claims.targetId, minterCtx, claims.version);
      if (tpl) title = tpl.name;
    }

    const hostHeader = req.headers?.host;
    const protoHeader = req.headers?.['x-forwarded-proto'];
    const proto = typeof protoHeader === 'string' ? protoHeader : 'http';
    const baseUrl = hostHeader ? `${proto}://${hostHeader}` : '';

    return buildOEmbedResponse({
      embedUrl: `${baseUrl}/api/embed/${token}`,
      title,
      providerName: 'GlobalPulse Block Studio',
      providerUrl: baseUrl || undefined,
      width: claims.width ?? 1200,
      height: claims.height ?? 620,
      thumbnailUrl: `${baseUrl}/api/r/${token}`,
    });
  }
}
