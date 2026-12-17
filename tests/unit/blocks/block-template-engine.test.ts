import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  CANONICAL_BLOCK_TEMPLATES,
  buildSampleDataForTemplate,
  getCanonicalBlockTemplate,
  hydrateTemplate,
  validateBlockTemplate,
} from '@ai-news/block-studio';
import { BlockItem } from '@ai-news/blocks-ui';
import { createDatabaseService } from '@ai-news/database';
import { BlockTemplateService } from '@ai-news/stories';
import type { BlockTemplateCreateInput } from '@ai-news/schemas';

describe('Phase 1: Block Template Engine, Bindings & Validation', () => {
  it('validates and hydrates every canonical template preset cleanly', () => {
    expect(CANONICAL_BLOCK_TEMPLATES.length).toBeGreaterThanOrEqual(8);

    for (const template of CANONICAL_BLOCK_TEMPLATES) {
      const validation = validateBlockTemplate(template);
      expect(
        validation.ok,
        `Template "${template.id}" failed validation: ${JSON.stringify(validation.issues)}`
      ).toBe(true);

      const sampleData = buildSampleDataForTemplate(template);
      const hydrated = hydrateTemplate(template, sampleData);
      expect(
        hydrated.ok,
        `Template "${template.id}" failed hydration: ${JSON.stringify(hydrated.issues)}`
      ).toBe(true);
      expect(hydrated.blocks.length).toBeGreaterThan(0);

      for (const block of hydrated.blocks) {
        const html = renderToStaticMarkup(
          React.createElement(BlockItem, {
            block,
            theme: hydrated.canvas.theme,
            storyId: `tpl_${template.id}`,
          })
        );
        expect(html.length).toBeGreaterThan(0);
      }
    }
  });

  it('splits multi-slide carousels into ordered slides using pageBreakAfter', () => {
    const carousel = getCanonicalBlockTemplate('carousel_5_slide');
    expect(carousel).toBeDefined();

    const sampleData = buildSampleDataForTemplate(carousel!);
    const hydrated = hydrateTemplate(carousel!, sampleData);
    expect(hydrated.ok).toBe(true);
    expect(hydrated.slides).toHaveLength(5);
    expect(hydrated.slides.map((s) => s.blocks[0].blockType)).toEqual([
      'heading',
      'statistic',
      'chart',
      'summary',
      'quote',
    ]);
  });

  it('preserves native types for exact placeholders, interpolates inline strings, and supports fallbacks', () => {
    const template: BlockTemplateCreateInput = {
      name: 'Typed Placeholder Test',
      category: 'explainer',
      canvas: {
        preset: 'auto',
        width: 1000,
        height: null,
        padding: 32,
        gap: 16,
        theme: 'dark',
        layout: 'stack',
        columns: 1,
        deviceScaleFactor: 2,
        brand: {
          name: '{{org.name | Default Org}}',
        },
      },
      variables: [
        { key: 'title', label: 'Title', type: 'string', required: true },
        { key: 'bullets', label: 'Bullets', type: 'array', required: true },
        { key: 'score', label: 'Score', type: 'number', required: false, defaultValue: 9 },
      ],
      blocks: [
        {
          id: 'h1',
          blockType: 'heading',
          sortOrder: 0,
          payload: {
            data: {
              level: 1,
              style: 'plain',
              text: '{{title}} ({{org.year | 2026}})',
              subtext: 'Score: {{score}} — {{subtitle | No subtitle provided}}',
            },
          },
        },
        {
          id: 'sum',
          blockType: 'summary',
          sortOrder: 1,
          payload: {
            data: {
              layout: 'card',
              headline: 'Key Facts',
              bulletPoints: '{{bullets}}',
              sentiment: 'positive',
            },
          },
        },
      ],
    };

    const hydrated = hydrateTemplate(template, {
      title: 'Pipeline Metrics',
      bullets: ['Fast renders', 'Typed schemas'],
      org: { name: 'Acme Visuals' },
    });

    expect(hydrated.ok).toBe(true);
    expect(hydrated.brand?.name).toBe('Acme Visuals');
    const headingData = hydrated.blocks[0].data as { text: string; subtext?: string };
    expect(headingData.text).toBe('Pipeline Metrics (2026)');
    expect(headingData.subtext).toBe('Score: 9 — No subtitle provided');

    const summaryData = hydrated.blocks[1].data as { bulletPoints: string[] };
    expect(Array.isArray(summaryData.bulletPoints)).toBe(true);
    expect(summaryData.bulletPoints).toEqual(['Fast renders', 'Typed schemas']);
  });

  it('applies explicit slot bindings with transforms and evaluates slot conditions', () => {
    const template: BlockTemplateCreateInput = {
      name: 'Bindings & Conditions',
      category: 'report',
      canvas: {
        preset: 'a4_portrait',
        width: 794,
        height: null,
        padding: 32,
        gap: 16,
        theme: 'light',
        layout: 'stack',
        columns: 1,
        deviceScaleFactor: 2,
      },
      variables: [
        { key: 'heading', label: 'Heading', type: 'string', required: true },
        { key: 'revenue', label: 'Revenue', type: 'number', required: true },
        { key: 'publishedAt', label: 'Date', type: 'string', required: true },
        { key: 'notes', label: 'Notes', type: 'array', required: false },
        {
          key: 'includeWarning',
          label: 'Include Warning',
          type: 'boolean',
          required: false,
          defaultValue: false,
        },
      ],
      blocks: [
        {
          id: 'head',
          blockType: 'heading',
          sortOrder: 0,
          payload: { data: { level: 1, style: 'plain', text: 'placeholder' } },
          bindings: [
            { targetPath: 'data.text', sourceKey: 'heading', transform: 'uppercase' },
            { targetPath: 'data.subtext', sourceKey: 'publishedAt', transform: 'date' },
          ],
        },
        {
          id: 'stat',
          blockType: 'statistic',
          sortOrder: 1,
          payload: { data: { layout: 'card', value: '0', label: 'Annual Revenue' } },
          bindings: [{ targetPath: 'data.value', sourceKey: 'revenue', transform: 'currency' }],
        },
        {
          id: 'para',
          blockType: 'paragraph',
          sortOrder: 2,
          payload: { data: { layout: 'body', text: 'placeholder', format: 'markdown' } },
          bindings: [
            { targetPath: 'data.text', sourceKey: 'notes', transform: 'markdown_bullets' },
          ],
        },
        {
          id: 'optional_warn',
          blockType: 'callout',
          sortOrder: 3,
          condition: { variable: 'includeWarning', truthy: true },
          payload: { data: { style: 'warning', title: 'Notice', text: 'Provisional figures' } },
        },
      ],
    };

    const hydratedWithoutWarning = hydrateTemplate(template, {
      heading: '  quarterly digest  ',
      revenue: 125000,
      publishedAt: '2026-12-17T10:00:00.000Z',
      notes: ['First point', 'Second point'],
      includeWarning: false,
    });

    expect(hydratedWithoutWarning.ok).toBe(true);
    expect(hydratedWithoutWarning.blocks).toHaveLength(3);
    expect((hydratedWithoutWarning.blocks[0].data as { text: string; subtext: string }).text).toBe(
      '  QUARTERLY DIGEST  '
    );
    expect(
      (hydratedWithoutWarning.blocks[0].data as { text: string; subtext: string }).subtext
    ).toBe('2026-12-17');
    expect((hydratedWithoutWarning.blocks[1].data as { value: string }).value).toBe('$125,000');
    expect((hydratedWithoutWarning.blocks[2].data as { text: string }).text).toBe(
      '- First point\n- Second point'
    );

    const hydratedWithWarning = hydrateTemplate(template, {
      heading: 'quarterly digest',
      revenue: 125000,
      publishedAt: '2026-12-17',
      notes: ['First point'],
      includeWarning: true,
    });
    expect(hydratedWithWarning.ok).toBe(true);
    expect(hydratedWithWarning.blocks).toHaveLength(4);
  });

  it('rejects missing required variables, invalid variable types, unknown blocks, and duplicate slot ids', () => {
    const unknownBlockValidation = validateBlockTemplate({
      name: 'Invalid Block',
      category: 'custom',
      canvas: {
        preset: 'auto',
        width: 800,
        height: null,
        padding: 24,
        gap: 16,
        theme: 'dark',
        layout: 'stack',
        columns: 1,
        deviceScaleFactor: 1,
      },
      variables: [],
      blocks: [
        {
          id: 'bad',
          blockType: 'nonexistent_block',
          sortOrder: 0,
          payload: { data: {} },
        },
      ],
    });
    expect(unknownBlockValidation.ok).toBe(false);
    expect(
      unknownBlockValidation.issues.some((i) => i.message.includes('Unknown block type'))
    ).toBe(true);

    const duplicateSlotValidation = validateBlockTemplate({
      name: 'Dup Slots',
      category: 'custom',
      canvas: {
        preset: 'auto',
        width: 800,
        height: null,
        padding: 24,
        gap: 16,
        theme: 'dark',
        layout: 'stack',
        columns: 1,
        deviceScaleFactor: 1,
      },
      variables: [],
      blocks: [
        {
          id: 'dup',
          blockType: 'heading',
          sortOrder: 0,
          payload: { data: { level: 1, text: 'A' } },
        },
        {
          id: 'dup',
          blockType: 'heading',
          sortOrder: 1,
          payload: { data: { level: 2, text: 'B' } },
        },
      ],
    });
    expect(duplicateSlotValidation.ok).toBe(false);
    expect(
      duplicateSlotValidation.issues.some((i) => i.message.includes('Duplicate block slot'))
    ).toBe(true);

    const explainer = getCanonicalBlockTemplate('explainer_architecture')!;
    const missingReq = hydrateTemplate(explainer, {
      title: 'Valid title',
      diagramDefinition: 'not-valid',
      // missing required `takeaways`
    });
    expect(missingReq.ok).toBe(false);
    expect(missingReq.issues.some((i) => i.path === 'data.takeaways')).toBe(true);
  });

  describe('BlockTemplateService CRUD & multi-tenant isolation', () => {
    let service: BlockTemplateService;

    beforeEach(() => {
      const db = createDatabaseService({ memory: true });
      service = new BlockTemplateService(db);
    });

    it('creates, lists, updates, hydrates, and deletes custom templates while protecting built-ins', async () => {
      const created = await service.create(
        {
          name: 'Org Explainer Card',
          description: 'Private org explainer',
          category: 'explainer',
          shared: false,
          version: 1,
          canvas: {
            preset: 'og_image',
            width: 1200,
            height: 630,
            padding: 36,
            gap: 16,
            theme: 'dark',
            layout: 'stack',
            columns: 1,
            deviceScaleFactor: 2,
          },
          variables: [
            {
              key: 'headline',
              label: 'Headline',
              type: 'string',
              required: true,
              example: 'Hello',
            },
          ],
          blocks: [
            {
              id: 'h',
              blockType: 'heading',
              sortOrder: 0,
              payload: { data: { level: 1, style: 'plain', text: '{{headline}}' } },
            },
          ],
        },
        { organizationId: 'org_alpha', authorId: 'usr_1' }
      );

      expect(created.id).toMatch(/^tpl_/);
      expect(created.slug).toBe('org-explainer-card');

      const alphaList = await service.list(undefined, { organizationId: 'org_alpha' });
      expect(alphaList.some((t) => t.id === created.id)).toBe(true);
      expect(alphaList.some((t) => t.id === 'explainer_architecture')).toBe(true);

      const betaList = await service.list(undefined, { organizationId: 'org_beta' });
      expect(betaList.some((t) => t.id === created.id)).toBe(false);

      const updated = await service.update(
        created.id,
        { name: 'Org Explainer Card v2' },
        { organizationId: 'org_alpha' }
      );
      expect(updated?.version).toBe(2);
      expect(updated?.name).toBe('Org Explainer Card v2');

      const hydrated = await service.hydrate(
        created.slug,
        { headline: 'Live Production Render' },
        undefined,
        { organizationId: 'org_alpha' }
      );
      expect(hydrated.ok).toBe(true);
      expect((hydrated.blocks[0].data as { text: string }).text).toBe('Live Production Render');

      await expect(
        service.delete('explainer_architecture', { organizationId: 'org_alpha' })
      ).rejects.toThrow();

      const deleted = await service.delete(created.id, { organizationId: 'org_alpha' });
      expect(deleted).toBe(true);
      expect(await service.get(created.id, { organizationId: 'org_alpha' })).toBeNull();
    });
  });
});
