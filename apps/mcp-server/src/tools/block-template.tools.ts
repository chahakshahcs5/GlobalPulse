import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { DatabaseService } from '@ai-news/database';
import { AuthService, type AuthenticatedPrincipal, signRenderUrlToken } from '@ai-news/auth';
import {
  BlockTemplateService,
  CustomBlockService,
  StudioBrandKitService,
  StudioPackService,
  StudioRenderJobService,
} from '@ai-news/stories';
import {
  auditTemplateBlueprint,
  autoPaginateTemplateSlots,
  buildCustomBlockSampleData,
  buildSampleDataForTemplate,
  generateTypedClientSdk,
  parseHtmlSnippetToCustomBlock,
} from '@ai-news/block-studio';
import {
  buildSignedIframeEmbedHtml,
  exportCustomBlock,
  exportGeoStoryScenes,
  exportTemplate,
  exportTemplateSlots,
  extensionForFormat,
  inspectTemplateRender,
  uploadExportedAsset,
  type ExportedAsset,
} from '@ai-news/block-renderer';
import {
  analyzeGeoJson,
  convexHullFeature,
  createBufferPolygon,
  joinTabularToGeoJson,
  s3Storage,
} from '@ai-news/media';
import {
  BlockTemplateCanvasSchema,
  BlockTemplateCategorySchema,
  BlockTemplateInputSchema,
  BlockTemplateSlotSchema,
  CustomBlockCategorySchema,
  CustomBlockDefinitionInputSchema,
  CustomBlockDefinitionUpdateSchema,
  GeoStoryBlockSchema,
  MintSignedRenderUrlRequestSchema,
  ResourceVisibilitySchema,
  StudioBatchRenderRequestSchema,
  StudioBrandKitInputSchema,
  TemplateCanvasPresetSchema,
  TemplateExportFormatSchema,
  customBlockFieldsToJsonSchema,
  listBlockDefinitions,
  mergeBrandWithKit,
  zodToJsonSchema,
} from '@ai-news/schemas';
import { mcpErrorResponse, mcpJsonResponse } from './tool-helpers';

function accessCtx(principal: AuthenticatedPrincipal) {
  return {
    organizationId: principal.organizationId,
    userId: principal.id,
    isAdmin: principal.role === 'admin' || principal.scopes.includes('news:admin'),
  };
}

async function deliverMcpExportedAsset(
  exported: ExportedAsset,
  meta: {
    delivery: 'inline' | 'upload';
    organizationId: string;
    idField: 'templateId' | 'customBlockId' | 'renderId';
    assetId: string;
    slug: string;
    name: string;
    description?: string;
  }
) {
  if (meta.delivery === 'upload') {
    const uploaded = await uploadExportedAsset(exported, {
      organizationId: meta.organizationId,
      filenamePrefix: meta.slug,
      altText: meta.name,
      caption: meta.description,
    });
    return mcpJsonResponse({
      success: true,
      [meta.idField]: meta.assetId,
      ...uploaded,
      durationMs: exported.durationMs,
    });
  }

  if (exported.format === 'png' || exported.format === 'jpeg' || exported.format === 'webp') {
    return {
      content: [
        {
          type: 'image' as const,
          data: exported.buffer.toString('base64'),
          mimeType: exported.mimeType.split(';')[0].trim(),
        },
        {
          type: 'text' as const,
          text: JSON.stringify(
            {
              [meta.idField]: meta.assetId,
              format: exported.format,
              width: exported.width,
              height: exported.height,
              slideCount: exported.slideCount,
              bytes: exported.buffer.length,
              durationMs: exported.durationMs,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (
    exported.format === 'html' ||
    exported.format === 'email_html' ||
    exported.format === 'svg' ||
    exported.format === 'json'
  ) {
    return mcpJsonResponse({
      [meta.idField]: meta.assetId,
      format: exported.format,
      mimeType: exported.mimeType,
      width: exported.width,
      height: exported.height,
      slideCount: exported.slideCount,
      durationMs: exported.durationMs,
      content: exported.buffer.toString('utf8'),
    });
  }

  return mcpJsonResponse({
    [meta.idField]: meta.assetId,
    format: exported.format,
    mimeType: exported.mimeType,
    width: exported.width,
    height: exported.height,
    slideCount: exported.slideCount,
    bytes: exported.buffer.length,
    durationMs: exported.durationMs,
    bufferBase64: exported.buffer.toString('base64'),
  });
}

export function registerBlockTemplateTools(
  server: McpServer,
  db: DatabaseService,
  getPrincipal: () => AuthenticatedPrincipal
) {
  const service = new BlockTemplateService(db);
  const customBlockService = new CustomBlockService(db);
  const brandKitService = new StudioBrandKitService(db);
  const renderJobService = new StudioRenderJobService(db);
  const packService = new StudioPackService(db);

  server.tool(
    'list_block_templates',
    '[READ-ONLY] List reusable multi-block visual templates (explainer graphics, social OG cards, multi-slide carousels, A4 PDF reports, newsletters, technical specs) scoped to the authenticated principal.',
    {
      category: BlockTemplateCategorySchema.optional().describe(
        'Optional template category filter'
      ),
      mineOnly: z
        .boolean()
        .optional()
        .describe('When true, return only user-authored non-built-in templates created by you'),
    },
    async ({ category, mineOnly }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');

        const templates = await service.list(category, accessCtx(principal));
        const filtered = mineOnly
          ? templates.filter((t) => !t.builtIn && t.createdBy === principal.id)
          : templates;

        return mcpJsonResponse({
          total: filtered.length,
          templates: filtered.map((t) => ({
            id: t.id,
            slug: t.slug,
            name: t.name,
            category: t.category,
            description: t.description,
            builtIn: Boolean(t.builtIn),
            visibility: t.visibility ?? (t.shared ? 'public' : 'private'),
            createdBy: t.createdBy,
            canvas: {
              preset: t.canvas.preset,
              width: t.canvas.width,
              height: t.canvas.height,
              theme: t.canvas.theme,
              layout: t.canvas.layout,
            },
            blockCount: t.blocks.length,
            variables: t.variables.map((v) => ({
              key: v.key,
              label: v.label,
              type: v.type,
              required: v.required,
            })),
          })),
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to list block templates: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'get_block_template',
    '[READ-ONLY] Get full BlockTemplate definition, variable schema, and sample data payload for a template ID or slug.',
    {
      templateId: z.string().min(1).describe('Template ID or slug (e.g. explainer_architecture)'),
    },
    async ({ templateId }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');

        const template = await service.get(templateId, accessCtx(principal));
        if (!template) {
          return mcpErrorResponse(`Block template "${templateId}" not found.`);
        }

        return mcpJsonResponse({
          template,
          sampleData: buildSampleDataForTemplate(template),
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to get block template: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'create_block_template',
    '[WRITE] Create and validate a user-specific reusable multi-block template (defaults to visibility: "private") that can reference built-in blocks and your own custom blocks.',
    {
      template: BlockTemplateInputSchema.describe('Full BlockTemplateInput specification'),
    },
    async ({ template }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:write');

        const created = await service.create(template, accessCtx(principal));

        return mcpJsonResponse({
          success: true,
          template: created,
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to create block template: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'render_block_template',
    'Hydrate a BlockTemplate with structured data, resolve your custom blocks, validate every block against @ai-news/schemas, and export as HTML, Email HTML, PNG, WebP, JPEG, SVG, PDF, or JSON.',
    {
      templateId: z.string().min(1).describe('Template ID or slug'),
      data: z
        .record(z.string(), z.unknown())
        .default({})
        .describe('Input variables for the template'),
      format: TemplateExportFormatSchema.default('png').describe('Target export format'),
      delivery: z
        .enum(['inline', 'upload'])
        .default('inline')
        .describe('Return inline content/image or upload to storage'),
      theme: z.enum(['light', 'dark']).optional(),
      width: z.number().int().min(240).max(4096).optional(),
      height: z.number().int().min(200).max(8192).nullable().optional(),
      deviceScaleFactor: z.number().min(1).max(3).optional(),
      flattenClientBlocks: z.boolean().optional(),
      interactive: z.boolean().optional(),
      splitSlides: z.boolean().optional(),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(
          principal,
          params.delivery === 'upload' ? 'news:media' : 'news:read'
        );

        const ctx = accessCtx(principal);
        const template = await service.get(params.templateId, ctx);
        if (!template) {
          return mcpErrorResponse(`Block template "${params.templateId}" not found.`);
        }

        const customBlocks = await customBlockService.list(undefined, ctx);
        const exported = await exportTemplate(template, params.data, {
          format: params.format,
          theme: params.theme,
          width: params.width,
          height: params.height,
          deviceScaleFactor: params.deviceScaleFactor,
          flattenClientBlocks: params.flattenClientBlocks,
          interactive: params.interactive,
          splitSlides: params.splitSlides,
          customBlocks,
        });

        return await deliverMcpExportedAsset(exported, {
          delivery: params.delivery,
          organizationId: principal.organizationId,
          idField: 'templateId',
          assetId: template.id,
          slug: template.slug,
          name: template.name,
          description: template.description,
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to render block template: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'analyze_geospatial_data',
    '[READ-ONLY] Compute geodesic area (sq km), route length (km), bounding box, centroid, convex hull, and circular buffer GeoJSON around coordinates before authoring a map or geo_story block.',
    {
      geojson: z
        .record(z.string(), z.unknown())
        .describe('Input GeoJSON FeatureCollection, Feature, or Geometry'),
      bufferPoint: z
        .tuple([z.number(), z.number()])
        .optional()
        .describe('Optional [longitude, latitude] center for generating a buffer polygon'),
      bufferKm: z
        .number()
        .min(0.1)
        .max(10000)
        .optional()
        .describe('Buffer radius in kilometers when bufferPoint is supplied'),
      includeConvexHull: z.boolean().optional().default(false),
    },
    async ({ geojson, bufferPoint, bufferKm, includeConvexHull }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');

        const summary = analyzeGeoJson(geojson);
        const bufferPolygon =
          bufferPoint && bufferKm ? createBufferPolygon(bufferPoint, bufferKm) : undefined;
        const convexHull = includeConvexHull ? convexHullFeature(geojson) : undefined;

        return mcpJsonResponse({
          ...summary,
          ...(bufferPolygon ? { bufferPolygon } : {}),
          ...(convexHull ? { convexHull } : {}),
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to analyze geospatial data: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'render_geo_story_scenes',
    'Render every storyboard scene of a geo_story block (2D/3D globe camera keyframes, routes, choropleths, weather overlays, annotations) into SVG, PNG, WebP, JPEG frames or a multi-page PDF, with optional storage upload.',
    {
      geoStory: GeoStoryBlockSchema.shape.data.describe('Complete geo_story block data payload'),
      format: z.enum(['svg', 'png', 'webp', 'jpeg', 'pdf']).optional().default('svg'),
      delivery: z.enum(['inline', 'upload']).optional().default('inline'),
      theme: z.enum(['dark', 'light']).optional().default('dark'),
      width: z.number().int().min(320).max(2400).optional(),
      height: z.number().int().min(240).max(1800).optional(),
      deviceScaleFactor: z.number().min(1).max(3).optional(),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(
          principal,
          params.delivery === 'upload' ? 'news:media' : 'news:read'
        );

        const frames = await exportGeoStoryScenes(params.geoStory, {
          format: params.format,
          theme: params.theme,
          width: params.width,
          height: params.height,
          scale: params.deviceScaleFactor,
        });

        if (params.delivery === 'upload') {
          const ext = extensionForFormat(params.format);
          const slug =
            params.geoStory.title
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, '-')
              .replace(/^-+|-+$/g, '') || 'geo-story';
          const batchId = `geo_${Date.now()}`;
          const uploaded = [];
          for (const frame of frames) {
            const key = `renders/${principal.organizationId}/${slug}-${batchId}-scene-${frame.index + 1}.${ext}`;
            const mime = frame.mimeType.split(';')[0].trim();
            const stored = await s3Storage.upload(key, frame.buffer, mime);
            uploaded.push({
              sceneId: frame.sceneId,
              title: frame.title,
              index: frame.index,
              key: stored.key,
              url: stored.url,
              mimeType: mime,
              width: frame.width,
              height: frame.height,
              bytes: frame.buffer.length,
            });
          }
          return mcpJsonResponse({
            success: true,
            title: params.geoStory.title,
            format: params.format,
            count: uploaded.length,
            scenes: uploaded,
          });
        }

        if (params.format === 'svg') {
          return mcpJsonResponse({
            title: params.geoStory.title,
            format: 'svg',
            count: frames.length,
            scenes: frames.map((f) => ({
              sceneId: f.sceneId,
              title: f.title,
              index: f.index,
              width: f.width,
              height: f.height,
              svg: f.buffer.toString('utf8'),
            })),
          });
        }

        return mcpJsonResponse({
          title: params.geoStory.title,
          format: params.format,
          count: frames.length,
          scenes: frames.map((f) => ({
            sceneId: f.sceneId,
            title: f.title,
            index: f.index,
            mimeType: f.mimeType,
            width: f.width,
            height: f.height,
            bytes: f.buffer.length,
            bufferBase64: f.buffer.toString('base64'),
          })),
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to render geo story scenes: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'list_available_blocks',
    '[READ-ONLY] List all built-in system block definitions alongside user-specific custom blocks accessible to the caller (including JSON schemas and sample data for custom blocks).',
    {
      category: CustomBlockCategorySchema.optional().describe('Optional block category filter'),
      includeSchemas: z
        .boolean()
        .optional()
        .default(false)
        .describe('Include full JSON Schema per block (set true before composing templates)'),
    },
    async ({ category, includeSchemas }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');

        const ctx = accessCtx(principal);
        const builtInDefs = listBlockDefinitions().filter(
          (d) => !category || d.category === category
        );
        const customDefs = await customBlockService.list(category, ctx);

        return mcpJsonResponse({
          total: builtInDefs.length + customDefs.length,
          builtInCount: builtInDefs.length,
          customCount: customDefs.length,
          builtIn: builtInDefs.map((def) => ({
            blockType: def.type,
            category: def.category,
            description: def.description,
            schemaVersion: def.schemaVersion,
            recommendedFor: def.recommendedFor,
            builtIn: true,
            ...(includeSchemas ? { jsonSchema: zodToJsonSchema(def.schema) } : {}),
          })),
          custom: customDefs.map((def) => ({
            ...def,
            jsonSchema: customBlockFieldsToJsonSchema(def.fields),
            sampleData: buildCustomBlockSampleData(def),
          })),
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to list available blocks: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'get_custom_block',
    '[READ-ONLY] Get a user-owned or accessible custom block definition by ID or blockType slug, including its JSON Schema and sample data.',
    {
      idOrType: z.string().min(1).describe('Custom block ID or blockType slug'),
    },
    async ({ idOrType }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');

        const def = await customBlockService.get(idOrType, accessCtx(principal));
        if (!def) {
          return mcpErrorResponse(`Custom block "${idOrType}" not found.`);
        }

        return mcpJsonResponse({
          customBlock: def,
          jsonSchema: customBlockFieldsToJsonSchema(def.fields),
          sampleData: buildCustomBlockSampleData(def),
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to get custom block: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'create_custom_block',
    '[WRITE] Register a reusable user-specific custom block definition (html_template, sandbox with interactive HTML/CSS/JS, or composite built-in sub-blocks). Defaults to visibility: "private" scoped strictly to the caller.',
    {
      customBlock: CustomBlockDefinitionInputSchema.describe(
        'Full custom block definition payload'
      ),
    },
    async ({ customBlock }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:write');

        const created = await customBlockService.create(customBlock, accessCtx(principal));
        return mcpJsonResponse({
          success: true,
          customBlock: created,
          jsonSchema: customBlockFieldsToJsonSchema(created.fields),
          sampleData: buildCustomBlockSampleData(created),
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to create custom block: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'update_custom_block',
    '[WRITE] Update an existing custom block definition owned by the caller.',
    {
      idOrType: z.string().min(1).describe('Custom block ID or blockType slug'),
      update: CustomBlockDefinitionUpdateSchema.describe('Partial custom block updates'),
    },
    async ({ idOrType, update }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:write');

        const updated = await customBlockService.update(idOrType, update, accessCtx(principal));
        if (!updated) {
          return mcpErrorResponse(`Custom block "${idOrType}" not found.`);
        }

        return mcpJsonResponse({
          success: true,
          customBlock: updated,
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to update custom block: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'delete_custom_block',
    '[WRITE] Delete a custom block definition owned by the caller.',
    {
      idOrType: z.string().min(1).describe('Custom block ID or blockType slug'),
    },
    async ({ idOrType }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:write');

        const deleted = await customBlockService.delete(idOrType, accessCtx(principal));
        if (!deleted) {
          return mcpErrorResponse(`Custom block "${idOrType}" not found.`);
        }

        return mcpJsonResponse({
          success: true,
          deletedIdOrType: idOrType,
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to delete custom block: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'render_custom_block',
    'Render a custom block with structured data into HTML, Email HTML, PNG, WebP, JPEG, SVG, PDF, or upload to storage.',
    {
      idOrType: z.string().min(1).describe('Custom block ID or blockType slug'),
      data: z
        .record(z.string(), z.unknown())
        .default({})
        .describe('Input fields matching the custom block schema'),
      format: TemplateExportFormatSchema.default('png').describe('Target export format'),
      delivery: z
        .enum(['inline', 'upload'])
        .default('inline')
        .describe('Return inline content/image or upload to storage'),
      theme: z.enum(['light', 'dark']).optional(),
      width: z.number().int().min(240).max(4096).optional(),
      height: z.number().int().min(200).max(8192).nullable().optional(),
      deviceScaleFactor: z.number().min(1).max(3).optional(),
      flattenClientBlocks: z.boolean().optional(),
      interactive: z.boolean().optional(),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(
          principal,
          params.delivery === 'upload' ? 'news:media' : 'news:read'
        );

        const def = await customBlockService.get(params.idOrType, accessCtx(principal));
        if (!def) {
          return mcpErrorResponse(`Custom block "${params.idOrType}" not found.`);
        }

        const mergedData = {
          ...buildCustomBlockSampleData(def),
          ...params.data,
        };

        const exported = await exportCustomBlock(
          def,
          mergedData,
          {
            ...(params.width ? { width: params.width } : {}),
            ...(params.height !== undefined ? { height: params.height } : {}),
            ...(params.theme ? { theme: params.theme } : {}),
            ...(params.deviceScaleFactor ? { deviceScaleFactor: params.deviceScaleFactor } : {}),
          },
          {
            format: params.format,
            theme: params.theme,
            width: params.width,
            height: params.height,
            deviceScaleFactor: params.deviceScaleFactor,
            flattenClientBlocks: params.flattenClientBlocks,
            interactive: params.interactive,
          }
        );

        return await deliverMcpExportedAsset(exported, {
          delivery: params.delivery,
          organizationId: principal.organizationId,
          idField: 'customBlockId',
          assetId: def.id,
          slug: def.blockType,
          name: def.name,
          description: def.description,
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to render custom block: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'render_blocks_to_asset',
    'Compose ad-hoc blocks (mixing any built-in blocks and your own custom blocks) on a custom canvas and export directly to PNG, WebP, JPEG, SVG, HTML, Email HTML, or PDF without saving a template.',
    {
      blocks: z.array(BlockTemplateSlotSchema).min(1).describe('Ordered block slots to compose'),
      data: z
        .record(z.string(), z.unknown())
        .default({})
        .describe('Optional binding data referenced by {{variable}} expressions in slots'),
      canvas: BlockTemplateCanvasSchema.partial().optional(),
      format: TemplateExportFormatSchema.default('png').describe('Target export format'),
      delivery: z.enum(['inline', 'upload']).default('inline'),
      flattenClientBlocks: z.boolean().optional(),
      interactive: z.boolean().optional(),
      splitSlides: z.boolean().optional(),
      filename: z.string().min(1).max(180).optional(),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(
          principal,
          params.delivery === 'upload' ? 'news:media' : 'news:read'
        );

        const ctx = accessCtx(principal);
        const customBlocks = await customBlockService.list(undefined, ctx);

        const exported = await exportTemplateSlots(
          params.blocks,
          params.data,
          params.canvas ?? {},
          {
            format: params.format,
            flattenClientBlocks: params.flattenClientBlocks,
            interactive: params.interactive,
            splitSlides: params.splitSlides,
            customBlocks,
          }
        );

        return await deliverMcpExportedAsset(exported, {
          delivery: params.delivery,
          organizationId: principal.organizationId,
          idField: 'renderId',
          assetId: params.filename || 'ad-hoc-blocks',
          slug: params.filename || 'ad-hoc-blocks',
          name: params.filename || 'Ad-hoc Block Composition',
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to render blocks: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'verify_rendered_output',
    'Run headless Chromium preflight verification on a template or ad-hoc blocks to detect horizontal overflow, clipped elements, broken images, overlapping geo labels, low contrast, and sandbox console/runtime errors before publishing.',
    {
      templateId: z.string().min(1).max(140).optional(),
      version: z.number().int().min(1).optional(),
      blocks: z.array(BlockTemplateSlotSchema).min(1).optional(),
      data: z.record(z.string(), z.unknown()).default({}),
      canvas: BlockTemplateCanvasSchema.partial().optional(),
      brandId: z.string().min(1).max(120).optional(),
      locale: z.string().min(2).max(32).optional(),
      rtl: z.boolean().optional(),
      interactive: z.boolean().optional(),
      includePreviewThumbnail: z.boolean().default(false),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');
        const ctx = accessCtx(principal);
        const customBlocks = await customBlockService.list(undefined, ctx);

        let targetTemplate: {
          name: string;
          canvas: z.infer<typeof BlockTemplateCanvasSchema>;
          variables: z.infer<typeof BlockTemplateInputSchema>['variables'];
          blocks: z.infer<typeof BlockTemplateSlotSchema>[];
        } | null = null;

        if (params.templateId) {
          const tpl = await service.get(params.templateId, ctx, params.version);
          if (!tpl) {
            return mcpErrorResponse(`BlockTemplate "${params.templateId}" was not found.`);
          }
          targetTemplate = tpl;
        } else if (params.blocks?.length) {
          targetTemplate = {
            name: 'Ad-hoc Verify Blueprint',
            canvas: BlockTemplateCanvasSchema.parse(params.canvas ?? {}),
            variables: [],
            blocks: params.blocks,
          };
        } else {
          return mcpErrorResponse('Provide either templateId or blocks.');
        }

        const kit = params.brandId ? await brandKitService.get(params.brandId, ctx) : null;
        if (params.brandId && !kit) {
          return mcpErrorResponse(`BrandKit "${params.brandId}" was not found.`);
        }
        const mergedBrand = mergeBrandWithKit(targetTemplate.canvas.brand, kit);

        const report = await inspectTemplateRender(targetTemplate, params.data, {
          brand: mergedBrand,
          locale: params.locale ?? kit?.locale?.locale,
          rtl: params.rtl ?? kit?.locale?.rtl,
          interactive: params.interactive,
          includePreviewThumbnail: params.includePreviewThumbnail,
          customBlocks,
        });
        return mcpJsonResponse(report);
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Preflight verification failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'join_tabular_to_geojson',
    'Join CSV text or JSON rows (e.g. country/region names, ISO codes, or lat/lng coordinates + metric values) against bundled Natural Earth boundaries to generate a choropleth-ready GeoJSON FeatureCollection, color scale, bbox, and camera framing.',
    {
      rows: z.array(z.record(z.string(), z.unknown())).optional(),
      csv: z.string().optional(),
      regionKey: z.string().optional(),
      valueKey: z.string().optional(),
      latKey: z.string().optional(),
      lngKey: z.string().optional(),
      propertyName: z.string().optional(),
      pointBufferKm: z.number().min(1).max(2000).optional(),
      colorPalette: z.array(z.string()).min(2).max(12).optional(),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');
        if (!params.rows?.length && !params.csv?.trim()) {
          return mcpErrorResponse('Provide either non-empty rows array or csv text.');
        }
        const joined = joinTabularToGeoJson(params);
        return mcpJsonResponse(joined);
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Geo join failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'generate_typed_sdk',
    'Generate copy-pasteable typed client SDK code (TypeScript, Python TypedDicts, or Zod schemas) tailored to the caller’s templates and custom blocks.',
    {
      language: z.enum(['typescript', 'python', 'zod']).default('typescript'),
      templateIds: z.array(z.string()).optional(),
      customBlockTypes: z.array(z.string()).optional(),
      baseUrl: z.string().url().optional(),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');
        const ctx = accessCtx(principal);
        const [allTemplates, allCustomBlocks] = await Promise.all([
          service.list(undefined, ctx),
          customBlockService.list(undefined, ctx),
        ]);
        const templates = params.templateIds?.length
          ? allTemplates.filter(
              (t) => params.templateIds!.includes(t.id) || params.templateIds!.includes(t.slug)
            )
          : allTemplates;
        const customBlocks = params.customBlockTypes?.length
          ? allCustomBlocks.filter(
              (cb) =>
                params.customBlockTypes!.includes(cb.blockType) ||
                params.customBlockTypes!.includes(cb.id)
            )
          : allCustomBlocks;

        const code = generateTypedClientSdk({
          templates,
          customBlocks,
          language: params.language,
          baseUrl: params.baseUrl,
        });
        return mcpJsonResponse({
          language: params.language,
          templateCount: templates.length,
          customBlockCount: customBlocks.length,
          code,
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to generate SDK: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'convert_html_to_custom_block',
    'Convert an arbitrary HTML/CSS/JS snippet containing {{tokens}} into a typed CustomBlockDefinitionInput, and optionally save it into the caller’s custom block catalog.',
    {
      html: z.string().min(1).max(120000),
      css: z.string().max(60000).optional(),
      script: z.string().max(80000).optional(),
      name: z.string().min(1).max(200).optional(),
      blockType: z.string().min(2).max(64).optional(),
      description: z.string().max(1000).optional(),
      category: CustomBlockCategorySchema.optional(),
      visibility: ResourceVisibilitySchema.default('private'),
      save: z.boolean().default(false),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, params.save ? 'news:write' : 'news:read');
        const definition = parseHtmlSnippetToCustomBlock(params);
        if (params.save) {
          const saved = await customBlockService.create(definition, accessCtx(principal));
          return mcpJsonResponse({ saved: true, customBlock: saved });
        }
        return mcpJsonResponse({ saved: false, definition });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to convert HTML snippet: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'auto_paginate_template',
    'Automatically calculate clean slide/page breaks (pageBreakAfter) between blocks in a multi-block template based on estimated element height vs canvas budget.',
    {
      templateId: z.string().min(1).max(140),
      targetPreset: TemplateCanvasPresetSchema.optional(),
      apply: z.boolean().default(false),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, params.apply ? 'news:write' : 'news:read');
        const ctx = accessCtx(principal);
        const tpl = await service.get(params.templateId, ctx);
        if (!tpl) {
          return mcpErrorResponse(`BlockTemplate "${params.templateId}" was not found.`);
        }
        const paginated = autoPaginateTemplateSlots(tpl, params.targetPreset);
        if (params.apply && !tpl.builtIn) {
          const updated = await service.update(
            tpl.id,
            { canvas: paginated.canvas, blocks: paginated.blocks },
            ctx
          );
          if (updated) return mcpJsonResponse(updated);
        }
        return mcpJsonResponse(paginated);
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to auto-paginate template: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'audit_template_blueprint',
    'Audit a saved template or unsaved blueprint for WCAG text/background contrast ratio, missing variable sample defaults, validation issues, and pagination recommendations.',
    {
      templateId: z.string().min(1).max(140).optional(),
      template: BlockTemplateInputSchema.optional(),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');
        const ctx = accessCtx(principal);
        const customBlocks = await customBlockService.list(undefined, ctx);

        if (params.templateId) {
          const tpl = await service.get(params.templateId, ctx);
          if (!tpl) return mcpErrorResponse(`BlockTemplate "${params.templateId}" was not found.`);
          return mcpJsonResponse(auditTemplateBlueprint(tpl, { customBlocks }));
        }
        if (params.template) {
          return mcpJsonResponse(auditTemplateBlueprint(params.template, { customBlocks }));
        }
        return mcpErrorResponse('Provide either templateId or template.');
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Audit failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'list_brand_kits',
    'List reusable Brand Kits (fonts, accent/surface palettes, logos, watermarks, locale/RTL defaults) visible to the authenticated user.',
    {},
    async () => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');
        const kits = await brandKitService.list(accessCtx(principal));
        return mcpJsonResponse({ count: kits.length, brandKits: kits });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to list brand kits: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'create_brand_kit',
    'Create a reusable user-scoped Brand Kit containing design tokens, logo/watermark SVG, custom webfont URLs, and default locale/RTL preferences.',
    {
      input: StudioBrandKitInputSchema,
    },
    async ({ input }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:write');
        const created = await brandKitService.create(input, accessCtx(principal));
        return mcpJsonResponse(created);
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to create brand kit: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'mint_signed_render_url',
    'Mint a cryptographic HMAC-SHA256 signed dynamic URL (/api/r/:token, /api/embed/:token, and responsive iframe HTML) for public or CMS embedding without exposing API keys.',
    {
      request: MintSignedRenderUrlRequestSchema,
      baseUrl: z.string().url().optional(),
    },
    async ({ request: req, baseUrl }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');
        const ctx = accessCtx(principal);

        let title = req.targetId;
        if (req.kind === 'custom_block') {
          const def = await customBlockService.get(req.targetId, ctx, req.version);
          if (!def) return mcpErrorResponse(`CustomBlock "${req.targetId}" was not found.`);
          title = def.name;
        } else {
          const tpl = await service.get(req.targetId, ctx, req.version);
          if (!tpl) return mcpErrorResponse(`BlockTemplate "${req.targetId}" was not found.`);
          title = tpl.name;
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

        const origin = (baseUrl || process.env.API_PUBLIC_URL || 'http://localhost:4000').replace(
          /\/$/,
          ''
        );
        const publicUrl = `${origin}/api/r/${token}`;
        const embedUrl = `${origin}/api/embed/${token}`;
        const oEmbedUrl = `${origin}/api/oembed?url=${encodeURIComponent(publicUrl)}`;
        return mcpJsonResponse({
          token,
          expiresInSeconds: req.ttlSeconds,
          publicUrl,
          embedUrl,
          oEmbedUrl,
          iframeHtml: buildSignedIframeEmbedHtml({
            embedUrl,
            title,
            width: req.width,
            height: req.height ?? 620,
          }),
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to mint signed URL: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'submit_batch_render_job',
    'Submit a multi-item batch render job (PNG, PDF, MP4, PPTX, DOCX, etc.) with idempotency key support and optional inline execution.',
    {
      request: StudioBatchRenderRequestSchema,
      inline: z.boolean().default(false),
    },
    async ({ request: req, inline }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(
          principal,
          req.items.some((i) => i.delivery === 'upload') ? 'news:media' : 'news:read'
        );
        const job = await renderJobService.submitBatch(req, accessCtx(principal), {
          runInline: inline,
        });
        return mcpJsonResponse(job);
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to submit batch render job: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'get_batch_render_job',
    'Check the status and outputs of a queued or completed batch render job.',
    {
      jobId: z.string().min(1).max(140),
    },
    async ({ jobId }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');
        const job = await renderJobService.get(jobId, accessCtx(principal));
        if (!job) return mcpErrorResponse(`StudioRenderJob "${jobId}" was not found.`);
        return mcpJsonResponse(job);
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to load batch render job: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );

  server.tool(
    'import_starter_pack',
    'List built-in Starter Packs (when packId is omitted) or import a Starter Pack bundle (Brand Kits, Custom Blocks, and Templates) directly into the authenticated user’s workspace.',
    {
      packId: z.string().optional().describe('ID of a built-in pack such as "saas_release_pack"'),
      packJson: z.record(z.string(), z.unknown()).optional(),
    },
    async ({ packId, packJson }) => {
      try {
        const principal = getPrincipal();
        const packs = packService.listBuiltinPacks();
        if (!packId && !packJson) {
          AuthService.requireScope(principal, 'news:read');
          return mcpJsonResponse({
            availablePacks: packs.map((p) => ({
              id: p.id,
              name: p.name,
              category: p.category,
              description: p.description,
              brandKits: p.brandKits.length,
              customBlocks: p.customBlocks.length,
              templates: p.templates.length,
            })),
          });
        }

        AuthService.requireScope(principal, 'news:write');
        const target = packJson ?? packs.find((p) => p.id === packId);
        if (!target) {
          return mcpErrorResponse(`Starter pack "${packId}" was not found.`);
        }
        const summary = await packService.importPack(target, accessCtx(principal));
        return mcpJsonResponse({ imported: true, ...summary });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to import starter pack: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );
}
