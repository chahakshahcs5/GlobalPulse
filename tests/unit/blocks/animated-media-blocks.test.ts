import { describe, it, expect } from 'vitest';
import {
  BLOCK_SAMPLES,
  buildSampleDataForTemplate,
  getCanonicalBlockTemplate,
  validateBlockData,
} from '@ai-news/block-studio';
import { exportStoryBlocks, exportTemplate, isFfmpegAvailable } from '@ai-news/block-renderer';
import { StoryBlockSchema, getBlockDefinition, type StoryBlock } from '@ai-news/schemas';

describe('Non-Map Animated Blocks & Variants (9 block types, 28+ visual variants)', () => {
  it('registers all 9 non-map animated/immersive blocks under immersive category with rich variants', () => {
    const expectedCounts: Record<string, number> = {
      bar_chart_race: 3,
      kinetic_metrics: 3,
      kinetic_typography: 4,
      animated_process: 3,
      animated_comparison: 3,
      live_pulse_feed: 3,
      countdown_milestone: 3,
      card_flip_deck: 3,
      orbital_constellation: 3,
      motion_chart: 9,
    };

    for (const [blockType, minCount] of Object.entries(expectedCounts)) {
      const def = getBlockDefinition(blockType);
      expect(def, `${blockType} missing from registry`).toBeDefined();
      expect(def?.category).toBe('immersive');

      const variants = BLOCK_SAMPLES[blockType] ?? [];
      expect(variants.length, `${blockType} variants count`).toBeGreaterThanOrEqual(minCount);

      for (const variant of variants) {
        const res = validateBlockData(blockType, variant.data);
        expect(res.ok, `${blockType}.${variant.id} failed schema validation`).toBe(true);
      }
    }
  });

  it('rejects malformed payloads on animated block schemas', () => {
    const badRace = StoryBlockSchema.safeParse({
      id: 'bad_race',
      blockType: 'bar_chart_race',
      sortOrder: 0,
      data: {
        frames: [{ period: '2026', bars: [{ id: 'a', label: 'A', value: 10 }] }],
      },
    });
    expect(badRace.success).toBe(false);

    const badConstellation = StoryBlockSchema.safeParse({
      id: 'bad_orb',
      blockType: 'orbital_constellation',
      sortOrder: 0,
      data: {
        centerLabel: 'Hub',
        // Requires at least 3 satellite nodes
        nodes: [{ id: 'n1', label: 'One', metric: '1' }],
      },
    });
    expect(badConstellation.success).toBe(false);
  });

  it('renders standalone script-free animated HTML for all 9 new animated blocks in light and dark themes', async () => {
    const blocks: StoryBlock[] = [
      {
        id: 'b_race',
        blockType: 'bar_chart_race',
        sortOrder: 0,
        data: BLOCK_SAMPLES.bar_chart_race[0].data,
      },
      {
        id: 'b_metrics',
        blockType: 'kinetic_metrics',
        sortOrder: 1,
        data: BLOCK_SAMPLES.kinetic_metrics[1].data,
      },
      {
        id: 'b_type',
        blockType: 'kinetic_typography',
        sortOrder: 2,
        data: BLOCK_SAMPLES.kinetic_typography[0].data,
      },
      {
        id: 'b_proc',
        blockType: 'animated_process',
        sortOrder: 3,
        data: BLOCK_SAMPLES.animated_process[0].data,
      },
      {
        id: 'b_cmp',
        blockType: 'animated_comparison',
        sortOrder: 4,
        data: BLOCK_SAMPLES.animated_comparison[0].data,
      },
      {
        id: 'b_pulse',
        blockType: 'live_pulse_feed',
        sortOrder: 5,
        data: BLOCK_SAMPLES.live_pulse_feed[0].data,
      },
      {
        id: 'b_count',
        blockType: 'countdown_milestone',
        sortOrder: 6,
        data: BLOCK_SAMPLES.countdown_milestone[0].data,
      },
      {
        id: 'b_flip',
        blockType: 'card_flip_deck',
        sortOrder: 7,
        data: BLOCK_SAMPLES.card_flip_deck[0].data,
      },
      {
        id: 'b_orbit',
        blockType: 'orbital_constellation',
        sortOrder: 8,
        data: BLOCK_SAMPLES.orbital_constellation[0].data,
      },
    ] as unknown as StoryBlock[];

    for (const theme of ['dark', 'light'] as const) {
      const exported = await exportStoryBlocks(
        blocks,
        { width: 1080, theme },
        { format: 'html', theme }
      );
      const html = exported.buffer.toString('utf8');
      expect(html).not.toContain('<script');
      expect(html).toContain('@keyframes gpRaceShine');
      expect(html).toContain('@keyframes gpMetricFadeUp');
      expect(html).toContain('@keyframes gpHighlightSweep');
      expect(html).toContain('@keyframes gpDashFlow');
      expect(html).toContain('@keyframes gpDuelGlint');
      expect(html).toContain('@keyframes gpMarqueeScroll');
      expect(html).toContain('@keyframes gpBarShimmer');
      expect(html).toContain('preserve-3d');
      expect(html).toContain('@keyframes gpRadarSweep');
    }
  });

  it('exports the canonical animated_keynote_brief template to HTML, PNG, PPTX, and animated GIF', async () => {
    const tpl = getCanonicalBlockTemplate('animated_keynote_brief');
    expect(tpl).toBeDefined();
    const data = buildSampleDataForTemplate(tpl!);

    const htmlOut = await exportTemplate(tpl!, data, { format: 'html' });
    expect(htmlOut.buffer.toString('utf8')).toContain('Visual Engagement Index');

    const pngOut = await exportTemplate(tpl!, data, { format: 'png' });
    expect(pngOut.buffer.subarray(0, 4).toString('hex')).toBe('89504e47');

    const pptxOut = await exportTemplate(tpl!, data, { format: 'pptx' });
    expect(pptxOut.buffer.subarray(0, 2).toString('ascii')).toBe('PK');

    if (isFfmpegAvailable()) {
      const gifOut = await exportTemplate(tpl!, data, {
        format: 'gif',
        fps: 6,
        durationMs: 1200,
      });
      expect(gifOut.buffer.subarray(0, 3).toString('ascii')).toBe('GIF');
    }
  }, 60_000);
});
