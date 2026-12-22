import PptxGenJS from 'pptxgenjs';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { HydratedTemplateResult } from '@ai-news/block-studio';
import type { StoryBlock } from '@ai-news/schemas';
import { renderDocumentWithBrowser } from './browser-renderer';
import { renderHydratedTemplateToHtml } from './html-renderer';

export interface OfficeExportOptions {
  title?: string;
  timeoutMs?: number;
}

const VISUAL_BLOCK_TYPES = new Set([
  'chart',
  'map',
  'map_3d',
  'animated_map',
  'geo_story',
  'diagram',
  'flow',
  'sankey',
  'treemap',
  'network_graph',
  'regression',
  'anomaly',
  'correlation',
  'uncertainty',
  'sensitivity',
  'motion_chart',
  'bar_chart_race',
  'kinetic_metrics',
  'kinetic_typography',
  'animated_process',
  'animated_comparison',
  'live_pulse_feed',
  'countdown_milestone',
  'card_flip_deck',
  'orbital_constellation',
  'bento_showcase',
  'hotspot_tour',
  'product_360',
  'xray_reveal',
  'audiogram_card',
  'video_ab_sync',
  'voice_dispatch',
  'code_cinema',
  'device_mockup',
  'social_post_card',
  'storyboard_comic',
  'brand_moodboard',
  'vector_scene',
  'custom_block',
  'scene_3d',
]);

async function captureSlotVisualPngs(
  hydrated: HydratedTemplateResult,
  options: OfficeExportOptions
): Promise<Map<string, Buffer>> {
  const pngBySlotId = new Map<string, Buffer>();
  const visualSlots = hydrated.slots.filter((s) => VISUAL_BLOCK_TYPES.has(s.blockType));
  if (visualSlots.length === 0) return pngBySlotId;

  const doc = await renderHydratedTemplateToHtml(hydrated, {
    title: options.title,
    includeClientHydration: true,
  });

  // Render single visual slots individually via clean synthetic single-block slides or extract slide png
  for (const slot of visualSlots) {
    const singleSlideHydrated: HydratedTemplateResult = {
      ok: true,
      issues: [],
      resolvedData: hydrated.resolvedData,
      canvas: {
        ...hydrated.canvas,
        width: Math.min(960, hydrated.canvas.width),
        height: null,
        padding: 16,
        deviceScaleFactor: 1.5,
      },
      brand: undefined,
      slots: [slot],
      blocks: [slot.block],
      slides: [{ index: 0, slots: [slot], blocks: [slot.block] }],
    };
    try {
      const slotDoc = await renderHydratedTemplateToHtml(singleSlideHydrated, {
        title: slot.id,
        includeClientHydration: true,
      });
      const captured = await renderDocumentWithBrowser(slotDoc, {
        format: 'png',
        canvas: singleSlideHydrated.canvas,
        timeoutMs: options.timeoutMs ?? 20_000,
      });
      pngBySlotId.set(slot.id, captured.buffer);
    } catch {
      // Fallback: ignore visual snapshot failure and keep structured text fallback
    }
  }
  void doc;
  return pngBySlotId;
}

function summarizeBlockText(block: StoryBlock): string[] {
  const d = (block as { data?: Record<string, unknown> }).data ?? {};
  const out: string[] = [];
  if (typeof d.title === 'string') out.push(d.title);
  if (typeof d.headline === 'string') out.push(d.headline);
  if (typeof d.text === 'string') out.push(d.text);
  if (typeof d.subtext === 'string') out.push(d.subtext);
  if (typeof d.subheadline === 'string') out.push(d.subheadline);
  if (typeof d.subtitle === 'string') out.push(d.subtitle);
  if (typeof d.caption === 'string') out.push(d.caption);
  if (Array.isArray(d.bullets)) {
    for (const b of d.bullets) out.push(`• ${String(b)}`);
  }
  return out;
}

/**
 * Generates an editable PowerPoint (.pptx) deck where text, tables, KPI stats,
 * headings, summaries, and speaker notes are native editable PowerPoint shapes
 * and charts/diagrams/maps are embedded as high-DPI media images.
 */
export async function exportHydratedToPptx(
  hydrated: HydratedTemplateResult,
  options: OfficeExportOptions = {}
): Promise<Buffer> {
  const PptxCtor =
    typeof PptxGenJS === 'function'
      ? PptxGenJS
      : (PptxGenJS as unknown as { default: typeof PptxGenJS }).default;
  const pres = new PptxCtor();
  const isDark = hydrated.canvas.theme === 'dark';
  const bgHex = isDark ? '0B0F19' : 'FFFFFF';
  const fgHex = isDark ? 'F8FAFC' : '0F172A';
  const mutedHex = isDark ? '94A3B8' : '475569';
  const accentHex =
    (hydrated.brand?.accentColor || hydrated.brand?.primaryColor || '#3B82F6')
      .replace(/^#/, '')
      .toUpperCase() || '3B82F6';

  const slideW = Number(Math.max(8, Math.min(16, hydrated.canvas.width / 96)).toFixed(2));
  const slideH = hydrated.canvas.height
    ? Number(Math.max(5.5, Math.min(14, hydrated.canvas.height / 96)).toFixed(2))
    : 7.5;
  pres.defineLayout({ name: 'STUDIO_CUSTOM', width: slideW, height: slideH });
  pres.layout = 'STUDIO_CUSTOM';
  pres.title = options.title || hydrated.brand?.name || 'Block Studio Deck';

  const visualPngs = await captureSlotVisualPngs(hydrated, options);

  for (const hSlide of hydrated.slides) {
    const slide = pres.addSlide();
    slide.background = { color: bgHex };

    if (hydrated.brand?.name || hydrated.brand?.headerText) {
      slide.addText(
        [hydrated.brand.name, hydrated.brand.headerText].filter(Boolean).join('  ·  '),
        {
          x: 0.5,
          y: 0.25,
          w: slideW - 1.0,
          h: 0.3,
          fontSize: 10,
          bold: true,
          color: accentHex,
        }
      );
    }

    let cursorY = hydrated.brand?.name || hydrated.brand?.headerText ? 0.65 : 0.45;
    const contentW = slideW - 1.0;
    const notesParts: string[] = [];

    for (const slot of hSlide.slots) {
      const block = slot.block;
      const d = (block as { data?: Record<string, unknown> }).data ?? {};

      if (cursorY > slideH - 0.9) break;

      if (block.accessibility?.textSummary) {
        notesParts.push(`[${slot.blockType}] ${block.accessibility.textSummary}`);
      }

      if (slot.blockType === 'heading') {
        const text = typeof d.text === 'string' ? d.text : 'Section Heading';
        slide.addText(text, {
          x: 0.5,
          y: cursorY,
          w: contentW,
          h: 0.55,
          fontSize: 22,
          bold: true,
          color: fgHex,
        });
        cursorY += 0.55;
        if (typeof d.subtext === 'string' && d.subtext) {
          slide.addText(d.subtext, {
            x: 0.5,
            y: cursorY,
            w: contentW,
            h: 0.35,
            fontSize: 12,
            color: mutedHex,
          });
          cursorY += 0.42;
        }
      } else if (slot.blockType === 'summary' && Array.isArray(d.bullets)) {
        const bulletsText = d.bullets.map((b) => `• ${String(b)}`).join('\n');
        const h = Math.min(2.6, 0.45 + d.bullets.length * 0.28);
        slide.addText(bulletsText, {
          x: 0.5,
          y: cursorY,
          w: contentW,
          h,
          fontSize: 12,
          color: fgHex,
          valign: 'top',
        });
        cursorY += h + 0.12;
      } else if (slot.blockType === 'statistic' && Array.isArray(d.items)) {
        const items = d.items.slice(0, 4) as Array<Record<string, unknown>>;
        const cardW = (contentW - 0.15 * Math.max(0, items.length - 1)) / Math.max(1, items.length);
        items.forEach((item, idx) => {
          const x = 0.5 + idx * (cardW + 0.15);
          slide.addText(`${String(item.value ?? '')}\n${String(item.label ?? '')}`, {
            x,
            y: cursorY,
            w: cardW,
            h: 1.05,
            fontSize: 14,
            bold: true,
            color: fgHex,
            fill: { color: isDark ? '1E293B' : 'F1F5F9' },
            align: 'center',
            valign: 'middle',
          });
        });
        cursorY += 1.2;
      } else if (
        slot.blockType === 'table' &&
        (Array.isArray(d.headers) || Array.isArray(d.columns)) &&
        Array.isArray(d.rows)
      ) {
        const cols = (Array.isArray(d.headers) ? d.headers : d.columns) as unknown[];
        const headers = cols.map((c: unknown) => ({
          text: String(typeof c === 'object' && c ? ((c as { label?: unknown }).label ?? c) : c),
          options: { bold: true, fill: { color: accentHex }, color: 'FFFFFF' },
        }));
        const rows = (d.rows as unknown[]).slice(0, 8).map((row) =>
          (Array.isArray(row)
            ? row
            : cols.map((c: unknown) => (row as Record<string, unknown>)[String(c)] ?? '')
          ).map((cell: unknown) => ({
            text: String(cell ?? ''),
            options: { color: fgHex, fill: { color: isDark ? '111827' : 'F8FAFC' } },
          }))
        );
        slide.addTable([headers, ...rows], {
          x: 0.5,
          y: cursorY,
          w: contentW,
          fontSize: 10,
          border: { pt: 0.5, color: isDark ? '334155' : 'CBD5E1' },
        });
        cursorY += Math.min(3.0, 0.5 + rows.length * 0.35);
      } else if (visualPngs.has(slot.id)) {
        const png = visualPngs.get(slot.id)!;
        const imgH = Math.min(3.8, Math.max(1.8, slideH - cursorY - 0.65));
        slide.addImage({
          data: `image/png;base64,${png.toString('base64')}`,
          x: 0.5,
          y: cursorY,
          w: contentW,
          h: imgH,
          sizing: { type: 'contain', w: contentW, h: imgH },
        });
        cursorY += imgH + 0.15;
      } else {
        const lines = summarizeBlockText(block);
        if (lines.length > 0) {
          const textBody = lines.join('\n');
          const h = Math.min(2.0, 0.45 + Math.ceil(textBody.length / 90) * 0.28);
          slide.addText(textBody, {
            x: 0.5,
            y: cursorY,
            w: contentW,
            h,
            fontSize: 12,
            color: fgHex,
            valign: 'top',
          });
          cursorY += h + 0.15;
        }
      }
    }

    if (hydrated.brand?.footerText) {
      slide.addText(hydrated.brand.footerText, {
        x: 0.5,
        y: slideH - 0.4,
        w: slideW - 1.0,
        h: 0.25,
        fontSize: 9,
        color: mutedHex,
      });
    }
    if (notesParts.length > 0) {
      slide.addNotes(notesParts.join('\n'));
    }
  }

  const out = (await pres.write({ outputType: 'nodebuffer' })) as Buffer;
  return Buffer.from(out);
}

/**
 * Generates an editable Microsoft Word (.docx) document with headings,
 * paragraphs, native Word tables, page breaks, and embedded raster visuals.
 */
export async function exportHydratedToDocx(
  hydrated: HydratedTemplateResult,
  options: OfficeExportOptions = {}
): Promise<Buffer> {
  const visualPngs = await captureSlotVisualPngs(hydrated, options);
  const children: Array<Paragraph | Table> = [];

  if (options.title || hydrated.brand?.name) {
    children.push(
      new Paragraph({
        text: options.title || hydrated.brand?.name || 'Block Studio Report',
        heading: HeadingLevel.TITLE,
        spacing: { after: 200 },
      })
    );
  }

  hydrated.slides.forEach((hSlide, slideIdx) => {
    if (slideIdx > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    for (const slot of hSlide.slots) {
      const block = slot.block;
      const d = (block as { data?: Record<string, unknown> }).data ?? {};

      if (slot.blockType === 'heading') {
        children.push(
          new Paragraph({
            text: typeof d.text === 'string' ? d.text : 'Section',
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 200, after: 120 },
          })
        );
        if (typeof d.subtext === 'string' && d.subtext) {
          children.push(
            new Paragraph({
              children: [new TextRun({ text: d.subtext, italics: true, color: '475569' })],
              spacing: { after: 140 },
            })
          );
        }
      } else if (slot.blockType === 'summary' && Array.isArray(d.bullets)) {
        for (const bullet of d.bullets) {
          children.push(
            new Paragraph({
              text: String(bullet),
              bullet: { level: 0 },
              spacing: { after: 60 },
            })
          );
        }
      } else if (
        slot.blockType === 'table' &&
        (Array.isArray(d.headers) || Array.isArray(d.columns)) &&
        Array.isArray(d.rows)
      ) {
        const rawCols = (Array.isArray(d.headers) ? d.headers : d.columns) as unknown[];
        const cols = rawCols.map((c) =>
          String(typeof c === 'object' && c ? ((c as { label?: unknown }).label ?? c) : c)
        );
        const headerRow = new TableRow({
          children: cols.map(
            (label) =>
              new TableCell({
                shading: { fill: '0F172A' },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: label, bold: true, color: 'FFFFFF' })],
                  }),
                ],
              })
          ),
        });
        const bodyRows = (d.rows as unknown[]).map(
          (row) =>
            new TableRow({
              children: cols.map((colKey, idx) => {
                const cellVal = Array.isArray(row)
                  ? row[idx]
                  : (row as Record<string, unknown>)?.[colKey];
                return new TableCell({
                  borders: {
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  },
                  children: [new Paragraph(String(cellVal ?? ''))],
                });
              }),
            })
        );
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [headerRow, ...bodyRows],
          })
        );
      } else if (visualPngs.has(slot.id)) {
        const png = visualPngs.get(slot.id)!;
        const captionText =
          (typeof d.title === 'string' && d.title) ||
          (typeof d.caption === 'string' && d.caption) ||
          slot.blockType;
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 140, after: 80 },
            children: [
              new ImageRun({
                data: png,
                transformation: { width: 560, height: 320 },
                type: 'png',
              }),
            ],
          })
        );
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: captionText, size: 18, color: '64748B' })],
            spacing: { after: 160 },
          })
        );
      } else {
        for (const line of summarizeBlockText(block)) {
          children.push(new Paragraph({ text: line, spacing: { after: 120 } }));
        }
      }
    }
  });

  if (hydrated.brand?.footerText) {
    children.push(
      new Paragraph({
        spacing: { before: 240 },
        children: [new TextRun({ text: hydrated.brand.footerText, size: 18, color: '64748B' })],
      })
    );
  }

  const doc = new Document({
    title: options.title || hydrated.brand?.name || 'Block Studio Report',
    creator: hydrated.brand?.name || 'Block Studio',
    sections: [{ children }],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
