import {
  validateCustomBlockData,
  type BlockTemplateSlot,
  type CustomBlock,
  type CustomBlockDefinition,
  type StoryBlock,
} from '@ai-news/schemas';
import { getAtPath } from './path';
import type { StudioPayload } from './types';
import type { ValidationIssue } from './validation';

function escapeHtmlValue(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTokenValue(val: unknown): string {
  if (val === undefined || val === null) return '';
  if (typeof val === 'string') return escapeHtmlValue(val);
  if (typeof val === 'number' || typeof val === 'boolean') return escapeHtmlValue(String(val));
  return escapeHtmlValue(JSON.stringify(val));
}

function resolveLookup(data: Record<string, unknown>, key: string): unknown {
  if (Object.prototype.hasOwnProperty.call(data, key)) return data[key];
  return getAtPath(data, key);
}

/**
 * Strips `<script>`, dangerous active tags, inline `on*=` attributes, and
 * `javascript:` URIs from declarative `html_template` markup while allowing rich
 * layout cards, grids, tables, badges, and inline SVGs.
 */
export function sanitizeCustomHtmlTemplate(raw: string): string {
  return raw
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<\/?(?:iframe|object|embed|base|meta|link|form|input|textarea|button)\b[^>]*>/gi, '')
    .replace(/\bon[a-z]+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '$1="#"');
}

export function sanitizeScopedCss(
  rawCss: string | undefined,
  scopeClass: string
): string | undefined {
  if (!rawCss || !rawCss.trim()) return undefined;
  const cleaned = rawCss
    .replace(/<\/?style\b[^>]*>/gi, '')
    .replace(/@import\b[^;]+;?/gi, '')
    .replace(/expression\s*\(/gi, 'invalid(')
    .replace(/javascript\s*:/gi, '');

  // Prefix plain selector blocks so styles cannot leak out onto surrounding blocks
  return cleaned.replace(/(^|\})\s*([^{}@]+)\{/g, (_full, brace: string, selectorList: string) => {
    const trimmed = selectorList.trim();
    if (!trimmed) return `${brace} `;
    const scoped = trimmed
      .split(',')
      .map((sel) => {
        const s = sel.trim();
        if (!s) return s;
        if (s.startsWith(`.${scopeClass}`)) return s;
        if (s === ':scope' || s === 'root') return `.${scopeClass}`;
        return `.${scopeClass} ${s}`;
      })
      .join(', ');
    return `${brace} ${scoped} {`;
  });
}

/**
 * Renders safe Mustache-like `htmlTemplate` markup against structured `data`:
 * handles `{{#each arrayKey}}...{{/each}}`, `{{#if key}}...{{else}}...{{/if}}`,
 * and `{{field | fallback}}` with strict HTML escaping on all values.
 */
export function renderCustomHtmlTemplate(
  htmlTemplate: string,
  data: Record<string, unknown>
): string {
  const safeTemplate = sanitizeCustomHtmlTemplate(htmlTemplate);

  const renderScope = (tpl: string, scopeData: Record<string, unknown>): string => {
    // 1. Resolve {{#each key}}...{{/each}} loops
    let output = tpl.replace(
      /\{\{#each\s+([a-zA-Z0-9_.-]+)\s*\}\}([\s\S]*?)\{\{\/each\}\}/g,
      (_match, listKey: string, inner: string) => {
        const list = resolveLookup(scopeData, listKey);
        if (!Array.isArray(list)) return '';
        return list
          .map((item, idx) => {
            const itemScope: Record<string, unknown> =
              item && typeof item === 'object' && !Array.isArray(item)
                ? { ...scopeData, ...(item as Record<string, unknown>), this: item, '@index': idx }
                : { ...scopeData, this: item, '@index': idx };
            return renderScope(inner, itemScope);
          })
          .join('');
      }
    );

    // 2. Resolve {{#if key}}...{{else}}...{{/if}} blocks
    output = output.replace(
      /\{\{#if\s+([a-zA-Z0-9_.-]+)\s*\}\}([\s\S]*?)(?:\{\{else\}\}([\s\S]*?))?\{\{\/if\}\}/g,
      (_match, condKey: string, whenTrue: string, whenFalse = '') => {
        const val = resolveLookup(scopeData, condKey);
        const truthy = Array.isArray(val) ? val.length > 0 : Boolean(val);
        return renderScope(truthy ? whenTrue : whenFalse, scopeData);
      }
    );

    // 3. Interpolate {{key | fallback}} and {{key}}
    output = output.replace(
      /\{\{\s*([a-zA-Z0-9_@.-]+)(?:\s*\|\s*([^{}]*?))?\s*\}\}/g,
      (_match, key: string, fallback?: string) => {
        const val = resolveLookup(scopeData, key);
        if (val === undefined || val === null || val === '') {
          return fallback !== undefined ? escapeHtmlValue(fallback.trim()) : '';
        }
        return formatTokenValue(val);
      }
    );

    return output;
  };

  return renderScope(safeTemplate, data);
}

export function buildCustomBlockLookup(
  customBlocks?: CustomBlockDefinition[] | Record<string, CustomBlockDefinition>
): Map<string, CustomBlockDefinition> {
  const map = new Map<string, CustomBlockDefinition>();
  if (!customBlocks) return map;
  const list = Array.isArray(customBlocks) ? customBlocks : Object.values(customBlocks);
  for (const def of list) {
    if (!def) continue;
    if (def.id) map.set(def.id, def);
    if (def.blockType) map.set(def.blockType, def);
  }
  return map;
}

export function buildCustomBlockSampleData(def: CustomBlockDefinition): Record<string, unknown> {
  const sample: Record<string, unknown> = structuredClone(def.defaultData ?? {});
  for (const field of def.fields ?? []) {
    if (sample[field.key] === undefined) {
      if (field.example !== undefined) sample[field.key] = structuredClone(field.example);
      else if (field.defaultValue !== undefined)
        sample[field.key] = structuredClone(field.defaultValue);
    }
  }
  return sample;
}

export function hydrateCustomBlockInstance(
  definition: CustomBlockDefinition,
  slotId: string,
  sortOrder: number,
  payload: StudioPayload,
  hydrateChildSlot?: (
    childSlot: BlockTemplateSlot,
    childIndex: number,
    scopeData: Record<string, unknown>
  ) => { block?: StoryBlock; issues: ValidationIssue[] }
): {
  block: CustomBlock;
  issues: ValidationIssue[];
} {
  const rawPayloadData = (payload.data ?? {}) as Record<string, unknown>;
  const validation = validateCustomBlockData(definition, rawPayloadData);
  const issues: ValidationIssue[] = validation.issues.map((i) => ({
    path: `blocks.${slotId}.${i.path}`,
    message: `[${slotId} / ${definition.blockType}] ${i.message}`,
  }));

  const resolvedData = validation.resolvedData;
  const scopeClass = `gp-cblk-${slotId.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  const mode = definition.renderSpec.mode ?? 'html_template';

  let renderedHtml: string | undefined;
  let scopedCss: string | undefined;
  let script: string | undefined;
  let compositeBlocks: Array<Record<string, unknown>> | undefined;

  if (mode === 'html_template') {
    const rawHtml = definition.renderSpec.htmlTemplate ?? '<div>{{title}}</div>';
    renderedHtml = renderCustomHtmlTemplate(rawHtml, resolvedData);
    scopedCss = sanitizeScopedCss(definition.renderSpec.css, scopeClass);
  } else if (mode === 'sandbox') {
    const rawHtml = definition.renderSpec.html ?? definition.renderSpec.htmlTemplate ?? '';
    renderedHtml = renderCustomHtmlTemplate(rawHtml, resolvedData);
    scopedCss = sanitizeScopedCss(definition.renderSpec.css, scopeClass);
    script = definition.renderSpec.script;
  } else if (mode === 'composite') {
    const childSpecs = (definition.renderSpec.blocks ?? []) as unknown as BlockTemplateSlot[];
    const builtChildren: StoryBlock[] = [];
    childSpecs.forEach((child, idx) => {
      if (hydrateChildSlot) {
        const res = hydrateChildSlot(child, idx, resolvedData);
        issues.push(...res.issues);
        if (res.block) builtChildren.push(res.block);
      }
    });
    compositeBlocks = builtChildren as unknown as Array<Record<string, unknown>>;
  }

  const block: CustomBlock = {
    id: slotId,
    blockType: 'custom_block',
    sortOrder,
    ...(payload.presentation ? { presentation: payload.presentation } : {}),
    ...(payload.accessibility ? { accessibility: payload.accessibility } : {}),
    ...(payload.provenance ? { provenance: payload.provenance } : {}),
    ...(payload.citationIds ? { citationIds: payload.citationIds } : {}),
    ...(payload.sourceIds ? { sourceIds: payload.sourceIds } : {}),
    ...(payload.metadata ? { metadata: payload.metadata } : {}),
    data: {
      customBlockType: definition.blockType,
      customBlockId: definition.id,
      name: definition.name,
      title:
        typeof resolvedData.title === 'string' && resolvedData.title
          ? resolvedData.title
          : definition.name,
      subtitle: typeof resolvedData.subtitle === 'string' ? resolvedData.subtitle : undefined,
      payload: resolvedData,
      renderMode: mode,
      renderedHtml,
      scopedCss,
      script,
      allowScripts: definition.renderSpec.allowScripts ?? true,
      height: definition.renderSpec.height,
      compositeBlocks,
      caption: typeof resolvedData.caption === 'string' ? resolvedData.caption : undefined,
      accessibilityText: definition.description || undefined,
    },
  };

  return { block, issues };
}
