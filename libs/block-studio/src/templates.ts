import {
  BlockTemplateCanvasSchema,
  BlockTemplateInputSchema,
  TEMPLATE_CANVAS_PRESETS,
  getBlockDefinition,
  isRtlLocale,
  type BlockTemplate,
  type BlockTemplateBrand,
  type BlockTemplateCanvas,
  type BlockTemplateCreateInput,
  type BlockTemplateInput,
  type BlockTemplateSlot,
  type CustomBlockDefinition,
  type StoryBlock,
  type TemplateBinding,
  type TemplateBindingTransform,
  type TemplateSlotCondition,
  type TemplateVariable,
  type TemplateVariableType,
} from '@ai-news/schemas';
import { buildCustomBlockLookup, hydrateCustomBlockInstance } from './custom-blocks';
import { getAtPath, setAtPath } from './path';
import { blockOf } from './payload';
import type { StudioPayload } from './types';
import { validateBlockPayload, type ValidationIssue } from './validation';

export interface TemplateValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

export interface HydratedTemplateSlot {
  id: string;
  blockType: string;
  sortOrder: number;
  colSpan?: number;
  pageBreakAfter?: boolean;
  payload: StudioPayload;
  block: StoryBlock;
}

export interface HydratedTemplateSlide {
  index: number;
  slots: HydratedTemplateSlot[];
  blocks: StoryBlock[];
}

export interface HydratedTemplateResult {
  ok: boolean;
  issues: ValidationIssue[];
  resolvedData: Record<string, unknown>;
  canvas: BlockTemplateCanvas;
  brand?: BlockTemplateBrand;
  slots: HydratedTemplateSlot[];
  blocks: StoryBlock[];
  slides: HydratedTemplateSlide[];
}

const EXACT_PLACEHOLDER_RE = /^\{\{\s*([^{}|]+?)(?:\s*\|\s*([^{}]*?))?\s*\}\}$/;
const INLINE_PLACEHOLDER_RE = /\{\{\s*([^{}|]+?)(?:\s*\|\s*([^{}]*?))?\s*\}\}/g;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Look up a value in `data` by exact flat key first, then dot-separated path.
 * Supporting both lets external callers pass `{ "hero.title": "Hi" }` OR
 * `{ hero: { title: "Hi" } }` interchangeably.
 */
export function lookupTemplateData(data: Record<string, unknown>, key: string): unknown {
  if (Object.prototype.hasOwnProperty.call(data, key)) {
    return data[key];
  }
  return getAtPath(data, key);
}

function parseFallbackLiteral(rawFallback: string): unknown {
  const trimmed = rawFallback.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return rawFallback;
    }
  }
  return trimmed;
}

function matchesVariableType(value: unknown, type: TemplateVariableType): boolean {
  if (value === undefined) return true;
  switch (type) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return isPlainObject(value);
    case 'url':
      if (typeof value !== 'string') return false;
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    case 'color':
      return typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$|^(rgb|hsl)a?\(/.test(value.trim());
    default:
      return true;
  }
}

export interface ResolveVariablesOptions {
  /** Use `example` values when neither caller data nor `defaultValue` is provided. */
  useExamples?: boolean;
}

export function resolveTemplateVariables(
  variables: TemplateVariable[],
  rawData: Record<string, unknown> = {},
  options: ResolveVariablesOptions = {}
): { resolved: Record<string, unknown>; issues: ValidationIssue[] } {
  const resolved: Record<string, unknown> = structuredClone(rawData);
  const issues: ValidationIssue[] = [];

  for (const variable of variables) {
    let value = lookupTemplateData(resolved, variable.key);
    if (value === undefined) {
      if (variable.defaultValue !== undefined) {
        value = structuredClone(variable.defaultValue);
      } else if (options.useExamples && variable.example !== undefined) {
        value = structuredClone(variable.example);
      }
    }

    if (value === undefined || value === null || value === '') {
      if (variable.required) {
        issues.push({
          path: `data.${variable.key}`,
          message: `Required template variable "${variable.key}" (${variable.label}) is missing.`,
          value,
        });
      }
      continue;
    }

    if (!matchesVariableType(value, variable.type)) {
      issues.push({
        path: `data.${variable.key}`,
        message: `Variable "${variable.key}" expected type "${variable.type}".`,
        value,
      });
      continue;
    }

    if (variable.key.includes('.')) {
      const updated = setAtPath(resolved, variable.key, value);
      Object.assign(resolved, updated);
    } else {
      resolved[variable.key] = value;
    }
  }

  return { resolved, issues };
}

export function applyBindingTransform(
  value: unknown,
  transform: TemplateBindingTransform = 'none',
  locale = 'en-US'
): unknown {
  if (value === undefined || value === null) return value;

  switch (transform) {
    case 'none':
      return value;
    case 'uppercase':
      return String(value).toUpperCase();
    case 'lowercase':
      return String(value).toLowerCase();
    case 'trim':
      return String(value).trim();
    case 'json':
      return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    case 'number': {
      const parsed = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(parsed) ? parsed : value;
    }
    case 'date': {
      const date = new Date(String(value));
      if (Number.isNaN(date.getTime())) return String(value);
      if (locale && locale !== 'en-US') {
        try {
          return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
        } catch {
          return date.toISOString().slice(0, 10);
        }
      }
      return date.toISOString().slice(0, 10);
    }
    case 'currency': {
      const amount = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(amount)) return String(value);
      const currencyCode = locale.toLowerCase().endsWith('-in') ? 'INR' : 'USD';
      try {
        return new Intl.NumberFormat(locale || 'en-US', {
          style: 'currency',
          currency: currencyCode,
          minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
          maximumFractionDigits: 2,
        }).format(amount);
      } catch {
        return new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: 'USD',
          minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
          maximumFractionDigits: 2,
        }).format(amount);
      }
    }
    case 'markdown_bullets': {
      if (Array.isArray(value)) {
        return value.map((item) => `- ${String(item)}`).join('\n');
      }
      return String(value)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => (line.startsWith('- ') ? line : `- ${line}`))
        .join('\n');
    }
    default:
      return value;
  }
}

function resolveInlineExpression(
  rawExpr: string,
  data: Record<string, unknown>,
  locale: string
): { found: boolean; value: unknown } {
  const numMatch = rawExpr.match(/^num(?:\s+|:)([a-zA-Z0-9_.-]+)$/);
  if (numMatch) {
    const raw = lookupTemplateData(data, numMatch[1]);
    if (raw === undefined || raw === null) return { found: false, value: undefined };
    const n = typeof raw === 'number' ? raw : Number(raw);
    return {
      found: true,
      value: Number.isFinite(n) ? new Intl.NumberFormat(locale).format(n) : String(raw),
    };
  }

  const curMatch = rawExpr.match(
    /^currency(?:\s+|:)([a-zA-Z0-9_.-]+)(?:(?:\s+|:)"?([A-Za-z]{3})"?)?$/
  );
  if (curMatch) {
    const raw = lookupTemplateData(data, curMatch[1]);
    if (raw === undefined || raw === null) return { found: false, value: undefined };
    const n = typeof raw === 'number' ? raw : Number(raw);
    const currency = (curMatch[2] || 'USD').toUpperCase();
    return {
      found: true,
      value: Number.isFinite(n)
        ? new Intl.NumberFormat(locale, {
            style: 'currency',
            currency,
            maximumFractionDigits: Number.isInteger(n) ? 0 : 2,
          }).format(n)
        : String(raw),
    };
  }

  const dateMatch = rawExpr.match(/^date(?:\s+|:)([a-zA-Z0-9_.-]+)$/);
  if (dateMatch) {
    const raw = lookupTemplateData(data, dateMatch[1]);
    if (raw === undefined || raw === null) return { found: false, value: undefined };
    const parsed = new Date(String(raw));
    return {
      found: true,
      value: Number.isNaN(parsed.getTime())
        ? String(raw)
        : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(parsed),
    };
  }

  const found = lookupTemplateData(data, rawExpr);
  return { found: found !== undefined, value: found };
}

export function interpolateTemplateValue(
  input: unknown,
  data: Record<string, unknown>,
  locale = 'en-US'
): unknown {
  if (typeof input === 'string') {
    const exactMatch = input.match(EXACT_PLACEHOLDER_RE);
    if (exactMatch) {
      const key = exactMatch[1].trim();
      const rawFallback = exactMatch[2];
      const { found, value } = resolveInlineExpression(key, data, locale);
      if (found) {
        return structuredClone(value);
      }
      if (rawFallback !== undefined) {
        return parseFallbackLiteral(rawFallback);
      }
      return '';
    }

    if (!input.includes('{{')) return input;

    return input.replace(INLINE_PLACEHOLDER_RE, (_full, rawKey: string, rawFallback?: string) => {
      const key = rawKey.trim();
      const { found, value } = resolveInlineExpression(key, data, locale);
      if (found && value !== null) {
        if (typeof value === 'object') return JSON.stringify(value);
        return String(value);
      }
      if (rawFallback !== undefined) {
        return rawFallback.trim();
      }
      return '';
    });
  }

  if (Array.isArray(input)) {
    return input.map((item) => interpolateTemplateValue(item, data, locale));
  }

  if (isPlainObject(input)) {
    const next: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input)) {
      next[key] = interpolateTemplateValue(val, data, locale);
    }
    return next;
  }

  return input;
}

export function evaluateSlotCondition(
  condition: TemplateSlotCondition | undefined,
  data: Record<string, unknown>
): boolean {
  if (!condition) return true;
  const value = lookupTemplateData(data, condition.variable);

  if (condition.truthy !== undefined && Boolean(value) !== condition.truthy) {
    return false;
  }
  if (
    condition.equals !== undefined &&
    JSON.stringify(value) !== JSON.stringify(condition.equals)
  ) {
    return false;
  }
  if (
    condition.notEquals !== undefined &&
    JSON.stringify(value) === JSON.stringify(condition.notEquals)
  ) {
    return false;
  }
  return true;
}

function applySlotBindings(
  payload: StudioPayload,
  bindings: TemplateBinding[] | undefined,
  data: Record<string, unknown>,
  locale = 'en-US'
): StudioPayload {
  if (!bindings || bindings.length === 0) return payload;

  let current = structuredClone(payload);
  for (const binding of bindings) {
    const rawValue = lookupTemplateData(data, binding.sourceKey);
    const selected = rawValue !== undefined ? rawValue : binding.fallback;
    if (selected === undefined) continue;
    const transformed = applyBindingTransform(selected, binding.transform, locale);
    current = setAtPath(current, binding.targetPath, transformed);
  }
  return current;
}

export function resolveCanvasDimensions(
  canvas: BlockTemplateCanvas,
  overrides?: {
    theme?: 'light' | 'dark';
    width?: number;
    height?: number | null;
    deviceScaleFactor?: number;
    brand?: Partial<BlockTemplateBrand>;
    locale?: string;
    rtl?: boolean;
    bleedMm?: number;
    cropMarks?: boolean;
  }
): BlockTemplateCanvas {
  const presetInfo = TEMPLATE_CANVAS_PRESETS[canvas.preset] ?? TEMPLATE_CANVAS_PRESETS.auto;
  const width = overrides?.width ?? canvas.width ?? presetInfo.width;
  const height =
    overrides?.height !== undefined
      ? overrides.height
      : canvas.height !== undefined
        ? canvas.height
        : presetInfo.height;
  const brand =
    canvas.brand || overrides?.brand
      ? { ...(canvas.brand ?? {}), ...(overrides?.brand ?? {}) }
      : undefined;
  const locale = overrides?.locale ?? canvas.locale;
  const rtl = overrides?.rtl ?? canvas.rtl ?? (locale ? isRtlLocale(locale) : undefined);

  return {
    ...canvas,
    width,
    height,
    theme: overrides?.theme ?? canvas.theme,
    deviceScaleFactor: overrides?.deviceScaleFactor ?? canvas.deviceScaleFactor,
    locale,
    rtl,
    bleedMm: overrides?.bleedMm ?? canvas.bleedMm,
    cropMarks: overrides?.cropMarks ?? canvas.cropMarks,
    brand,
  };
}

export interface HydrateTemplateOptions {
  useExamples?: boolean;
  theme?: 'light' | 'dark';
  width?: number;
  height?: number | null;
  deviceScaleFactor?: number;
  brand?: Partial<BlockTemplateBrand>;
  locale?: string;
  rtl?: boolean;
  bleedMm?: number;
  cropMarks?: boolean;
  customBlocks?: CustomBlockDefinition[] | Record<string, CustomBlockDefinition>;
}

export function hydrateTemplate(
  template: {
    canvas?: BlockTemplateCanvas | BlockTemplateCreateInput['canvas'];
    variables?: BlockTemplateCreateInput['variables'];
    blocks: BlockTemplateCreateInput['blocks'];
  },
  rawData: Record<string, unknown> = {},
  options: HydrateTemplateOptions = {}
): HydratedTemplateResult {
  const normalizedVariables: TemplateVariable[] = (template.variables ?? []).map((variable) => ({
    ...variable,
    type: variable.type ?? 'string',
    required: variable.required ?? false,
  }));
  const { resolved, issues: varIssues } = resolveTemplateVariables(normalizedVariables, rawData, {
    useExamples: options.useExamples,
  });

  const issues: ValidationIssue[] = [...varIssues];
  const parsedCanvas = BlockTemplateCanvasSchema.parse(template.canvas ?? {});
  const baseCanvas = resolveCanvasDimensions(parsedCanvas, options);
  const activeLocale = baseCanvas.locale || 'en-US';
  const hydratedBrand = baseCanvas.brand
    ? (interpolateTemplateValue(baseCanvas.brand, resolved, activeLocale) as BlockTemplateBrand)
    : undefined;
  const canvas: BlockTemplateCanvas = {
    ...baseCanvas,
    brand: hydratedBrand,
  };

  const normalizedBlocks: BlockTemplateSlot[] = template.blocks.map((slot, idx) => ({
    ...slot,
    sortOrder: slot.sortOrder ?? idx,
    payload: {
      ...slot.payload,
      data: slot.payload.data ?? {},
    },
    bindings: slot.bindings?.map((binding) => ({
      ...binding,
      transform: binding.transform ?? 'none',
    })),
  }));
  const orderedSlots = [...normalizedBlocks].sort((a, b) => a.sortOrder - b.sortOrder);
  const customBlockMap = buildCustomBlockLookup(options.customBlocks);
  const hydratedSlots: HydratedTemplateSlot[] = [];

  const hydrateBuiltinSlot = (
    slot: BlockTemplateSlot,
    orderIndex: number,
    scopeVars: Record<string, unknown>
  ): { slotEntry?: HydratedTemplateSlot; slotIssues: ValidationIssue[] } => {
    const slotIssues: ValidationIssue[] = [];
    const interpolatedPayload = interpolateTemplateValue(
      slot.payload,
      scopeVars,
      activeLocale
    ) as StudioPayload;
    const boundPayload = applySlotBindings(
      interpolatedPayload,
      slot.bindings,
      scopeVars,
      activeLocale
    );

    if (getBlockDefinition(slot.blockType)) {
      if (slot.blockType === 'custom_block') {
        const innerData = (boundPayload.data ?? {}) as Record<string, unknown>;
        const lookupKey =
          (typeof innerData.customBlockId === 'string' && innerData.customBlockId) ||
          (typeof innerData.customBlockType === 'string' && innerData.customBlockType) ||
          '';
        const customDef = customBlockMap.get(lookupKey);
        if (customDef && !innerData.renderedHtml) {
          const innerPayload: StudioPayload = {
            ...boundPayload,
            data: (innerData.payload as Record<string, unknown> | undefined) ?? innerData,
          };
          const hydratedCustom = hydrateCustomBlockInstance(
            customDef,
            slot.id,
            orderIndex,
            innerPayload,
            (child, cIdx, cVars) => {
              const childRes = hydrateBuiltinSlot(child, cIdx, cVars);
              return { block: childRes.slotEntry?.block, issues: childRes.slotIssues };
            }
          );
          slotIssues.push(...hydratedCustom.issues);
          return {
            slotEntry: {
              id: slot.id,
              blockType: 'custom_block',
              sortOrder: orderIndex,
              colSpan: slot.colSpan,
              pageBreakAfter: slot.pageBreakAfter,
              payload: boundPayload,
              block: hydratedCustom.block,
            },
            slotIssues,
          };
        }
      }

      const blockValidation = validateBlockPayload(slot.blockType, boundPayload);
      if (!blockValidation.ok) {
        for (const issue of blockValidation.issues) {
          slotIssues.push({
            path: issue.path ? `blocks.${slot.id}.${issue.path}` : `blocks.${slot.id}`,
            message: `[${slot.id} / ${slot.blockType}] ${issue.message}`,
            value: issue.value,
          });
        }
      }
      const block = blockOf(slot.blockType, slot.id, orderIndex, boundPayload);
      return {
        slotEntry: {
          id: slot.id,
          blockType: slot.blockType,
          sortOrder: orderIndex,
          colSpan: slot.colSpan,
          pageBreakAfter: slot.pageBreakAfter,
          payload: boundPayload,
          block,
        },
        slotIssues,
      };
    }

    const customDef = customBlockMap.get(slot.blockType);
    if (!customDef) {
      slotIssues.push({
        path: `blocks.${slot.id}.blockType`,
        message: `Unknown block type "${slot.blockType}".`,
        value: slot.blockType,
      });
      return { slotIssues };
    }

    const hydratedCustom = hydrateCustomBlockInstance(
      customDef,
      slot.id,
      orderIndex,
      boundPayload,
      (child, cIdx, cVars) => {
        const childRes = hydrateBuiltinSlot(child, cIdx, cVars);
        return { block: childRes.slotEntry?.block, issues: childRes.slotIssues };
      }
    );
    slotIssues.push(...hydratedCustom.issues);
    return {
      slotEntry: {
        id: slot.id,
        blockType: 'custom_block',
        sortOrder: orderIndex,
        colSpan: slot.colSpan,
        pageBreakAfter: slot.pageBreakAfter,
        payload: boundPayload,
        block: hydratedCustom.block,
      },
      slotIssues,
    };
  };

  for (let i = 0; i < orderedSlots.length; i += 1) {
    const slot = orderedSlots[i];
    if (!evaluateSlotCondition(slot.condition, resolved)) {
      continue;
    }

    const res = hydrateBuiltinSlot(slot, hydratedSlots.length, resolved);
    issues.push(...res.slotIssues);
    if (res.slotEntry) {
      hydratedSlots.push(res.slotEntry);
    }
  }

  const slides: HydratedTemplateSlide[] = [];
  let currentSlideSlots: HydratedTemplateSlot[] = [];

  for (let i = 0; i < hydratedSlots.length; i += 1) {
    const slot = hydratedSlots[i];
    currentSlideSlots.push(slot);
    const isLast = i === hydratedSlots.length - 1;
    if (slot.pageBreakAfter && !isLast) {
      slides.push({
        index: slides.length,
        slots: currentSlideSlots,
        blocks: currentSlideSlots.map((entry) => entry.block),
      });
      currentSlideSlots = [];
    }
  }

  if (currentSlideSlots.length > 0 || slides.length === 0) {
    slides.push({
      index: slides.length,
      slots: currentSlideSlots,
      blocks: currentSlideSlots.map((entry) => entry.block),
    });
  }

  return {
    ok: issues.length === 0,
    issues,
    resolvedData: resolved,
    canvas,
    brand: hydratedBrand,
    slots: hydratedSlots,
    blocks: hydratedSlots.map((slot) => slot.block),
    slides,
  };
}

/**
 * Validate a template definition structurally and by hydrating it against
 * its variable defaults/examples (or caller-supplied sample data).
 */
export function validateBlockTemplate(
  input: BlockTemplateInput | BlockTemplateCreateInput | BlockTemplate,
  sampleData?: Record<string, unknown>,
  options: { customBlocks?: CustomBlockDefinition[] | Record<string, CustomBlockDefinition> } = {}
): TemplateValidationResult {
  const parsed = BlockTemplateInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.map((segment) => String(segment)).join('.'),
        message: issue.message,
      })),
    };
  }

  const issues: ValidationIssue[] = [];
  const seenIds = new Set<string>();
  const seenVarKeys = new Set<string>();
  const customBlockMap = buildCustomBlockLookup(options.customBlocks);

  for (const variable of parsed.data.variables) {
    if (seenVarKeys.has(variable.key)) {
      issues.push({
        path: `variables.${variable.key}`,
        message: `Duplicate template variable key "${variable.key}".`,
      });
    }
    seenVarKeys.add(variable.key);
  }

  for (const slot of parsed.data.blocks) {
    if (seenIds.has(slot.id)) {
      issues.push({
        path: `blocks.${slot.id}`,
        message: `Duplicate block slot id "${slot.id}".`,
      });
    }
    seenIds.add(slot.id);

    if (!getBlockDefinition(slot.blockType) && !customBlockMap.has(slot.blockType)) {
      issues.push({
        path: `blocks.${slot.id}.blockType`,
        message: `Unknown block type "${slot.blockType}".`,
        value: slot.blockType,
      });
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  const hydrated = hydrateTemplate(parsed.data, sampleData ?? {}, {
    useExamples: !sampleData,
    customBlocks: options.customBlocks,
  });

  return {
    ok: hydrated.ok,
    issues: hydrated.issues,
  };
}

/**
 * Extract default/example data object from a template's variable schema so
 * previews, studio editing, and external docs work out of the box.
 */
export function buildSampleDataForTemplate(
  template: Pick<BlockTemplate, 'variables'>
): Record<string, unknown> {
  const { resolved } = resolveTemplateVariables(
    template.variables ?? [],
    {},
    { useExamples: true }
  );
  return resolved;
}

export function slugifyTemplateName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return slug || 'template';
}

export type HydrateSlotsOnly = Pick<
  BlockTemplateSlot,
  'id' | 'blockType' | 'sortOrder' | 'payload'
>;
