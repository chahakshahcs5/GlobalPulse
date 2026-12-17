import { z } from 'zod';

/**
 * Visibility scoping for user-created custom blocks, variants, and templates.
 *
 * - `private`: Strictly owned by and visible only to the creator (`createdBy`).
 * - `organization`: Shared with members of the same `organizationId` (mutable only by creator or admin).
 * - `public`: Readable across workspaces (mutable only by creator or admin).
 */
export const ResourceVisibilitySchema = z.enum(['private', 'organization', 'public']);
export type ResourceVisibility = z.infer<typeof ResourceVisibilitySchema>;

export const CustomBlockCategorySchema = z.enum([
  'text',
  'media',
  'data',
  'map',
  'interactive',
  'context',
  'evidence',
  'specialized',
  'immersive',
]);
export type CustomBlockCategory = z.infer<typeof CustomBlockCategorySchema>;

export const CustomBlockFieldTypeSchema = z.enum([
  'string',
  'number',
  'boolean',
  'array',
  'object',
  'url',
  'color',
]);
export type CustomBlockFieldType = z.infer<typeof CustomBlockFieldTypeSchema>;

export const CustomBlockFieldSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-zA-Z_][a-zA-Z0-9_.]*$/, 'Field key must be alphanumeric/underscore/dot path'),
  label: z.string().min(1).max(160),
  type: CustomBlockFieldTypeSchema.default('string'),
  required: z.boolean().default(false),
  defaultValue: z.unknown().optional(),
  example: z.unknown().optional(),
  description: z.string().max(1000).optional(),
});
export type CustomBlockField = z.infer<typeof CustomBlockFieldSchema>;

export const CustomBlockRenderModeSchema = z.enum(['html_template', 'sandbox', 'composite']);
export type CustomBlockRenderMode = z.infer<typeof CustomBlockRenderModeSchema>;

export const CustomBlockRenderSpecSchema = z
  .object({
    mode: CustomBlockRenderModeSchema.default('html_template'),
    /** Safe token-bound HTML (`{{field}}` / `{{#each list}}...{{/each}}`), auto-escaped against XSS. */
    htmlTemplate: z.string().max(200000).optional(),
    /** Scoped CSS automatically namespaced to this custom block instance. */
    css: z.string().max(100000).optional(),
    /** Interactive iframe body HTML when `mode === 'sandbox'`. */
    html: z.string().max(200000).optional(),
    /** Optional `<script>` or raw JS executed inside the opaque-origin sandbox iframe (`window.__blockData`). */
    script: z.string().max(200000).optional(),
    allowScripts: z.boolean().default(true).optional(),
    height: z.number().int().min(60).max(2400).optional(),
    /** Child built-in block slots when `mode === 'composite'`. */
    blocks: z.array(z.record(z.string(), z.unknown())).max(30).optional(),
  })
  .superRefine((spec, ctx) => {
    if (spec.mode === 'html_template' && !spec.htmlTemplate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['htmlTemplate'],
        message: 'htmlTemplate is required when renderSpec.mode is "html_template".',
      });
    }
    if (spec.mode === 'sandbox' && !spec.html && !spec.htmlTemplate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['html'],
        message: 'html or htmlTemplate is required when renderSpec.mode is "sandbox".',
      });
    }
    if (spec.mode === 'composite' && (!Array.isArray(spec.blocks) || spec.blocks.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['blocks'],
        message: 'blocks must contain at least one child slot when renderSpec.mode is "composite".',
      });
    }
  });
export type CustomBlockRenderSpec = z.infer<typeof CustomBlockRenderSpecSchema>;

export const CustomBlockDefinitionInputSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  blockType: z
    .string()
    .min(2)
    .max(80)
    .regex(
      /^[a-z][a-z0-9_-]*$/,
      'blockType must start with a lowercase letter and use only a-z, 0-9, _ or -'
    ),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).default(''),
  category: CustomBlockCategorySchema.default('specialized'),
  visibility: ResourceVisibilitySchema.default('private'),
  fields: z.array(CustomBlockFieldSchema).max(100).default([]),
  defaultData: z.record(z.string(), z.unknown()).default({}),
  renderSpec: CustomBlockRenderSpecSchema,
  recommendedFor: z.array(z.string().min(1).max(80)).max(12).optional(),
});
export type CustomBlockDefinitionInput = z.infer<typeof CustomBlockDefinitionInputSchema>;
export type CustomBlockDefinitionCreateInput = z.input<typeof CustomBlockDefinitionInputSchema>;

export const CustomBlockDefinitionUpdateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  category: CustomBlockCategorySchema.optional(),
  visibility: ResourceVisibilitySchema.optional(),
  fields: z.array(CustomBlockFieldSchema).max(100).optional(),
  defaultData: z.record(z.string(), z.unknown()).optional(),
  renderSpec: CustomBlockRenderSpecSchema.optional(),
  recommendedFor: z.array(z.string().min(1).max(80)).max(12).optional(),
});
export type CustomBlockDefinitionUpdate = z.infer<typeof CustomBlockDefinitionUpdateSchema>;

export interface CustomBlockDefinition {
  id: string;
  blockType: string;
  name: string;
  description: string;
  category: CustomBlockCategory;
  visibility: ResourceVisibility;
  organizationId?: string;
  createdBy: string;
  version: number;
  fields: CustomBlockField[];
  defaultData: Record<string, unknown>;
  renderSpec: CustomBlockRenderSpec;
  recommendedFor?: string[];
  builtIn?: false;
  createdAt: string;
  updatedAt: string;
}

export function resolveResourceVisibility(
  explicitVisibility: ResourceVisibility | undefined,
  legacyShared: boolean | undefined,
  defaultVisibility: ResourceVisibility = 'private'
): ResourceVisibility {
  if (explicitVisibility) return explicitVisibility;
  if (legacyShared === false) return 'organization';
  if (legacyShared === true) return 'public';
  return defaultVisibility;
}

/**
 * Generates a standard JSON Schema describing a custom block's `data` payload
 * so external apps, MCP agents, and Block Studio forms can inspect it dynamically.
 */
export function customBlockFieldsToJsonSchema(fields: CustomBlockField[]): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const field of fields) {
    const typeMap: Record<CustomBlockFieldType, string> = {
      string: 'string',
      number: 'number',
      boolean: 'boolean',
      array: 'array',
      object: 'object',
      url: 'string',
      color: 'string',
    };
    const prop: Record<string, unknown> = {
      type: typeMap[field.type] ?? 'string',
      title: field.label,
    };
    if (field.description) prop.description = field.description;
    if (field.type === 'url') prop.format = 'uri';
    if (field.defaultValue !== undefined) prop.default = field.defaultValue;
    if (field.example !== undefined) prop.examples = [field.example];
    properties[field.key] = prop;
    if (field.required) required.push(field.key);
  }

  return {
    type: 'object',
    properties,
    required,
    additionalProperties: true,
  };
}

function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  if (Object.prototype.hasOwnProperty.call(obj, path)) return obj[path];
  let cur: unknown = obj;
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function validateCustomBlockData(
  definition: Pick<CustomBlockDefinition, 'blockType' | 'fields' | 'defaultData'>,
  rawData: Record<string, unknown> = {},
  options?: { allowMissingRequired?: boolean }
): {
  ok: boolean;
  resolvedData: Record<string, unknown>;
  issues: Array<{ path: string; message: string }>;
} {
  const resolved: Record<string, unknown> = {
    ...(definition.defaultData ?? {}),
    ...rawData,
  };
  const issues: Array<{ path: string; message: string }> = [];

  for (const field of definition.fields ?? []) {
    let val = getNestedValue(resolved, field.key);
    if (val === undefined && field.defaultValue !== undefined) {
      val = structuredClone(field.defaultValue);
      if (!field.key.includes('.')) resolved[field.key] = val;
    }

    if (val === undefined || val === null || val === '') {
      if (field.required && !options?.allowMissingRequired) {
        issues.push({
          path: `data.${field.key}`,
          message: `Required custom block field "${field.key}" (${field.label}) is missing.`,
        });
      }
      continue;
    }

    if (field.type === 'number' && (typeof val !== 'number' || !Number.isFinite(val))) {
      issues.push({
        path: `data.${field.key}`,
        message: `Field "${field.key}" must be a finite number.`,
      });
    } else if (field.type === 'boolean' && typeof val !== 'boolean') {
      issues.push({
        path: `data.${field.key}`,
        message: `Field "${field.key}" must be a boolean.`,
      });
    } else if (field.type === 'array' && !Array.isArray(val)) {
      issues.push({ path: `data.${field.key}`, message: `Field "${field.key}" must be an array.` });
    } else if (
      field.type === 'object' &&
      (typeof val !== 'object' || val === null || Array.isArray(val))
    ) {
      issues.push({
        path: `data.${field.key}`,
        message: `Field "${field.key}" must be an object.`,
      });
    } else if (field.type === 'url') {
      if (typeof val !== 'string') {
        issues.push({
          path: `data.${field.key}`,
          message: `Field "${field.key}" must be a URL string.`,
        });
      } else {
        try {
          const parsed = new URL(val);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            issues.push({
              path: `data.${field.key}`,
              message: `Field "${field.key}" must use http or https.`,
            });
          }
        } catch {
          issues.push({
            path: `data.${field.key}`,
            message: `Field "${field.key}" is not a valid URL.`,
          });
        }
      }
    } else if (
      field.type === 'color' &&
      (typeof val !== 'string' || !/^#[0-9a-fA-F]{3,8}$|^(rgb|hsl)a?\(/.test(val.trim()))
    ) {
      issues.push({
        path: `data.${field.key}`,
        message: `Field "${field.key}" must be a valid CSS color.`,
      });
    } else if (field.type === 'string' && typeof val !== 'string') {
      issues.push({ path: `data.${field.key}`, message: `Field "${field.key}" must be a string.` });
    }
  }

  return { ok: issues.length === 0, resolvedData: resolved, issues };
}
