import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { DatabaseService } from '@ai-news/database';
import { AuthService, type AuthenticatedPrincipal } from '@ai-news/auth';
import { BlockTemplateService } from '@ai-news/stories';
import { buildSampleDataForTemplate } from '@ai-news/block-studio';
import { exportTemplate, uploadExportedAsset } from '@ai-news/block-renderer';
import {
  BlockTemplateCategorySchema,
  BlockTemplateInputSchema,
  TemplateExportFormatSchema,
} from '@ai-news/schemas';
import { mcpErrorResponse, mcpJsonResponse } from './tool-helpers';

export function registerBlockTemplateTools(
  server: McpServer,
  db: DatabaseService,
  getPrincipal: () => AuthenticatedPrincipal
) {
  const service = new BlockTemplateService(db);

  server.tool(
    'list_block_templates',
    '[READ-ONLY] List reusable multi-block visual templates (explainer graphics, social OG cards, multi-slide carousels, A4 PDF reports, newsletters, technical specs) with variable requirements.',
    {
      category: BlockTemplateCategorySchema.optional().describe(
        'Optional template category filter'
      ),
    },
    async ({ category }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:read');

        const templates = await service.list(category, {
          organizationId: principal.organizationId,
        });

        return mcpJsonResponse({
          total: templates.length,
          templates: templates.map((t) => ({
            id: t.id,
            slug: t.slug,
            name: t.name,
            category: t.category,
            description: t.description,
            builtIn: Boolean(t.builtIn),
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

        const template = await service.get(templateId, {
          organizationId: principal.organizationId,
        });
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
    '[WRITE] Create and validate a reusable multi-block template with typed variables and export canvas.',
    {
      template: BlockTemplateInputSchema.describe('Full BlockTemplateInput specification'),
    },
    async ({ template }) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(principal, 'news:write');

        const created = await service.create(template, {
          organizationId: principal.organizationId,
          authorId: principal.id,
        });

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
    'Hydrate a BlockTemplate with structured data, validate every block against @ai-news/schemas, and export as HTML, Email HTML, PNG, WebP, JPEG, SVG, PDF, or JSON (optionally uploading to object storage).',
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
      splitSlides: z.boolean().optional(),
    },
    async (params) => {
      try {
        const principal = getPrincipal();
        AuthService.requireScope(
          principal,
          params.delivery === 'upload' ? 'news:media' : 'news:read'
        );

        const template = await service.get(params.templateId, {
          organizationId: principal.organizationId,
        });
        if (!template) {
          return mcpErrorResponse(`Block template "${params.templateId}" not found.`);
        }

        const exported = await exportTemplate(template, params.data, {
          format: params.format,
          theme: params.theme,
          width: params.width,
          height: params.height,
          deviceScaleFactor: params.deviceScaleFactor,
          flattenClientBlocks: params.flattenClientBlocks,
          splitSlides: params.splitSlides,
        });

        if (params.delivery === 'upload') {
          const uploaded = await uploadExportedAsset(exported, {
            organizationId: principal.organizationId,
            filenamePrefix: template.slug,
            altText: template.name,
            caption: template.description,
          });
          return mcpJsonResponse({
            success: true,
            templateId: template.id,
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
                    templateId: template.id,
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
            templateId: template.id,
            format: exported.format,
            mimeType: exported.mimeType,
            width: exported.width,
            height: exported.height,
            slideCount: exported.slideCount,
            durationMs: exported.durationMs,
            content: exported.buffer.toString('utf8'),
          });
        }

        // PDF inline base64
        return mcpJsonResponse({
          templateId: template.id,
          format: exported.format,
          mimeType: exported.mimeType,
          width: exported.width,
          height: exported.height,
          slideCount: exported.slideCount,
          bytes: exported.buffer.length,
          durationMs: exported.durationMs,
          bufferBase64: exported.buffer.toString('base64'),
        });
      } catch (err: unknown) {
        return mcpErrorResponse(
          `Failed to render block template: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  );
}
