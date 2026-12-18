import {
  BlockTemplateInputSchema,
  TEMPLATE_CANVAS_PRESETS,
  type BlockTemplate,
  type BlockTemplateInput,
  type BlockTemplateSlot,
  type CustomBlockDefinition,
  type TemplateCanvasPreset,
} from '@ai-news/schemas';
import { validateBlockTemplate } from './templates';

function parseHexRgb(hex: string | undefined): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linear = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function computeColorContrastRatio(hexA: string, hexB: string): number | null {
  const rgbA = parseHexRgb(hexA);
  const rgbB = parseHexRgb(hexB);
  if (!rgbA || !rgbB) return null;
  const l1 = relativeLuminance(rgbA);
  const l2 = relativeLuminance(rgbB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function estimateSlotHeightPx(slot: BlockTemplateSlot): number {
  const data = (slot.payload?.data ?? {}) as Record<string, unknown>;
  switch (slot.blockType) {
    case 'heading':
      return data.subtext ? 96 : 64;
    case 'paragraph': {
      const len = typeof data.text === 'string' ? data.text.length : 180;
      return 48 + Math.ceil(len / 95) * 24;
    }
    case 'summary': {
      const bullets = Array.isArray(data.bullets) ? data.bullets.length : 3;
      return 90 + bullets * 32;
    }
    case 'statistic':
      return 165;
    case 'table': {
      const rows = Array.isArray(data.rows) ? data.rows.length : 5;
      return 110 + rows * 38;
    }
    case 'chart':
    case 'sankey':
    case 'treemap':
      return 360;
    case 'diagram':
    case 'flow':
      return 340;
    case 'motion_chart':
    case 'bar_chart_race':
      return 380;
    case 'kinetic_metrics':
      return 300;
    case 'kinetic_typography':
      return 260;
    case 'animated_process':
      return 360;
    case 'animated_comparison':
      return 360;
    case 'live_pulse_feed':
      return 240;
    case 'countdown_milestone':
      return 320;
    case 'card_flip_deck':
      return 340;
    case 'orbital_constellation':
      return 440;
    case 'map':
    case 'map_3d':
    case 'animated_map':
    case 'geo_story':
    case 'scene_3d':
      return 460;
    case 'timeline': {
      const items = Array.isArray(data.items) ? data.items.length : 4;
      return 120 + items * 64;
    }
    default:
      return 220;
  }
}

/**
 * Automatically inserts clean `pageBreakAfter: true` transitions between blocks so
 * dense multi-block reports and carousels never overflow page/slide height.
 */
export function autoPaginateTemplateSlots(
  template: BlockTemplate | BlockTemplateInput,
  targetPreset?: TemplateCanvasPreset
): BlockTemplate {
  const cloned = structuredClone(template) as BlockTemplate;
  const preset = targetPreset ?? cloned.canvas.preset;
  const dims = TEMPLATE_CANVAS_PRESETS[preset] ?? TEMPLATE_CANVAS_PRESETS.a4_portrait;
  const maxPageHeight = cloned.canvas.height ?? dims.height ?? 1122;
  const usableBudget = Math.max(360, maxPageHeight - (cloned.canvas.padding ?? 40) * 2 - 140);
  const gap = cloned.canvas.gap ?? 24;

  const sorted = [...cloned.blocks].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  let accHeight = 0;

  for (let i = 0; i < sorted.length; i += 1) {
    const slot = sorted[i];
    const h = estimateSlotHeightPx(slot);
    if (accHeight > 0 && accHeight + gap + h > usableBudget && i > 0) {
      sorted[i - 1].pageBreakAfter = true;
      accHeight = h;
    } else {
      sorted[i].pageBreakAfter = false;
      accHeight += (accHeight > 0 ? gap : 0) + h;
    }
  }
  if (sorted.length > 0) {
    sorted[sorted.length - 1].pageBreakAfter = false;
  }

  cloned.blocks = sorted;
  if (targetPreset) {
    cloned.canvas.preset = targetPreset;
    cloned.canvas.width = dims.width;
    cloned.canvas.height = dims.height;
  }
  return cloned;
}

export interface BlueprintAuditSuggestion {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  path?: string;
}

export function auditTemplateBlueprint(
  input: BlockTemplate | BlockTemplateInput,
  options: { customBlocks?: CustomBlockDefinition[] } = {}
): {
  ok: boolean;
  score: number;
  suggestions: BlueprintAuditSuggestion[];
} {
  const suggestions: BlueprintAuditSuggestion[] = [];
  const parsed = BlockTemplateInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      suggestions.push({
        code: 'SCHEMA_INVALID',
        severity: 'error',
        path: issue.path.join('.'),
        message: issue.message,
      });
    }
    return { ok: false, score: 0, suggestions };
  }

  const validation = validateBlockTemplate(parsed.data, undefined, {
    customBlocks: options.customBlocks,
  });
  for (const issue of validation.issues) {
    suggestions.push({
      code: 'VALIDATION_ISSUE',
      severity: 'error',
      path: issue.path,
      message: issue.message,
    });
  }

  const vars = parsed.data.variables ?? [];
  for (const v of vars) {
    if (v.required && v.example === undefined && v.defaultValue === undefined) {
      suggestions.push({
        code: 'MISSING_SAMPLE_DATA',
        severity: 'warning',
        path: `variables.${v.key}`,
        message: `Required variable "${v.key}" lacks an example/defaultValue for zero-config previews.`,
      });
    }
  }

  const bgVal = parsed.data.canvas.background?.value;
  const textVal =
    parsed.data.canvas.brand?.textColor ||
    (parsed.data.canvas.theme === 'dark' ? '#f8fafc' : '#0f172a');
  if (bgVal && bgVal.startsWith('#') && textVal.startsWith('#')) {
    const ratio = computeColorContrastRatio(bgVal, textVal);
    if (ratio !== null && ratio < 4.5) {
      suggestions.push({
        code: 'LOW_WCAG_CONTRAST',
        severity: 'warning',
        path: 'canvas.background.value',
        message: `Contrast ratio between background (${bgVal}) and text (${textVal}) is ${ratio.toFixed(2)}:1 (< 4.5:1 AA).`,
      });
    }
  }

  const slots = parsed.data.blocks;
  const totalHeight = slots.reduce((s, slot) => s + estimateSlotHeightPx(slot), 0);
  const preset = parsed.data.canvas.preset;
  if (
    (preset === 'a4_portrait' ||
      preset === 'letter_portrait' ||
      preset === 'portrait_1080x1350' ||
      preset === 'slide_16_9') &&
    totalHeight > 1200 &&
    !slots.some((s) => s.pageBreakAfter)
  ) {
    suggestions.push({
      code: 'NEEDS_PAGINATION',
      severity: 'info',
      path: 'blocks',
      message: `Estimated height (~${totalHeight}px) spans multiple pages on "${preset}". Run autoPaginateTemplateSlots to insert clean page breaks.`,
    });
  }

  const errorCount = suggestions.filter((s) => s.severity === 'error').length;
  const warnCount = suggestions.filter((s) => s.severity === 'warning').length;
  const score = Math.max(0, 100 - errorCount * 35 - warnCount * 10);

  return {
    ok: errorCount === 0,
    score,
    suggestions,
  };
}
