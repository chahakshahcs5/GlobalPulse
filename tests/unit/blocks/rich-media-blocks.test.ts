import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import {
  BLOCK_SAMPLES,
  buildDataFormFields,
  buildSampleDataForTemplate,
  getCanonicalBlockTemplate,
  schemaForType,
  validateBlockData,
} from '@ai-news/block-studio';
import { exportStoryBlocks, exportTemplate } from '@ai-news/block-renderer';
import { BlockItem } from '@ai-news/blocks-ui';
import {
  StoryBlockSchema,
  getBlockDefinition,
  listBlockDefinitions,
  type StoryBlock,
} from '@ai-news/schemas';

const NEW_MEDIA_BLOCK_COUNTS: Record<string, number> = {
  bento_showcase: 3,
  hotspot_tour: 3,
  product_360: 3,
  xray_reveal: 3,
  audiogram_card: 3,
  video_ab_sync: 3,
  voice_dispatch: 3,
  code_cinema: 3,
  device_mockup: 3,
  social_post_card: 4,
  storyboard_comic: 3,
  brand_moodboard: 3,
  vector_scene: 3,
};

describe('Rich Multimedia Expansion Blocks (13 block types, 40 visual variants)', () => {
  it('registers all 13 media block types under the media category and validates every sample variant', () => {
    const mediaDefs = listBlockDefinitions().filter((d) => d.category === 'media');
    expect(mediaDefs.length).toBe(25);

    for (const [blockType, minVariants] of Object.entries(NEW_MEDIA_BLOCK_COUNTS)) {
      const def = getBlockDefinition(blockType);
      expect(def, `${blockType} missing from registry`).toBeDefined();
      expect(def?.category).toBe('media');

      const variants = BLOCK_SAMPLES[blockType] ?? [];
      expect(
        variants.length,
        `${blockType} should have >= ${minVariants} variants`
      ).toBeGreaterThanOrEqual(minVariants);

      for (const variant of variants) {
        const res = validateBlockData(blockType, variant.data);
        expect(res.ok, `${blockType}.${variant.id} failed schema validation`).toBe(true);
      }
    }
  });

  it('rejects XSS URL schemes and undersized payloads on the new media schemas', () => {
    const xssMockup = StoryBlockSchema.safeParse({
      id: 'bad_xss',
      blockType: 'device_mockup',
      sortOrder: 0,
      data: {
        deviceType: 'browser',
        screenImageUrl: 'javascript:alert(1)',
        altText: 'Bad screenshot',
      },
    });
    expect(xssMockup.success).toBe(false);

    const shortSpin = StoryBlockSchema.safeParse({
      id: 'bad_360',
      blockType: 'product_360',
      sortOrder: 0,
      data: {
        frames: [{ id: 'f0', imageUrl: 'https://picsum.photos/seed/a/400/300', angleDeg: 0 }],
      },
    });
    expect(shortSpin.success).toBe(false);

    const badColor = StoryBlockSchema.safeParse({
      id: 'bad_vec',
      blockType: 'vector_scene',
      sortOrder: 0,
      data: {
        primaryColor: 'url(https://evil.example/x)',
        layers: [
          { id: 'l1', label: 'A', depth: 1, shape: 'orb' },
          { id: 'l2', label: 'B', depth: 2, shape: 'hex' },
        ],
      },
    });
    expect(badColor.success).toBe(false);
  });

  it('renders distinct SSR markup for each variant across all 13 rich media blocks', () => {
    for (const blockType of Object.keys(NEW_MEDIA_BLOCK_COUNTS)) {
      const variants = BLOCK_SAMPLES[blockType] ?? [];
      const seenHtml = new Set<string>();
      for (const variant of variants) {
        const html = renderToStaticMarkup(
          React.createElement(BlockItem, {
            block: {
              id: `test_${blockType}_${variant.id}`,
              blockType,
              sortOrder: 0,
              data: variant.data,
            } as unknown as StoryBlock,
            theme: 'dark',
          })
        );
        expect(html.length).toBeGreaterThan(80);
        expect(html).not.toContain('<script');
        seenHtml.add(html);
      }
      expect(seenHtml.size, `${blockType} variants collided on SSR markup`).toBe(variants.length);
    }
  });

  it('builds Studio form metadata with UI hints for all 13 media block schemas', () => {
    for (const blockType of Object.keys(NEW_MEDIA_BLOCK_COUNTS)) {
      const schema = schemaForType(blockType);
      expect(schema).toBeDefined();
      const tree = buildDataFormFields(schema!, blockType);
      expect(tree.kind).toBe('object');
      expect((tree.fields ?? []).length).toBeGreaterThan(2);
    }
  });

  it('exports all 13 media blocks to standalone script-free dark and light HTML documents', async () => {
    const blocks: StoryBlock[] = Object.keys(NEW_MEDIA_BLOCK_COUNTS).map((blockType, idx) => ({
      id: `blk_${blockType}`,
      blockType,
      sortOrder: idx,
      data: BLOCK_SAMPLES[blockType][0].data,
    })) as unknown as StoryBlock[];

    for (const theme of ['dark', 'light'] as const) {
      const exported = await exportStoryBlocks(
        blocks,
        { width: 1120, theme },
        { format: 'html', theme }
      );
      const html = exported.buffer.toString('utf8');
      expect(html).not.toContain('<script');
      expect(html).toContain('Inside the High-Altitude Microgrid');
      expect(html).toContain('Edge AI Sensor Pod');
      expect(html).toContain('Streaming Structured Outputs Safely');
      expect(html).toContain('Helios Climate Labs');
      expect(html).toContain('Multi-Region Vector Rendering Fabric');
    }
  });

  it('exports the canonical saas_product_launch_kit and visual_investigation_media_deck templates to HTML, PNG, and PPTX', async () => {
    for (const templateId of [
      'saas_product_launch_kit',
      'visual_investigation_media_deck',
    ] as const) {
      const tpl = getCanonicalBlockTemplate(templateId);
      expect(tpl, `${templateId} missing from canonical templates`).toBeDefined();
      const data = buildSampleDataForTemplate(tpl!);

      const htmlOut = await exportTemplate(tpl!, data, { format: 'html' });
      expect(htmlOut.buffer.toString('utf8')).toContain('<!doctype html>');

      const pngOut = await exportTemplate(tpl!, data, { format: 'png' });
      expect(pngOut.buffer.subarray(0, 4).toString('hex')).toBe('89504e47');

      const pptxOut = await exportTemplate(tpl!, data, { format: 'pptx' });
      expect(pptxOut.buffer.subarray(0, 2).toString('ascii')).toBe('PK');
    }
  }, 60_000);
});
