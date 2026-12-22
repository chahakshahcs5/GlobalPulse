import type { BlockTemplate } from '@ai-news/schemas';

const PRESET_TIMESTAMP = '2026-01-01T00:00:00.000Z';

/**
 * Production-ready, schema-validated multi-block templates covering every major
 * usage pattern: explainer graphics, social cards, multi-slide carousels,
 * executive PDF reports, product comparisons, newsletters, technical specs,
 * and vertical video frames.
 */
export const CANONICAL_BLOCK_TEMPLATES: BlockTemplate[] = [
  {
    id: 'explainer_architecture',
    slug: 'explainer-architecture',
    name: 'Explainer Graphic — Architecture & Metrics',
    description:
      'Generate crisp explainer images combining a headline, key takeaways, a Mermaid system diagram, and a highlight metric for docs, blogs, or social uploads.',
    category: 'explainer',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'auto',
      width: 1200,
      height: null,
      padding: 48,
      gap: 24,
      theme: 'dark',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'gradient',
        value: 'linear-gradient(135deg, #090d1a 0%, #111b33 55%, #0b1325 100%)',
      },
      brand: {
        name: '{{brandName | Engineering Brief}}',
        accentColor: '#3b82f6',
        headerText: '{{badge | SYSTEM EXPLAINER}}',
        footerText: '{{footerNote | Generated with GlobalPulse Block Studio}}',
      },
    },
    variables: [
      {
        key: 'brandName',
        label: 'Brand / Series Name',
        type: 'string',
        required: false,
        defaultValue: 'Engineering Brief',
        example: 'CloudInfra Visuals',
      },
      {
        key: 'badge',
        label: 'Header Badge',
        type: 'string',
        required: false,
        defaultValue: 'SYSTEM EXPLAINER',
      },
      {
        key: 'title',
        label: 'Main Title',
        type: 'string',
        required: true,
        example: 'How Event-Driven Image Pipelines Scale to 10k Renders/Min',
      },
      {
        key: 'subtitle',
        label: 'Subtitle',
        type: 'string',
        required: false,
        defaultValue: 'From structured JSON payloads to deterministic PNG and PDF assets.',
      },
      {
        key: 'diagramTitle',
        label: 'Diagram Title',
        type: 'string',
        required: false,
        defaultValue: 'Rendering Pipeline Flow',
      },
      {
        key: 'diagramDefinition',
        label: 'Mermaid Diagram Syntax',
        type: 'string',
        required: true,
        example:
          'flowchart LR\n  A[App JSON Data] --> B[Template Hydrator]\n  B --> C[Block Renderer]\n  C --> D[PNG / PDF Export]\n  D --> E[Object Storage Upload]',
      },
      {
        key: 'diagramCaption',
        label: 'Diagram Caption',
        type: 'string',
        required: false,
        defaultValue: 'Schema validation runs before any asset is rendered or uploaded.',
      },
      {
        key: 'takeaways',
        label: 'Key Takeaways',
        type: 'array',
        required: true,
        example: [
          'Single JSON template powers HTML, PNG, WebP, SVG, and PDF outputs.',
          'Zod schema validation guarantees zero broken renders in production.',
          'Deterministic 2x retina scaling produces sharp social and doc visuals.',
        ],
      },
      {
        key: 'calloutText',
        label: 'Bottom Note',
        type: 'string',
        required: false,
        defaultValue:
          'Tip: Pass ?format=png&delivery=upload to store and receive a CDN URL in one request.',
      },
      {
        key: 'footerNote',
        label: 'Footer Attribution',
        type: 'string',
        required: false,
        defaultValue: 'Generated with GlobalPulse Block Studio',
      },
    ],
    blocks: [
      {
        id: 'header',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'plain',
            text: '{{title}}',
            subtext: '{{subtitle}}',
          },
        },
      },
      {
        id: 'diagram',
        blockType: 'diagram',
        sortOrder: 1,
        payload: {
          data: {
            title: '{{diagramTitle}}',
            format: 'mermaid',
            definition: '{{diagramDefinition}}',
            caption: '{{diagramCaption}}',
          },
        },
      },
      {
        id: 'summary',
        blockType: 'summary',
        sortOrder: 2,
        payload: {
          data: {
            layout: 'grid',
            headline: 'Why teams use this workflow',
            bulletPoints: '{{takeaways}}',
            sentiment: 'positive',
          },
        },
      },
      {
        id: 'note',
        blockType: 'callout',
        sortOrder: 3,
        condition: { variable: 'calloutText', truthy: true },
        payload: {
          data: {
            style: 'tip',
            title: 'Automation Ready',
            text: '{{calloutText}}',
          },
        },
      },
    ],
  },

  {
    id: 'social_og_card',
    slug: 'social-og-card',
    name: 'Open Graph / Social Preview Card (1200×630)',
    description:
      'Fixed 1200×630 landscape social preview card combining a bold headline and headline KPI statistic for link previews, X/Twitter, and LinkedIn.',
    category: 'social',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'og_image',
      width: 1200,
      height: 630,
      padding: 44,
      gap: 20,
      theme: 'dark',
      layout: 'grid',
      columns: 3,
      deviceScaleFactor: 2,
      background: {
        type: 'gradient',
        value: 'linear-gradient(135deg, #0b1120 0%, #172554 100%)',
      },
      brand: {
        name: '{{publisher | GlobalPulse}}',
        accentColor: '#38bdf8',
        headerText: '{{categoryLabel | DATA DISPATCH}}',
        footerText: '{{domain | globalpulse.news}}',
      },
    },
    variables: [
      {
        key: 'publisher',
        label: 'Publisher Name',
        type: 'string',
        required: false,
        defaultValue: 'GlobalPulse',
      },
      {
        key: 'categoryLabel',
        label: 'Category Tag',
        type: 'string',
        required: false,
        defaultValue: 'DATA DISPATCH',
      },
      {
        key: 'domain',
        label: 'Domain / Handle',
        type: 'string',
        required: false,
        defaultValue: 'globalpulse.news',
      },
      {
        key: 'headline',
        label: 'Card Headline',
        type: 'string',
        required: true,
        example: 'Grid Battery Storage Costs Fell 38% Across Regional Markets',
      },
      {
        key: 'subheadline',
        label: 'Subheadline',
        type: 'string',
        required: false,
        defaultValue: 'Verified utility filings across 14 regional operators in 2026.',
      },
      {
        key: 'metricValue',
        label: 'Headline Metric',
        type: 'string',
        required: true,
        example: '38%',
      },
      {
        key: 'metricLabel',
        label: 'Metric Label',
        type: 'string',
        required: true,
        example: 'YoY Cost Reduction',
      },
      {
        key: 'metricDelta',
        label: 'Trend Delta',
        type: 'string',
        required: false,
        defaultValue: '-14.2 $/kWh vs 2025',
      },
    ],
    blocks: [
      {
        id: 'card_heading',
        blockType: 'heading',
        sortOrder: 0,
        colSpan: 2,
        payload: {
          data: {
            level: 1,
            style: 'plain',
            text: '{{headline}}',
            subtext: '{{subheadline}}',
          },
        },
      },
      {
        id: 'card_stat',
        blockType: 'statistic',
        sortOrder: 1,
        colSpan: 1,
        payload: {
          data: {
            layout: 'card',
            value: '{{metricValue}}',
            label: '{{metricLabel}}',
            trend: 'down',
            trendValue: '{{metricDelta}}',
          },
        },
      },
    ],
  },

  {
    id: 'carousel_5_slide',
    slug: 'carousel-5-slide',
    name: 'Multi-Slide Social Carousel (1080×1350)',
    description:
      '5-slide portrait carousel (1080×1350) designed for LinkedIn & Instagram. Exports as a 5-page PDF or 5 separate PNG slides via page breaks.',
    category: 'carousel',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'portrait_1080x1350',
      width: 1080,
      height: 1350,
      padding: 56,
      gap: 28,
      theme: 'dark',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'gradient',
        value: 'linear-gradient(160deg, #090d16 0%, #0f172a 65%, #1e1b4b 100%)',
      },
      brand: {
        name: '{{authorHandle | @globalpulse}}',
        accentColor: '#818cf8',
        headerText: '{{seriesTag | CAROUSEL BRIEFING}}',
        footerText: '{{ctaFooter | Save & share for later}}',
      },
    },
    variables: [
      {
        key: 'authorHandle',
        label: 'Brand / Handle',
        type: 'string',
        required: false,
        defaultValue: '@globalpulse',
      },
      {
        key: 'seriesTag',
        label: 'Series Label',
        type: 'string',
        required: false,
        defaultValue: 'CAROUSEL BRIEFING',
      },
      {
        key: 'ctaFooter',
        label: 'Footer CTA',
        type: 'string',
        required: false,
        defaultValue: 'Save & share for later',
      },
      {
        key: 'hookTitle',
        label: 'Slide 1 Hook Title',
        type: 'string',
        required: true,
        example: 'Why 80% of Data Pipelines Fail Silently',
      },
      {
        key: 'hookSubtitle',
        label: 'Slide 1 Subtitle',
        type: 'string',
        required: false,
        defaultValue: 'And the 3-step schema pattern that eliminates silent drift.',
      },
      {
        key: 'statValue',
        label: 'Slide 2 Big Number',
        type: 'string',
        required: true,
        example: '4.6x',
      },
      {
        key: 'statLabel',
        label: 'Slide 2 Metric Label',
        type: 'string',
        required: true,
        example: 'Faster incident detection with schema gates',
      },
      {
        key: 'chartTitle',
        label: 'Slide 3 Chart Title',
        type: 'string',
        required: false,
        defaultValue: 'Weekly Failure Rate (%)',
      },
      {
        key: 'chartValues',
        label: 'Slide 3 Chart Rows',
        type: 'array',
        required: true,
        example: [
          { week: 'W1', rate: 14.2 },
          { week: 'W2', rate: 9.8 },
          { week: 'W3', rate: 4.1 },
          { week: 'W4', rate: 1.4 },
        ],
      },
      {
        key: 'keyPoints',
        label: 'Slide 4 Summary Points',
        type: 'array',
        required: true,
        example: [
          'Validate payloads at the boundary before rendering.',
          'Version your block templates alongside application code.',
          'Automate PNG and PDF asset generation in CI or workers.',
        ],
      },
      {
        key: 'closingQuote',
        label: 'Slide 5 Closing Takeaway',
        type: 'string',
        required: true,
        example:
          'Good visual systems turn raw telemetry into decisions anyone can read in five seconds.',
      },
      {
        key: 'quoteAuthor',
        label: 'Quote Attribution',
        type: 'string',
        required: false,
        defaultValue: 'Platform Architecture Team',
      },
    ],
    blocks: [
      {
        id: 'slide_1_hook',
        blockType: 'heading',
        sortOrder: 0,
        pageBreakAfter: true,
        payload: {
          data: {
            level: 1,
            style: 'boxed',
            text: '{{hookTitle}}',
            subtext: '{{hookSubtitle}}',
          },
        },
      },
      {
        id: 'slide_2_stat',
        blockType: 'statistic',
        sortOrder: 1,
        pageBreakAfter: true,
        payload: {
          data: {
            layout: 'card',
            value: '{{statValue}}',
            label: '{{statLabel}}',
            trend: 'up',
            trendValue: '+360% reliability',
          },
        },
      },
      {
        id: 'slide_3_chart',
        blockType: 'chart',
        sortOrder: 2,
        pageBreakAfter: true,
        payload: {
          data: {
            chartType: 'bar',
            title: '{{chartTitle}}',
            xAxis: { key: 'week', label: 'Week' },
            yAxis: { label: 'Failure Rate', unit: '%' },
            series: [{ name: 'Failure Rate', key: 'rate' }],
            values: '{{chartValues}}',
          },
        },
      },
      {
        id: 'slide_4_steps',
        blockType: 'summary',
        sortOrder: 3,
        pageBreakAfter: true,
        payload: {
          data: {
            layout: 'numbered',
            headline: '3 Patterns That Work',
            bulletPoints: '{{keyPoints}}',
            sentiment: 'positive',
          },
        },
      },
      {
        id: 'slide_5_cta',
        blockType: 'quote',
        sortOrder: 4,
        payload: {
          data: {
            layout: 'pull',
            quote: '{{closingQuote}}',
            attribution: '{{quoteAuthor}}',
          },
        },
      },
    ],
  },

  {
    id: 'executive_kpi_report',
    slug: 'executive-kpi-report',
    name: 'Executive Analytics Report (A4 PDF)',
    description:
      'Print-ready A4 portrait report with executive summary, trend chart, structured data table, and methodology callout.',
    category: 'report',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'a4_portrait',
      width: 794,
      height: null,
      padding: 40,
      gap: 20,
      theme: 'light',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'solid',
        value: '#ffffff',
      },
      brand: {
        name: '{{orgName | Enterprise Intelligence}}',
        accentColor: '#2563eb',
        headerText: '{{reportPeriod | Q4 2026 PERFORMANCE AUDIT}}',
        footerText: '{{confidentiality | Confidential — Generated by Block Studio}}',
      },
    },
    variables: [
      {
        key: 'orgName',
        label: 'Organization Name',
        type: 'string',
        required: false,
        defaultValue: 'Enterprise Intelligence',
      },
      {
        key: 'reportPeriod',
        label: 'Report Period',
        type: 'string',
        required: false,
        defaultValue: 'Q4 2026 PERFORMANCE AUDIT',
      },
      {
        key: 'confidentiality',
        label: 'Footer Note',
        type: 'string',
        required: false,
        defaultValue: 'Generated by Block Studio',
      },
      {
        key: 'reportTitle',
        label: 'Report Title',
        type: 'string',
        required: true,
        example: 'Quarterly Platform Throughput & Reliability Report',
      },
      {
        key: 'reportSubtitle',
        label: 'Report Subtitle',
        type: 'string',
        required: false,
        defaultValue: 'Automated export compiled from live production metrics.',
      },
      {
        key: 'highlights',
        label: 'Executive Bullet Points',
        type: 'array',
        required: true,
        example: [
          'Peak throughput increased 34% quarter-over-quarter with zero SLA breaches.',
          'Median render latency dropped from 410ms to 185ms after cache warming.',
          'Automated schema verification blocked 19 malformed template payloads.',
        ],
      },
      {
        key: 'trendValues',
        label: 'Monthly Trend Data',
        type: 'array',
        required: true,
        example: [
          { month: 'Oct', rendered: 12400 },
          { month: 'Nov', rendered: 15900 },
          { month: 'Dec', rendered: 19800 },
        ],
      },
      {
        key: 'tableRows',
        label: 'Breakdown Rows',
        type: 'array',
        required: true,
        example: [
          ['PNG Explainers', '28,400', '175ms', '99.98%'],
          ['A4 PDF Reports', '11,200', '320ms', '99.95%'],
          ['Email Digests', '8,500', '18ms', '100%'],
        ],
      },
      {
        key: 'methodologyNote',
        label: 'Methodology Note',
        type: 'string',
        required: false,
        defaultValue:
          'All measurements reflect p50 end-to-end latency including payload validation and asset serialization.',
      },
    ],
    blocks: [
      {
        id: 'report_title',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'underlined',
            text: '{{reportTitle}}',
            subtext: '{{reportSubtitle}}',
          },
        },
      },
      {
        id: 'report_summary',
        blockType: 'summary',
        sortOrder: 1,
        payload: {
          data: {
            layout: 'card',
            headline: 'Executive Highlights',
            bulletPoints: '{{highlights}}',
            sentiment: 'positive',
          },
        },
      },
      {
        id: 'report_chart',
        blockType: 'chart',
        sortOrder: 2,
        payload: {
          data: {
            chartType: 'line',
            title: 'Monthly Assets Generated',
            xAxis: { key: 'month', label: 'Month', type: 'time' },
            yAxis: { label: 'Assets', unit: 'renders' },
            series: [{ name: 'Assets Rendered', key: 'rendered' }],
            values: '{{trendValues}}',
          },
        },
      },
      {
        id: 'report_table',
        blockType: 'table',
        sortOrder: 3,
        payload: {
          data: {
            layout: 'striped',
            title: 'Format Breakdown',
            headers: ['Output Format', 'Volume', 'Median Latency', 'Success Rate'],
            rows: '{{tableRows}}',
            sortable: false,
            filterable: false,
            searchable: false,
            downloadable: false,
          },
        },
      },
      {
        id: 'report_methodology',
        blockType: 'callout',
        sortOrder: 4,
        payload: {
          data: {
            style: 'info',
            title: 'Methodology',
            text: '{{methodologyNote}}',
          },
        },
      },
    ],
  },

  {
    id: 'comparison_vs_card',
    slug: 'comparison-vs-card',
    name: 'Side-by-Side Comparison Graphic',
    description:
      'Marketing & explainer comparison card contrasting Option A vs Option B with scored criteria and a closing verdict.',
    category: 'marketing',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'auto',
      width: 1200,
      height: null,
      padding: 44,
      gap: 24,
      theme: 'dark',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'solid',
        value: '#0b1020',
      },
      brand: {
        name: '{{brandName | Product Architecture}}',
        accentColor: '#10b981',
        headerText: 'COMPARISON MATRIX',
      },
    },
    variables: [
      {
        key: 'brandName',
        label: 'Brand Name',
        type: 'string',
        required: false,
        defaultValue: 'Product Architecture',
      },
      {
        key: 'title',
        label: 'Comparison Title',
        type: 'string',
        required: true,
        example: 'Ad-Hoc HTML Scripts vs Block Studio Engine',
      },
      {
        key: 'subtitle',
        label: 'Subtitle',
        type: 'string',
        required: false,
        defaultValue: 'Evaluating maintainability, visual fidelity, and multi-format exports.',
      },
      {
        key: 'optionAName',
        label: 'Option A Name',
        type: 'string',
        required: true,
        example: 'Custom HTML Templates',
      },
      {
        key: 'optionAPoints',
        label: 'Option A Points',
        type: 'array',
        required: true,
        example: [
          'Duplicates CSS across every consuming project',
          'No runtime payload validation before rendering',
          'Manual Playwright boilerplate per service',
        ],
      },
      {
        key: 'optionAScore',
        label: 'Option A Score',
        type: 'number',
        required: false,
        defaultValue: 4,
      },
      {
        key: 'optionBName',
        label: 'Option B Name',
        type: 'string',
        required: true,
        example: 'Block Studio Platform',
      },
      {
        key: 'optionBPoints',
        label: 'Option B Points',
        type: 'array',
        required: true,
        example: [
          '55+ schema-validated blocks shared across all apps',
          'One API call exports HTML, Email, PNG, SVG, or PDF',
          'Live visual template editor with variable bindings',
        ],
      },
      {
        key: 'optionBScore',
        label: 'Option B Score',
        type: 'number',
        required: false,
        defaultValue: 9.5,
      },
      {
        key: 'verdict',
        label: 'Verdict',
        type: 'string',
        required: false,
        defaultValue:
          'Centralizing templates into Block Studio eliminates duplicated rendering pipelines.',
      },
    ],
    blocks: [
      {
        id: 'cmp_heading',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'plain',
            text: '{{title}}',
            subtext: '{{subtitle}}',
          },
        },
      },
      {
        id: 'cmp_body',
        blockType: 'comparison',
        sortOrder: 1,
        payload: {
          data: {
            layout: 'split',
            title: 'Head-to-Head Evaluation',
            subjectA: {
              name: '{{optionAName}}',
              points: '{{optionAPoints}}',
              score: '{{optionAScore}}',
            },
            subjectB: {
              name: '{{optionBName}}',
              points: '{{optionBPoints}}',
              score: '{{optionBScore}}',
            },
            verdict: '{{verdict}}',
          },
        },
      },
    ],
  },

  {
    id: 'weekly_newsletter_digest',
    slug: 'weekly-newsletter-digest',
    name: 'Email Newsletter Digest (600px)',
    description:
      'Clean 600px light-mode digest optimized for email HTML export with lead summary, narrative paragraph, expert quote, and primary source link.',
    category: 'newsletter',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'email_600',
      width: 600,
      height: null,
      padding: 28,
      gap: 20,
      theme: 'light',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'solid',
        value: '#ffffff',
      },
      brand: {
        name: '{{publicationName | GlobalPulse Dispatch}}',
        accentColor: '#2563eb',
        headerText: '{{issueLabel | WEEKLY BRIEFING}}',
        footerText:
          '{{unsubscribeNote | You are receiving this digest because you subscribed to GlobalPulse.}}',
      },
    },
    variables: [
      {
        key: 'publicationName',
        label: 'Publication Name',
        type: 'string',
        required: false,
        defaultValue: 'GlobalPulse Dispatch',
      },
      {
        key: 'issueLabel',
        label: 'Issue Tag',
        type: 'string',
        required: false,
        defaultValue: 'WEEKLY BRIEFING',
      },
      {
        key: 'unsubscribeNote',
        label: 'Footer Note',
        type: 'string',
        required: false,
        defaultValue: 'Sent via Block Studio Email Exporter',
      },
      {
        key: 'issueTitle',
        label: 'Issue Headline',
        type: 'string',
        required: true,
        example: 'What Changed in Clean Energy Infrastructure This Week',
      },
      {
        key: 'leadParagraph',
        label: 'Opening Paragraph',
        type: 'string',
        required: true,
        example:
          'Three regional grid authorities released new interconnection timelines this week, showing storage queues shrinking by nearly a third.',
      },
      {
        key: 'digestBullets',
        label: 'Key Takeaways',
        type: 'array',
        required: true,
        example: [
          'Average interconnection wait fell from 44 months to 31 months.',
          'Battery co-location accounted for 62% of approved projects.',
          'Two cross-border transmission links entered testing.',
        ],
      },
      {
        key: 'featuredQuote',
        label: 'Featured Quote',
        type: 'string',
        required: false,
        defaultValue: 'Faster grid telemetry matters as much as new steel in the ground.',
      },
      {
        key: 'quoteBy',
        label: 'Quote Attribution',
        type: 'string',
        required: false,
        defaultValue: 'Dr. Amara Okafor, Energy Systems Fellow',
      },
      {
        key: 'sourceTitle',
        label: 'Read More Title',
        type: 'string',
        required: false,
        defaultValue: 'Full Regional Grid Telemetry Report',
      },
      {
        key: 'sourceUrl',
        label: 'Read More URL',
        type: 'url',
        required: false,
        defaultValue: 'https://example.org/reports/grid-2026',
      },
    ],
    blocks: [
      {
        id: 'mail_heading',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'underlined',
            text: '{{issueTitle}}',
          },
        },
      },
      {
        id: 'mail_lede',
        blockType: 'paragraph',
        sortOrder: 1,
        payload: {
          data: {
            layout: 'lede',
            text: '{{leadParagraph}}',
            format: 'markdown',
          },
        },
      },
      {
        id: 'mail_summary',
        blockType: 'summary',
        sortOrder: 2,
        payload: {
          data: {
            layout: 'card',
            headline: 'Top Takeaways',
            bulletPoints: '{{digestBullets}}',
            sentiment: 'neutral',
          },
        },
      },
      {
        id: 'mail_quote',
        blockType: 'quote',
        sortOrder: 3,
        condition: { variable: 'featuredQuote', truthy: true },
        payload: {
          data: {
            layout: 'pull',
            quote: '{{featuredQuote}}',
            attribution: '{{quoteBy}}',
          },
        },
      },
      {
        id: 'mail_source',
        blockType: 'source',
        sortOrder: 4,
        condition: { variable: 'sourceUrl', truthy: true },
        payload: {
          data: {
            layout: 'compact',
            sourceId: 'src_newsletter_link',
            title: '{{sourceTitle}}',
            publisher: '{{publicationName}}',
            url: '{{sourceUrl}}',
            kind: 'report',
          },
        },
      },
    ],
  },

  {
    id: 'tech_doc_blueprint',
    slug: 'tech-doc-blueprint',
    name: 'Technical Architecture & Runbook Brief',
    description:
      'Structured engineering documentation sheet with system sequence diagram, workflow steps, and operational spec table.',
    category: 'documentation',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'custom',
      width: 960,
      height: null,
      padding: 40,
      gap: 24,
      theme: 'dark',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'solid',
        value: '#0a0f1d',
      },
      brand: {
        name: '{{serviceName | Platform Docs}}',
        accentColor: '#6366f1',
        headerText: 'TECHNICAL SPECIFICATION',
      },
    },
    variables: [
      {
        key: 'serviceName',
        label: 'Service Name',
        type: 'string',
        required: false,
        defaultValue: 'Platform Docs',
      },
      {
        key: 'docTitle',
        label: 'Document Title',
        type: 'string',
        required: true,
        example: 'Webhook Delivery & Idempotency Blueprint',
      },
      {
        key: 'docSubtitle',
        label: 'Document Summary',
        type: 'string',
        required: false,
        defaultValue: 'Architecture contract for deterministic retries and signed payloads.',
      },
      {
        key: 'sequenceDiagram',
        label: 'Sequence Diagram (Mermaid)',
        type: 'string',
        required: true,
        example:
          'sequenceDiagram\n  participant App as External App\n  participant API as Block Render API\n  participant Store as Object Storage\n  App->>API: POST /api/block-templates/:id/render\n  API->>API: Hydrate & Validate Blocks\n  API->>Store: Upload PNG / PDF\n  API-->>App: 200 OK { url, sha256 }',
      },
      {
        key: 'flowSteps',
        label: 'Operational Steps',
        type: 'array',
        required: true,
        example: [
          {
            stepNumber: 1,
            title: 'Validate Input',
            description: 'Check variables and target schemas via Zod.',
            status: 'completed',
          },
          {
            stepNumber: 2,
            title: 'Hydrate & Render',
            description: 'Compile Tailwind styles and capture Chromium frame.',
            status: 'completed',
          },
          {
            stepNumber: 3,
            title: 'Store & Return URL',
            description: 'Upload artifact and return immutable link.',
            status: 'active',
          },
        ],
      },
      {
        key: 'specRows',
        label: 'Spec Table Rows',
        type: 'array',
        required: true,
        example: [
          ['PNG', 'image/png', 'Retina 2x raster explainer', 'Yes'],
          ['PDF', 'application/pdf', 'A4 / Slide deck export', 'Yes'],
          ['HTML', 'text/html', 'Zero-dependency self-contained page', 'Yes'],
        ],
      },
    ],
    blocks: [
      {
        id: 'doc_heading',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'boxed',
            text: '{{docTitle}}',
            subtext: '{{docSubtitle}}',
          },
        },
      },
      {
        id: 'doc_diagram',
        blockType: 'diagram',
        sortOrder: 1,
        payload: {
          data: {
            title: 'Request Lifecycle',
            format: 'sequence',
            definition: '{{sequenceDiagram}}',
          },
        },
      },
      {
        id: 'doc_flow',
        blockType: 'flow',
        sortOrder: 2,
        payload: {
          data: {
            layout: 'steps',
            title: 'Execution Stages',
            steps: '{{flowSteps}}',
          },
        },
      },
      {
        id: 'doc_table',
        blockType: 'table',
        sortOrder: 3,
        payload: {
          data: {
            layout: 'bordered',
            title: 'Supported Export Targets',
            headers: ['Format', 'MIME Type', 'Primary Use', 'Cloud Upload'],
            rows: '{{specRows}}',
            sortable: false,
            filterable: false,
            searchable: false,
            downloadable: false,
          },
        },
      },
    ],
  },

  {
    id: 'video_vertical_frame',
    slug: 'video-vertical-frame',
    name: 'Vertical Video / Reel Storyboard Frame (1080×1920)',
    description:
      'High-impact 9:16 vertical frame (1080×1920) built for Reels, Shorts, and TikTok explainers or ffmpeg frame stitching.',
    category: 'video_frame',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'story_1080x1920',
      width: 1080,
      height: 1920,
      padding: 64,
      gap: 36,
      theme: 'dark',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 1,
      background: {
        type: 'gradient',
        value: 'linear-gradient(180deg, #060913 0%, #111827 50%, #0f172a 100%)',
      },
      brand: {
        name: '{{channelName | Visual Explainers}}',
        accentColor: '#f59e0b',
        headerText: '{{episodeBadge | EPISODE 01}}',
        footerText: '{{footerCta | Follow for daily breakdowns}}',
      },
    },
    variables: [
      {
        key: 'channelName',
        label: 'Channel Name',
        type: 'string',
        required: false,
        defaultValue: 'Visual Explainers',
      },
      {
        key: 'episodeBadge',
        label: 'Episode Badge',
        type: 'string',
        required: false,
        defaultValue: 'EPISODE 01',
      },
      {
        key: 'footerCta',
        label: 'Bottom Callout',
        type: 'string',
        required: false,
        defaultValue: 'Follow for daily breakdowns',
      },
      {
        key: 'frameTitle',
        label: 'Hook Headline',
        type: 'string',
        required: true,
        example: '3 Numbers That Explain Global Chip Supply',
      },
      { key: 'heroMetric', label: 'Hero Metric', type: 'string', required: true, example: '2nm' },
      {
        key: 'heroMetricLabel',
        label: 'Metric Label',
        type: 'string',
        required: true,
        example: 'Leading-edge lithography node entering volume',
      },
      {
        key: 'timelineEvents',
        label: 'Timeline Steps',
        type: 'array',
        required: true,
        example: [
          {
            date: 'Step 1',
            headline: 'Design & Verification',
            body: 'EDA synthesis across billions of logic gates.',
          },
          {
            date: 'Step 2',
            headline: 'EUV Lithography',
            body: 'Extreme ultraviolet patterning onto silicon wafers.',
          },
          {
            date: 'Step 3',
            headline: 'Advanced Packaging',
            body: 'High-bandwidth memory stacked on interposers.',
          },
        ],
      },
    ],
    blocks: [
      {
        id: 'reel_heading',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'plain',
            text: '{{frameTitle}}',
          },
        },
      },
      {
        id: 'reel_stat',
        blockType: 'statistic',
        sortOrder: 1,
        payload: {
          data: {
            layout: 'card',
            value: '{{heroMetric}}',
            label: '{{heroMetricLabel}}',
            trend: 'up',
            trendValue: 'Next-gen node',
          },
        },
      },
      {
        id: 'reel_timeline',
        blockType: 'timeline',
        sortOrder: 2,
        payload: {
          data: {
            layout: 'vertical',
            title: 'How It Works',
            items: '{{timelineEvents}}',
          },
        },
      },
    ],
  },
  {
    id: 'geo_cinematic_report',
    slug: 'geo-cinematic-report',
    name: 'Geospatial Briefing — Cinematic 3D Globe Report',
    description:
      'Multi-scene globe-to-district flight combining a GeoStory map engine, summary callout, and source citation for automated reports or image/PDF export.',
    category: 'report',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'slide_16_9',
      width: 1400,
      height: null,
      padding: 40,
      gap: 20,
      theme: 'dark',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'gradient',
        value: 'linear-gradient(135deg, #040814 0%, #0b162c 60%, #060a14 100%)',
      },
      brand: {
        name: '{{brandName | GlobalPulse Geo}}',
        accentColor: '#38bdf8',
        headerText: '{{badge | GEOSPATIAL INTELLIGENCE BRIEF}}',
        footerText: '{{footerNote | Projected & Exported via GlobalPulse GeoEngine}}',
      },
    },
    variables: [
      {
        key: 'brandName',
        label: 'Brand Name',
        type: 'string',
        required: false,
        defaultValue: 'GlobalPulse Geo',
      },
      {
        key: 'badge',
        label: 'Report Badge',
        type: 'string',
        required: false,
        defaultValue: 'GEOSPATIAL INTELLIGENCE BRIEF',
      },
      {
        key: 'title',
        label: 'Report Title',
        type: 'string',
        required: true,
        example: 'Western Trade Corridor & Regional Growth Clusters',
      },
      {
        key: 'summary',
        label: 'Executive Summary',
        type: 'string',
        required: false,
        defaultValue:
          'Orbital-to-district visual briefing highlighting freight lanes and metropolitan density.',
      },
      {
        key: 'heroCenterLng',
        label: 'Focus Longitude',
        type: 'number',
        required: false,
        defaultValue: 72.5714,
      },
      {
        key: 'heroCenterLat',
        label: 'Focus Latitude',
        type: 'number',
        required: false,
        defaultValue: 23.0225,
      },
      {
        key: 'footerNote',
        label: 'Footer Attribution',
        type: 'string',
        required: false,
        defaultValue: 'Projected & Exported via GlobalPulse GeoEngine',
      },
    ],
    blocks: [
      {
        id: 'geo_report_heading',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'plain',
            text: '{{title}}',
          },
        },
      },
      {
        id: 'geo_report_summary',
        blockType: 'summary',
        sortOrder: 1,
        payload: {
          data: {
            layout: 'card',
            headline: 'Executive Spatial Takeaways',
            bulletPoints: ['{{summary}}'],
          },
        },
      },
      {
        id: 'geo_report_story',
        blockType: 'geo_story',
        sortOrder: 2,
        payload: {
          data: {
            layout: 'cinematic',
            renderer: 'auto',
            title: '{{title}}',
            style: 'dark',
            projection: 'globe',
            terrainExaggeration: 1.6,
            buildings3d: true,
            layers: [
              {
                id: 'trade-arcs',
                name: 'Maritime Trade Arcs',
                type: 'arc',
                arcs: [
                  {
                    from: [72.5714, 23.0225],
                    to: [55.2708, 25.2048],
                    label: 'Gulf Shipping Lane',
                    color: '#38bdf8',
                  },
                  {
                    from: [72.5714, 23.0225],
                    to: [103.8198, 1.3521],
                    label: 'SE Asia Corridor',
                    color: '#f59e0b',
                  },
                ],
              },
            ],
            scenes: [
              {
                id: 'overview_globe',
                title: 'Global Projection',
                narration: 'Initial orbital viewpoint across Asia-Middle East maritime routes.',
                durationMs: 3200,
                transition: 'fly',
                projection: 'globe',
                camera: { longitude: 68, latitude: 21, zoom: 2.1, pitch: 15, bearing: 0 },
                activeLayerIds: ['trade-arcs'],
              },
              {
                id: 'regional_focus',
                title: 'Target Hub Zoom',
                narration: 'Tilted approach over the primary urban-industrial corridor.',
                durationMs: 3800,
                transition: 'fly',
                projection: 'mercator',
                camera: {
                  longitude: '{{heroCenterLng | 72.5714}}',
                  latitude: '{{heroCenterLat | 23.0225}}',
                  zoom: 6.5,
                  pitch: 52,
                  bearing: 28,
                },
                activeLayerIds: ['trade-arcs'],
              },
            ],
            sourceAttribution: '{{footerNote | GlobalPulse GeoEngine}}',
          },
        },
      },
    ],
  },
  {
    id: 'geo_regional_analysis',
    slug: 'geo-regional-analysis',
    name: 'Geospatial Briefing — Regional Choropleth & KPIs',
    description:
      'Data-driven regional breakdown with GeoJSON choropleth layers, statistical headline card, and methodology callout for reports and newsletters.',
    category: 'explainer',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'auto',
      width: 1200,
      height: null,
      padding: 40,
      gap: 20,
      theme: 'light',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'solid',
        value: '#f8fafc',
      },
      brand: {
        name: '{{brandName | Regional Data Desk}}',
        accentColor: '#2563eb',
        headerText: 'REGIONAL SPATIAL ANALYSIS',
        footerText: 'Generated with Block Studio Geospatial Engine',
      },
    },
    variables: [
      {
        key: 'brandName',
        label: 'Organization Name',
        type: 'string',
        required: false,
        defaultValue: 'Regional Data Desk',
      },
      {
        key: 'title',
        label: 'Analysis Title',
        type: 'string',
        required: true,
        example: 'Statewise Renewable Grid Capacity (GW)',
      },
      {
        key: 'headlineMetric',
        label: 'Lead Metric Value',
        type: 'string',
        required: true,
        example: '24.8 GW',
      },
      {
        key: 'headlineLabel',
        label: 'Lead Metric Label',
        type: 'string',
        required: true,
        example: 'Installed solar + wind capacity across priority districts',
      },
    ],
    blocks: [
      {
        id: 'reg_heading',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'plain',
            text: '{{title}}',
          },
        },
      },
      {
        id: 'reg_stat',
        blockType: 'statistic',
        sortOrder: 1,
        payload: {
          data: {
            layout: 'card',
            value: '{{headlineMetric}}',
            label: '{{headlineLabel}}',
            trend: 'up',
            trendValue: '+18.4% YoY',
          },
        },
      },
      {
        id: 'reg_geo',
        blockType: 'geo_story',
        sortOrder: 2,
        payload: {
          data: {
            layout: 'editorial',
            renderer: 'auto',
            title: '{{title}}',
            style: 'light',
            projection: 'mercator',
            layers: [
              {
                id: 'capacity-fill',
                name: 'District Capacity',
                type: 'fill',
                property: 'gw',
                colorScale: ['#dbeafe', '#2563eb', '#1e3a8a'],
                geojson: {
                  type: 'FeatureCollection',
                  features: [
                    {
                      type: 'Feature',
                      properties: { name: 'Kutch Solar Park Belt', gw: 14.2 },
                      geometry: {
                        type: 'Polygon',
                        coordinates: [
                          [
                            [68.8, 22.8],
                            [71.1, 22.8],
                            [71.1, 24.4],
                            [68.8, 24.4],
                            [68.8, 22.8],
                          ],
                        ],
                      },
                    },
                    {
                      type: 'Feature',
                      properties: { name: 'Saurashtra Wind Corridor', gw: 10.6 },
                      geometry: {
                        type: 'Polygon',
                        coordinates: [
                          [
                            [69.4, 21.0],
                            [71.8, 21.0],
                            [71.8, 22.6],
                            [69.4, 22.6],
                            [69.4, 21.0],
                          ],
                        ],
                      },
                    },
                  ],
                },
              },
            ],
            scenes: [
              {
                id: 'basin_scene',
                title: 'Regional Capacity Choropleth',
                narration: 'Northwestern belt leads cumulative utility-scale installations.',
                durationMs: 3200,
                transition: 'ease',
                camera: { longitude: 70.3, latitude: 22.6, zoom: 6.2, pitch: 20, bearing: 0 },
                activeLayerIds: ['capacity-fill'],
              },
            ],
            sourceAttribution: 'Ministry of New & Renewable Energy telemetry',
          },
        },
      },
    ],
  },
  {
    id: 'geo_2d_atlas',
    slug: 'geo-2d-atlas',
    name: 'Geospatial Briefing — Flat 2D Vector Atlas',
    description:
      'Pure 2D flat cartographic explainer using Natural Earth / Equal Earth projection, choropleth legend, scale bar, and KPI summary for static or interactive 2D articles.',
    category: 'explainer',
    version: 1,
    visibility: 'public',
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'slide_16_9',
      width: 1200,
      height: null,
      padding: 36,
      gap: 20,
      theme: 'light',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: { type: 'solid', value: '#f8fafc' },
      brand: {
        name: '{{brandName | GlobalPulse Atlas}}',
        accentColor: '#2563eb',
        headerText: '2D CARTOGRAPHY ATLAS',
        footerText: '{{footerNote | Projected & Exported in 2D Natural Earth}}',
      },
    },
    variables: [
      {
        key: 'brandName',
        label: 'Brand Name',
        type: 'string',
        required: false,
        defaultValue: 'GlobalPulse Atlas',
      },
      {
        key: 'title',
        label: 'Atlas Title',
        type: 'string',
        required: true,
        example: 'National Water Stress & Aquifer Index (2D Atlas)',
      },
      {
        key: 'centerLng',
        label: 'Center Longitude',
        type: 'number',
        required: false,
        defaultValue: 76.0,
      },
      {
        key: 'centerLat',
        label: 'Center Latitude',
        type: 'number',
        required: false,
        defaultValue: 22.8,
      },
      { key: 'zoom', label: '2D Zoom Level', type: 'number', required: false, defaultValue: 4.2 },
    ],
    blocks: [
      {
        id: 'atlas_heading',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'plain',
            text: '{{title}}',
            subtext:
              'Flat 2D Natural Earth projection with scale bar, compass rose, and regional choropleth.',
          },
        },
      },
      {
        id: 'atlas_map_2d',
        blockType: 'map',
        sortOrder: 1,
        payload: {
          data: {
            title: '{{title}}',
            mapType: 'choropleth',
            center: ['{{centerLng | 76.0}}', '{{centerLat | 22.8}}'],
            zoom: '{{zoom | 4.2}}',
            style: 'light',
            projection: 'natural_earth',
            legend: {
              title: 'Baseline Water Stress',
              unit: '%',
              showScaleBar: true,
              showNorthArrow: true,
            },
            layers: [
              {
                id: 'stress-zones',
                type: 'fill',
                property: 'stress',
                colorScale: ['#bfdbfe', '#f59e0b', '#dc2626'],
                geojson: {
                  type: 'FeatureCollection',
                  features: [
                    {
                      type: 'Feature',
                      properties: { name: 'Northwestern Aquifer', stress: 82 },
                      geometry: {
                        type: 'Polygon',
                        coordinates: [
                          [
                            [71, 24],
                            [76.5, 24],
                            [76.5, 30.5],
                            [71, 30.5],
                            [71, 24],
                          ],
                        ],
                      },
                    },
                    {
                      type: 'Feature',
                      properties: { name: 'Deccan Basin', stress: 58 },
                      geometry: {
                        type: 'Polygon',
                        coordinates: [
                          [
                            [74, 15.5],
                            [79.5, 15.5],
                            [79.5, 21.5],
                            [74, 21.5],
                            [74, 15.5],
                          ],
                        ],
                      },
                    },
                  ],
                },
              },
            ],
            markers: [
              { coordinates: [72.57, 23.02], title: 'Ahmedabad Basin', severity: 'high' },
              { coordinates: [75.85, 26.91], title: 'Jaipur Station', severity: 'critical' },
            ],
            sourceAttribution: 'Global Hydrology 2D Atlas',
          },
        },
      },
    ],
  },
  {
    id: 'animated_keynote_brief',
    slug: 'animated-keynote-brief',
    name: 'Animated Motion & Telemetry Showcase',
    description:
      'High-impact animated briefing pairing kinetic headline typography, radial KPI telemetry gauges, a bar chart race leaderboard, and a live signal pipeline.',
    category: 'explainer',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'auto',
      width: 1200,
      height: null,
      padding: 44,
      gap: 24,
      theme: 'dark',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'gradient',
        value: 'linear-gradient(135deg, #060914 0%, #0f172a 55%, #091326 100%)',
      },
      brand: {
        name: '{{brandName | Pulse Motion Lab}}',
        accentColor: '#38bdf8',
        headerText: 'ANIMATED BRIEFING',
        footerText: 'Interactive & MP4/GIF/HTML Export Ready',
      },
    },
    variables: [
      {
        key: 'brandName',
        label: 'Brand Name',
        type: 'string',
        required: false,
        defaultValue: 'Pulse Motion Lab',
      },
      {
        key: 'headline',
        label: 'Keynote Statement',
        type: 'string',
        required: true,
        example: 'Real-time stories deserve fluid motion that informs at a glance.',
      },
      {
        key: 'highlightPhrase',
        label: 'Highlight Phrase',
        type: 'string',
        required: false,
        defaultValue: 'fluid motion',
      },
    ],
    blocks: [
      {
        id: 'slot_ktype',
        blockType: 'kinetic_typography',
        sortOrder: 0,
        payload: {
          data: {
            eyebrow: 'MOTION INTELLIGENCE',
            headline: '{{headline}}',
            highlightPhrase: '{{highlightPhrase}}',
            effect: 'highlight_sweep',
            visualStyle: 'gradient',
            accentColor: '#38bdf8',
            durationMs: 1600,
          },
        },
      },
      {
        id: 'slot_kmetrics',
        blockType: 'kinetic_metrics',
        sortOrder: 1,
        payload: {
          data: {
            title: 'Key Velocity Signals',
            layout: 'rings',
            columns: 3,
            items: [
              {
                id: 'adopt',
                label: 'Team Adoption',
                value: 87,
                suffix: '%',
                ringProgress: 87,
                delta: '+19 pts',
                trend: 'up',
                accentColor: '#38bdf8',
              },
              {
                id: 'engagement',
                label: 'Avg Read Completion',
                value: 74,
                suffix: '%',
                ringProgress: 74,
                delta: '+2.3x vs static',
                trend: 'up',
                accentColor: '#34d399',
              },
              {
                id: 'latency',
                label: 'FPS Frame Pacing',
                value: 60,
                suffix: ' fps',
                ringProgress: 100,
                delta: 'GPU Composited',
                trend: 'neutral',
                accentColor: '#a78bfa',
              },
            ],
          },
        },
      },
      {
        id: 'slot_race',
        blockType: 'bar_chart_race',
        sortOrder: 2,
        payload: {
          data: {
            title: 'Interactive Visual Engagement Index',
            unit: 'pts',
            maxBars: 3,
            frameDurationMs: 1200,
            frames: [
              {
                period: '2024',
                bars: [
                  { id: 'static', label: 'Static Image', value: 42, color: '#64748b' },
                  { id: 'motion', label: 'Animated Story', value: 58, color: '#38bdf8' },
                  { id: 'pipe', label: 'Live Telemetry', value: 49, color: '#34d399' },
                ],
              },
              {
                period: '2026',
                bars: [
                  { id: 'motion', label: 'Animated Story', value: 94, color: '#38bdf8' },
                  { id: 'pipe', label: 'Live Telemetry', value: 86, color: '#34d399' },
                  { id: 'static', label: 'Static Image', value: 44, color: '#64748b' },
                ],
              },
            ],
          },
        },
      },
      {
        id: 'slot_process',
        blockType: 'animated_process',
        sortOrder: 3,
        payload: {
          data: {
            title: 'Choreography Rendering Signal',
            layout: 'pipeline',
            steps: [
              {
                id: 's1',
                label: 'Bind Variables',
                summary: 'Typed data enters template slots',
                metric: 'JSON',
                status: 'done',
              },
              {
                id: 's2',
                label: 'Animate SVG & CSS',
                summary: 'Zero-dependency GPU motion runs natively',
                metric: '60 fps',
                status: 'active',
              },
              {
                id: 's3',
                label: 'Multi-Format Ship',
                summary: 'Exports cleanly to HTML, MP4, GIF & PPTX',
                metric: 'Ready',
                status: 'pending',
              },
            ],
          },
        },
      },
    ],
  },
  {
    id: 'animated_product_showdown',
    slug: 'animated-product-showdown',
    name: 'Animated Release Showdown & Radar Deck',
    description:
      'Complete launch & benchmark template featuring animated head-to-head comparison lanes, live ticker marquee, split-flap launch clock, 3D flip cards, and orbital radar.',
    category: 'marketing',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'auto',
      width: 1200,
      height: null,
      padding: 40,
      gap: 24,
      theme: 'dark',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'gradient',
        value: 'linear-gradient(135deg, #050814 0%, #0f172a 60%, #111827 100%)',
      },
      brand: {
        name: '{{company | Apex Labs}}',
        accentColor: '#22d3ee',
        headerText: 'LAUNCH TELEMETRY PACK',
        footerText: 'Interactive & Multi-Format Export Ready',
      },
    },
    variables: [
      {
        key: 'company',
        label: 'Company Name',
        type: 'string',
        required: false,
        defaultValue: 'Apex Labs',
      },
      {
        key: 'releaseLabel',
        label: 'Release Title',
        type: 'string',
        required: true,
        example: 'v6.0 Platform General Availability',
      },
    ],
    blocks: [
      {
        id: 'cmp_1',
        blockType: 'animated_comparison',
        sortOrder: 0,
        payload: {
          data: {
            title: '{{releaseLabel}} — Runtime Benchmark',
            layout: 'speed_track',
            leftTitle: 'Engine v6',
            rightTitle: 'Previous v5',
            leftColor: '#38bdf8',
            rightColor: '#64748b',
            metrics: [
              {
                id: 'm1',
                label: 'Batch Throughput (assets/min)',
                leftValue: 520,
                rightValue: 180,
                unit: 'items/m',
                winner: 'left',
              },
            ],
            verdict: 'Engine v6 triples batch output with lower memory overhead.',
          },
        },
      },
      {
        id: 'pulse_1',
        blockType: 'live_pulse_feed',
        sortOrder: 1,
        payload: {
          data: {
            title: 'Cluster Rollout Telemetry',
            layout: 'marquee',
            items: [
              {
                id: 't1',
                tag: 'US-EAST',
                title: 'Render Nodes',
                value: '99.99%',
                delta: 'OK',
                status: 'ok',
              },
              {
                id: 't2',
                tag: 'EU-WEST',
                title: 'P95 Latency',
                value: '24 ms',
                delta: '-38%',
                status: 'info',
              },
              {
                id: 't3',
                tag: 'AP-SOUTH',
                title: 'Queue Depth',
                value: '0 backlog',
                delta: 'LIVE',
                status: 'ok',
              },
            ],
          },
        },
      },
      {
        id: 'count_1',
        blockType: 'countdown_milestone',
        sortOrder: 2,
        payload: {
          data: {
            title: 'Enterprise Rollout Goal',
            layout: 'launch_progress',
            currentValue: 88,
            goalValue: 100,
            unit: '% rolled out',
            accentColor: '#34d399',
          },
        },
      },
      {
        id: 'flip_1',
        blockType: 'card_flip_deck',
        sortOrder: 3,
        payload: {
          data: {
            title: 'Interactive Architecture Highlights',
            layout: 'flip_grid',
            columns: 2,
            cards: [
              {
                id: 'f1',
                badge: 'ZERO-JS HTML',
                frontStat: '14 Formats',
                frontTitle: 'Export Anywhere Seamlessly',
                backTitle: 'DETAILS',
                backBody:
                  'Every animated block degrades cleanly to CSS keyframes and interactive React hydration.',
                accentColor: '#38bdf8',
              },
              {
                id: 'f2',
                badge: 'ISOLATION',
                frontStat: '100% Scoped',
                frontTitle: 'Tenant-Isolated Templates',
                backTitle: 'SECURITY',
                backBody: 'HMAC-signed URLs, scoped API keys, and per-user private resources.',
                accentColor: '#a78bfa',
              },
            ],
          },
        },
      },
      {
        id: 'orb_1',
        blockType: 'orbital_constellation',
        sortOrder: 4,
        payload: {
          data: {
            title: 'Reliability Control Radar',
            layout: 'radar_sweep',
            centerLabel: 'CORE SLA',
            centerValue: '99.98',
            nodes: [
              {
                id: 'o1',
                label: 'SSRF Guard',
                metric: '0 leaks',
                ring: 1,
                angleDeg: 45,
                severity: 'low',
              },
              {
                id: 'o2',
                label: 'Preflight QA',
                metric: 'Auto',
                ring: 2,
                angleDeg: 170,
                severity: 'low',
              },
              {
                id: 'o3',
                label: 'Rate Limiter',
                metric: 'Active',
                ring: 3,
                angleDeg: 290,
                severity: 'medium',
              },
            ],
          },
        },
      },
    ],
  },
  {
    id: 'saas_product_launch_kit',
    slug: 'saas-product-launch-kit',
    name: 'SaaS Product Launch & Code Kit',
    description:
      'Product marketing and engineering launch pack combining a device mockup stage, interactive code walkthrough, bento feature mosaic, vector architecture graphic, and archived social proof.',
    category: 'explainer',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'auto',
      width: 1200,
      height: null,
      padding: 40,
      gap: 24,
      theme: 'dark',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'gradient',
        value: 'linear-gradient(135deg, #040817 0%, #0f172a 60%, #091326 100%)',
      },
      brand: {
        name: '{{productName | NovaCloud Engine}}',
        accentColor: '#38bdf8',
        headerText: 'PRODUCT LAUNCH BRIEF',
        footerText: 'Generated via Rich Media Studio',
      },
    },
    variables: [
      {
        key: 'productName',
        label: 'Product Name',
        type: 'string',
        required: true,
        defaultValue: 'NovaCloud Engine',
        example: 'NovaCloud Engine',
      },
      {
        key: 'screenUrl',
        label: 'Hero Screenshot URL',
        type: 'string',
        required: false,
        defaultValue: 'https://picsum.photos/seed/ui-dashboard-light/1280/720',
      },
    ],
    blocks: [
      {
        id: 'mock_hero',
        blockType: 'device_mockup',
        sortOrder: 0,
        payload: {
          data: {
            title: '{{productName}} Unified Control Plane',
            layout: 'desktop_mobile_combo',
            deviceType: 'browser',
            addressBarUrl: 'https://app.novacloud.dev/overview',
            screenImageUrl: '{{screenUrl}}',
            altText: 'Product dashboard screenshot',
            accentColor: '#38bdf8',
          },
        },
      },
      {
        id: 'code_walk',
        blockType: 'code_cinema',
        sortOrder: 1,
        payload: {
          data: {
            title: 'Zero-Config SDK Quickstart',
            layout: 'ide_spotlight',
            language: 'typescript',
            filename: 'src/index.ts',
            accentColor: '#34d399',
            scenes: [
              {
                id: 'qs1',
                label: 'Initialize Client',
                narration: 'Create a deterministic render client with zero boilerplate.',
                code: "import { createStudioClient } from '@novacloud/sdk';\nconst client = createStudioClient({ region: 'global' });",
                highlightLines: [2],
                terminalOutput: 'Connected to NovaCloud Edge (<18ms)',
              },
            ],
          },
        },
      },
      {
        id: 'bento_feat',
        blockType: 'bento_showcase',
        sortOrder: 2,
        payload: {
          data: {
            layout: 'editorial_grid',
            title: 'Core Platform Capabilities',
            tiles: [
              {
                id: 'bf1',
                mediaKind: 'stat',
                badge: 'LATENCY',
                title: 'Global P95 Render Time',
                statValue: '42 ms',
                accentColor: '#38bdf8',
              },
              {
                id: 'bf2',
                mediaKind: 'stat',
                badge: 'UPTIME',
                title: 'Multi-Region SLA',
                statValue: '99.99%',
                accentColor: '#34d399',
              },
              {
                id: 'bf3',
                mediaKind: 'image',
                mediaUrl: 'https://picsum.photos/seed/solar-array-1/900/700',
                altText: 'Infrastructure telemetry hub',
                title: 'Edge Pipeline Nodes',
              },
            ],
          },
        },
      },
      {
        id: 'social_proof',
        blockType: 'social_post_card',
        sortOrder: 3,
        payload: {
          data: {
            platform: 'github',
            layout: 'github_pr_card',
            title: 'Open Source Release Notes',
            posts: [
              {
                id: 'gh_rel',
                authorName: 'novacloud-team',
                handle: 'novacloud/sdk#v4.2',
                badge: 'RELEASED',
                postedAt: 'Today',
                body: 'Shipped multi-format PNG/PDF/MP4/PPTX templates with deterministic offline rendering.',
              },
            ],
          },
        },
      },
    ],
  },
  {
    id: 'visual_investigation_media_deck',
    slug: 'visual-investigation-media-deck',
    name: 'Visual Investigation & Field Dispatch Pack',
    description:
      'Editorial multimedia showcase pairing pan-and-zoom imagery, multi-layer X-ray inspection, field voice dispatches, audiogram highlights, comic explainer strip, and brand art direction.',
    category: 'report',
    version: 1,
    shared: true,
    builtIn: true,
    createdAt: PRESET_TIMESTAMP,
    updatedAt: PRESET_TIMESTAMP,
    canvas: {
      preset: 'auto',
      width: 1120,
      height: null,
      padding: 40,
      gap: 24,
      theme: 'light',
      layout: 'stack',
      columns: 1,
      deviceScaleFactor: 2,
      background: {
        type: 'solid',
        value: '#f8fafc',
      },
      brand: {
        name: '{{deskName | GlobalPulse Investigations}}',
        accentColor: '#0284c7',
        headerText: 'MULTIMEDIA FIELD PACK',
        footerText: 'Offline HTML, PDF, and Social Ready',
      },
    },
    variables: [
      {
        key: 'deskName',
        label: 'Newsroom / Desk Name',
        type: 'string',
        required: false,
        defaultValue: 'GlobalPulse Investigations',
      },
      {
        key: 'storyHeadline',
        label: 'Investigation Headline',
        type: 'string',
        required: true,
        example: 'Inside Coastal Infrastructure Stress Testing',
      },
    ],
    blocks: [
      {
        id: 'tour_slot',
        blockType: 'hotspot_tour',
        sortOrder: 0,
        payload: {
          data: {
            layout: 'zoom_crop_strip',
            title: '{{storyHeadline}} — Aerial Tour',
            imageUrl: 'https://picsum.photos/seed/bridge-truss/1200/900',
            altText: 'Aerial structural overview of suspension pier',
            stops: [
              {
                id: 's1',
                label: 'Caisson Foundation',
                summary: 'Reinforced tidal barrier concrete core.',
                xPercent: 30,
                yPercent: 45,
                zoom: 2.1,
              },
              {
                id: 's2',
                label: 'Sensor Mast',
                summary: 'Solar anemometer and accelerometer telemetry array.',
                xPercent: 70,
                yPercent: 30,
                zoom: 2.3,
              },
            ],
          },
        },
      },
      {
        id: 'audio_slot',
        blockType: 'audiogram_card',
        sortOrder: 1,
        payload: {
          data: {
            layout: 'soundbite_banner',
            title: 'Key Finding Excerpt',
            speaker: 'Meera Iyer',
            speakerRole: 'Field Lead',
            audioUrl: '/audio/sample-briefing.mp3',
            captions: [
              {
                startSeconds: 0,
                endSeconds: 12,
                text: 'Acoustic sensors detected resonant vibration before visual cracks appeared.',
                emphasis: 'VERIFIED',
              },
            ],
          },
        },
      },
      {
        id: 'comic_slot',
        blockType: 'storyboard_comic',
        sortOrder: 2,
        payload: {
          data: {
            layout: 'three_panel_strip',
            title: 'How Early Structural Warnings Work',
            panels: [
              {
                id: 'cm1',
                panelNumber: 1,
                imageUrl: 'https://picsum.photos/seed/comic-1/800/600',
                altText: 'Bridge strain gauge panel',
                narratorBox: 'Continuous strain logging runs every 200ms.',
              },
              {
                id: 'cm2',
                panelNumber: 2,
                imageUrl: 'https://picsum.photos/seed/comic-2/800/600',
                altText: 'Dispatch console routing alert',
                narratorBox: 'Anomaly threshold alerts municipal engineers automatically.',
              },
            ],
          },
        },
      },
    ],
  },
];

export function listCanonicalBlockTemplates(): BlockTemplate[] {
  return CANONICAL_BLOCK_TEMPLATES;
}

export function getCanonicalBlockTemplate(idOrSlug: string): BlockTemplate | undefined {
  return CANONICAL_BLOCK_TEMPLATES.find(
    (template) => template.id === idOrSlug || template.slug === idOrSlug
  );
}
