import { z } from 'zod';
import {
  BlockAccessibilitySchema,
  BlockPresentationSchema,
  DataProvenanceSchema,
  GeoStoryBlockSchema,
} from './blocks';
import { ResourceVisibilitySchema, type ResourceVisibility } from './custom-block';

/**
 * Reusable multi-block templates that external apps, AI agents, and editors
 * populate with structured data and export as HTML, Email HTML, PNG/JPEG/WebP,
 * SVG, or PDF.
 */

export const TemplateCanvasPresetSchema = z.enum([
  'auto',
  'og_image',
  'square_1080',
  'portrait_1080x1350',
  'story_1080x1920',
  'slide_16_9',
  'a4_portrait',
  'a4_landscape',
  'letter_portrait',
  'email_600',
  'custom',
]);
export type TemplateCanvasPreset = z.infer<typeof TemplateCanvasPresetSchema>;

export interface CanvasPresetDimensions {
  preset: TemplateCanvasPreset;
  label: string;
  width: number;
  height: number | null;
  pageSize?: 'A4' | 'Letter';
  landscape?: boolean;
}

export const TEMPLATE_CANVAS_PRESETS: Record<TemplateCanvasPreset, CanvasPresetDimensions> = {
  auto: { preset: 'auto', label: 'Auto height (1200px)', width: 1200, height: null },
  og_image: {
    preset: 'og_image',
    label: 'Open Graph / Social Card (1200×630)',
    width: 1200,
    height: 630,
  },
  square_1080: {
    preset: 'square_1080',
    label: 'Square Post (1080×1080)',
    width: 1080,
    height: 1080,
  },
  portrait_1080x1350: {
    preset: 'portrait_1080x1350',
    label: 'Carousel / Portrait Slide (1080×1350)',
    width: 1080,
    height: 1350,
  },
  story_1080x1920: {
    preset: 'story_1080x1920',
    label: 'Vertical Story / Reel Frame (1080×1920)',
    width: 1080,
    height: 1920,
  },
  slide_16_9: {
    preset: 'slide_16_9',
    label: 'Presentation Slide (1920×1080)',
    width: 1920,
    height: 1080,
  },
  a4_portrait: {
    preset: 'a4_portrait',
    label: 'A4 Portrait Document',
    width: 794,
    height: null,
    pageSize: 'A4',
    landscape: false,
  },
  a4_landscape: {
    preset: 'a4_landscape',
    label: 'A4 Landscape Document',
    width: 1123,
    height: null,
    pageSize: 'A4',
    landscape: true,
  },
  letter_portrait: {
    preset: 'letter_portrait',
    label: 'US Letter Portrait',
    width: 816,
    height: null,
    pageSize: 'Letter',
    landscape: false,
  },
  email_600: { preset: 'email_600', label: 'Email Newsletter (600px)', width: 600, height: null },
  custom: { preset: 'custom', label: 'Custom Dimensions', width: 1200, height: null },
};

export const BlockTemplateCategorySchema = z.enum([
  'explainer',
  'social',
  'carousel',
  'report',
  'newsletter',
  'documentation',
  'marketing',
  'microsite',
  'video_frame',
  'custom',
]);
export type BlockTemplateCategory = z.infer<typeof BlockTemplateCategorySchema>;

export const TemplateVariableTypeSchema = z.enum([
  'string',
  'number',
  'boolean',
  'array',
  'object',
  'url',
  'color',
]);
export type TemplateVariableType = z.infer<typeof TemplateVariableTypeSchema>;

export const TemplateVariableSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-zA-Z_][a-zA-Z0-9_.]*$/, 'Variable key must be alphanumeric/underscore/dot path'),
  label: z.string().min(1).max(160),
  type: TemplateVariableTypeSchema.default('string'),
  required: z.boolean().default(false),
  defaultValue: z.unknown().optional(),
  example: z.unknown().optional(),
  description: z.string().max(1000).optional(),
});
export type TemplateVariable = z.infer<typeof TemplateVariableSchema>;

export const TemplateBindingTransformSchema = z.enum([
  'none',
  'uppercase',
  'lowercase',
  'trim',
  'json',
  'number',
  'date',
  'currency',
  'markdown_bullets',
]);
export type TemplateBindingTransform = z.infer<typeof TemplateBindingTransformSchema>;

export const TemplateBindingSchema = z.object({
  /** Path inside the slot payload (e.g. `data.text`, `data.values`). */
  targetPath: z.string().min(1).max(200),
  /** Key or dot-path in the supplied input data object (e.g. `metrics.series`). */
  sourceKey: z.string().min(1).max(200),
  transform: TemplateBindingTransformSchema.default('none'),
  fallback: z.unknown().optional(),
});
export type TemplateBinding = z.infer<typeof TemplateBindingSchema>;

export const TemplateSlotConditionSchema = z.object({
  variable: z.string().min(1).max(200),
  truthy: z.boolean().optional(),
  equals: z.unknown().optional(),
  notEquals: z.unknown().optional(),
});
export type TemplateSlotCondition = z.infer<typeof TemplateSlotConditionSchema>;

export const TemplateSlotPayloadSchema = z
  .object({
    data: z.record(z.string(), z.unknown()).default({}),
    presentation: BlockPresentationSchema.optional(),
    accessibility: BlockAccessibilitySchema.optional(),
    provenance: DataProvenanceSchema.optional(),
    citationIds: z.array(z.string()).optional(),
    sourceIds: z.array(z.string()).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();
export type TemplateSlotPayload = z.infer<typeof TemplateSlotPayloadSchema>;

export const BlockTemplateSlotSchema = z.object({
  id: z.string().min(1).max(120),
  blockType: z.string().min(1).max(100),
  sortOrder: z.number().int().min(0).default(0),
  colSpan: z.number().int().min(1).max(12).optional(),
  pageBreakAfter: z.boolean().optional(),
  payload: TemplateSlotPayloadSchema,
  bindings: z.array(TemplateBindingSchema).optional(),
  condition: TemplateSlotConditionSchema.optional(),
});
export type BlockTemplateSlot = z.infer<typeof BlockTemplateSlotSchema>;

export const BlockTemplateBackgroundSchema = z.object({
  type: z.enum(['solid', 'gradient']).default('solid'),
  value: z.string().min(1).max(500),
});
export type BlockTemplateBackground = z.infer<typeof BlockTemplateBackgroundSchema>;

export const BlockTemplateBrandSchema = z.object({
  name: z.string().max(160).optional(),
  logoUrl: z.string().url().optional(),
  logoSvg: z.string().max(60000).optional(),
  accentColor: z.string().max(40).optional(),
  primaryColor: z.string().max(40).optional(),
  surfaceColor: z.string().max(40).optional(),
  textColor: z.string().max(40).optional(),
  fontFamily: z.string().max(200).optional(),
  fontUrls: z.array(z.string().url()).max(8).optional(),
  headerText: z.string().max(240).optional(),
  footerText: z.string().max(400).optional(),
  watermarkText: z.string().max(120).optional(),
});
export type BlockTemplateBrand = z.infer<typeof BlockTemplateBrandSchema>;

export const BlockTemplateCanvasSchema = z.object({
  preset: TemplateCanvasPresetSchema.default('auto'),
  width: z.number().int().min(240).max(4096).default(1200),
  height: z.number().int().min(200).max(8192).nullable().default(null),
  padding: z.number().int().min(0).max(240).default(40),
  gap: z.number().int().min(0).max(160).default(24),
  theme: z.enum(['light', 'dark']).default('dark'),
  layout: z.enum(['stack', 'grid']).default('stack'),
  columns: z.number().int().min(1).max(6).default(1),
  deviceScaleFactor: z.number().min(1).max(3).default(2),
  locale: z.string().min(2).max(32).optional(),
  rtl: z.boolean().optional(),
  bleedMm: z.number().min(0).max(25).optional(),
  cropMarks: z.boolean().optional(),
  background: BlockTemplateBackgroundSchema.optional(),
  brand: BlockTemplateBrandSchema.optional(),
});
export type BlockTemplateCanvas = z.infer<typeof BlockTemplateCanvasSchema>;

export const BlockTemplateInputSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  slug: z
    .string()
    .min(1)
    .max(140)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be kebab-case alphanumeric')
    .optional(),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).default(''),
  category: BlockTemplateCategorySchema.default('custom'),
  version: z.number().int().min(1).default(1),
  visibility: ResourceVisibilitySchema.optional(),
  shared: z.boolean().optional(),
  canvas: BlockTemplateCanvasSchema.default({
    preset: 'auto',
    width: 1200,
    height: null,
    padding: 40,
    gap: 24,
    theme: 'dark',
    layout: 'stack',
    columns: 1,
    deviceScaleFactor: 2,
  }),
  variables: z.array(TemplateVariableSchema).default([]),
  blocks: z.array(BlockTemplateSlotSchema).min(1),
});
export type BlockTemplateInput = z.infer<typeof BlockTemplateInputSchema>;
export type BlockTemplateCreateInput = z.input<typeof BlockTemplateInputSchema>;

export const BlockTemplateUpdateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  slug: z
    .string()
    .min(1)
    .max(140)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .optional(),
  description: z.string().max(2000).optional(),
  category: BlockTemplateCategorySchema.optional(),
  visibility: ResourceVisibilitySchema.optional(),
  shared: z.boolean().optional(),
  canvas: BlockTemplateCanvasSchema.partial().optional(),
  variables: z.array(TemplateVariableSchema).optional(),
  blocks: z.array(BlockTemplateSlotSchema).min(1).optional(),
});
export type BlockTemplateUpdate = z.infer<typeof BlockTemplateUpdateSchema>;

export interface BlockTemplate {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: BlockTemplateCategory;
  version: number;
  visibility?: ResourceVisibility;
  shared: boolean;
  builtIn?: boolean;
  organizationId?: string;
  createdBy?: string;
  canvas: BlockTemplateCanvas;
  variables: TemplateVariable[];
  blocks: BlockTemplateSlot[];
  createdAt: string;
  updatedAt: string;
}

export const TemplateExportFormatSchema = z.enum([
  'html',
  'email_html',
  'png',
  'webp',
  'jpeg',
  'pdf',
  'svg',
  'json',
  'mp4',
  'webm',
  'gif',
  'pptx',
  'docx',
]);
export type TemplateExportFormat = z.infer<typeof TemplateExportFormatSchema>;

export const TemplateDeliveryModeSchema = z.enum(['binary', 'base64', 'upload']);
export type TemplateDeliveryMode = z.infer<typeof TemplateDeliveryModeSchema>;

export const TemplateRenderRequestSchema = z.object({
  data: z.record(z.string(), z.unknown()).default({}),
  format: TemplateExportFormatSchema.default('png'),
  delivery: TemplateDeliveryModeSchema.default('binary'),
  version: z.number().int().min(1).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  width: z.number().int().min(240).max(4096).optional(),
  height: z.number().int().min(200).max(8192).nullable().optional(),
  deviceScaleFactor: z.number().min(1).max(3).optional(),
  flattenClientBlocks: z.boolean().optional(),
  interactive: z.boolean().optional(),
  splitSlides: z.boolean().optional(),
  brandId: z.string().min(1).max(120).optional(),
  locale: z.string().min(2).max(32).optional(),
  rtl: z.boolean().optional(),
  bleedMm: z.number().min(0).max(25).optional(),
  cropMarks: z.boolean().optional(),
  skipCache: z.boolean().optional(),
  fps: z.number().int().min(6).max(60).optional(),
  durationMs: z.number().int().min(500).max(120000).optional(),
  filename: z.string().min(1).max(180).optional(),
  brand: BlockTemplateBrandSchema.partial().optional(),
});
export type TemplateRenderRequest = z.infer<typeof TemplateRenderRequestSchema>;

export const BlocksRenderRequestSchema = z.object({
  blocks: z.array(BlockTemplateSlotSchema).min(1),
  data: z.record(z.string(), z.unknown()).default({}),
  canvas: BlockTemplateCanvasSchema.partial().optional(),
  format: TemplateExportFormatSchema.default('png'),
  delivery: TemplateDeliveryModeSchema.default('binary'),
  flattenClientBlocks: z.boolean().optional(),
  interactive: z.boolean().optional(),
  splitSlides: z.boolean().optional(),
  brandId: z.string().min(1).max(120).optional(),
  locale: z.string().min(2).max(32).optional(),
  rtl: z.boolean().optional(),
  bleedMm: z.number().min(0).max(25).optional(),
  cropMarks: z.boolean().optional(),
  skipCache: z.boolean().optional(),
  fps: z.number().int().min(6).max(60).optional(),
  durationMs: z.number().int().min(500).max(120000).optional(),
  filename: z.string().min(1).max(180).optional(),
  brand: BlockTemplateBrandSchema.partial().optional(),
});
export type BlocksRenderRequest = z.infer<typeof BlocksRenderRequestSchema>;

export const GeoAnalyzeRequestSchema = z.object({
  geojson: z.record(z.string(), z.unknown()),
  bufferPoint: z.tuple([z.number(), z.number()]).optional(),
  bufferKm: z.number().min(0.1).max(10000).optional(),
  includeConvexHull: z.boolean().optional(),
});
export type GeoAnalyzeRequest = z.infer<typeof GeoAnalyzeRequestSchema>;

export const GeoRenderScenesRequestSchema = z.object({
  geoStory: GeoStoryBlockSchema.shape.data,
  format: z.enum(['svg', 'png', 'webp', 'jpeg', 'pdf']).default('svg'),
  delivery: z.enum(['base64', 'upload']).default('base64'),
  theme: z.enum(['dark', 'light']).optional(),
  width: z.number().int().min(320).max(2400).optional(),
  height: z.number().int().min(240).max(1800).optional(),
  deviceScaleFactor: z.number().min(1).max(3).optional(),
  quality: z.number().int().min(10).max(100).optional(),
  filename: z.string().min(1).max(180).optional(),
});
export type GeoRenderScenesRequest = z.infer<typeof GeoRenderScenesRequestSchema>;
