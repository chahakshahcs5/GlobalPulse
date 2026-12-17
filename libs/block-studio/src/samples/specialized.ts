/**
 * Sample payloads for the specialized blocks.
 *
 * Each entry is a named, ready-made treatment of one block type. They are
 * deliberately realistic: a chart that says "cases" and "year" tells an
 * editor far more about how the block reads in a story than
 * "Category 1 / 42" does.
 *
 * Every variant is validated against its block's schema by
 * `tests/unit/blocks/block-studio-samples.test.ts`, so a sample can never
 * drift away from the block it demonstrates.
 */
import type { StudioVariant } from '../types';

export const SPECIALIZED_SAMPLES: Record<string, StudioVariant[]> = {
  interview: [
    {
      id: 'qa',
      label: 'Question and answer',
      description: 'The interview as a series of questions and answers.',
      data: {
        layout: 'qa',
        title: 'An interview with the review director',
        interviewee: {
          name: 'Ada Okafor',
          role: 'Director, Independent Grid Review',
          entityId: 'ent_ada_okafor',
        },
        format: 'text',
        mediaUrl: '/audio/sample-briefing.mp3',
        transcript: 'A full transcript of the interview is available on request.',
        segments: [
          {
            question: 'When did you first suspect the numbers were wrong?',
            answer:
              'A site analyst asked for a verification step and was told none existed. That was the moment.',
            speaker: 'Interviewer',
            timestampSeconds: 12,
          },
          {
            question: 'Was the overstatement deliberate?',
            answer:
              'We found no evidence of intent. What we found was a guidance document that made the check optional.',
            speaker: 'Ada Okafor',
            timestampSeconds: 48,
            sourceId: 'src_review_report',
          },
          {
            question: 'What changes now?',
            answer:
              'A mandatory second sign-off, and quarterly publication so the public can check for themselves.',
            speaker: 'Ada Okafor',
            timestampSeconds: 91,
          },
        ],
        sourceAttribution: 'GlobalPulse interviews',
      },
    },
    {
      id: 'article',
      label: 'As an article',
      description: 'The answers run together, with the questions as headings.',
      data: {
        layout: 'article',
        title: 'An interview with the review director',
        interviewee: {
          name: 'Ada Okafor',
          role: 'Director, Independent Grid Review',
          entityId: 'ent_ada_okafor',
        },
        format: 'text',
        mediaUrl: '/audio/sample-briefing.mp3',
        transcript: 'A full transcript of the interview is available on request.',
        segments: [
          {
            question: 'When did you first suspect the numbers were wrong?',
            answer:
              'A site analyst asked for a verification step and was told none existed. That was the moment.',
            speaker: 'Interviewer',
            timestampSeconds: 12,
          },
          {
            question: 'Was the overstatement deliberate?',
            answer:
              'We found no evidence of intent. What we found was a guidance document that made the check optional.',
            speaker: 'Ada Okafor',
            timestampSeconds: 48,
            sourceId: 'src_review_report',
          },
          {
            question: 'What changes now?',
            answer:
              'A mandatory second sign-off, and quarterly publication so the public can check for themselves.',
            speaker: 'Ada Okafor',
            timestampSeconds: 91,
          },
        ],
        sourceAttribution: 'GlobalPulse interviews',
      },
    },
    {
      id: 'timeline',
      label: 'Timeline',
      description: 'The interview as a timeline of what was said and when.',
      data: {
        layout: 'timeline',
        title: 'An interview with the review director',
        interviewee: {
          name: 'Ada Okafor',
          role: 'Director, Independent Grid Review',
          entityId: 'ent_ada_okafor',
        },
        format: 'text',
        mediaUrl: '/audio/sample-briefing.mp3',
        transcript: 'A full transcript of the interview is available on request.',
        segments: [
          {
            question: 'When did you first suspect the numbers were wrong?',
            answer:
              'A site analyst asked for a verification step and was told none existed. That was the moment.',
            speaker: 'Interviewer',
            timestampSeconds: 12,
          },
          {
            question: 'Was the overstatement deliberate?',
            answer:
              'We found no evidence of intent. What we found was a guidance document that made the check optional.',
            speaker: 'Ada Okafor',
            timestampSeconds: 48,
            sourceId: 'src_review_report',
          },
          {
            question: 'What changes now?',
            answer:
              'A mandatory second sign-off, and quarterly publication so the public can check for themselves.',
            speaker: 'Ada Okafor',
            timestampSeconds: 91,
          },
        ],
        sourceAttribution: 'GlobalPulse interviews',
      },
    },
  ],
  custom_block: [
    {
      id: 'html-card',
      label: 'Custom HTML Card',
      description: 'User-defined reusable HTML/CSS template block bound with custom JSON fields.',
      data: {
        customBlockType: 'release_metric_card',
        name: 'Release Metric Card',
        title: 'API Gateway v4.2 Launch',
        subtitle: 'User-defined block rendered without client scripts',
        renderMode: 'html_template',
        payload: {
          service: 'Edge Image Export',
          latencyMs: 289,
          uptime: '99.98%',
        },
        renderedHtml:
          '<div class="gp-cblk-card"><div class="gp-cblk-eyebrow">CUSTOM BLOCK · HTML TEMPLATE</div><h4>API Gateway v4.2 Launch</h4><div class="gp-cblk-row"><span>Service: Edge Image Export</span><span>Latency: 289 ms</span><span>Uptime: 99.98%</span></div></div>',
        scopedCss:
          '.gp-cblk-card{padding:18px;border-radius:14px;border:1px solid rgba(56,189,248,0.35);background:linear-gradient(135deg,#0f172a,#1e293b);color:#f8fafc}.gp-cblk-eyebrow{font-size:10px;font-weight:700;letter-spacing:.08em;color:#38bdf8}.gp-cblk-card h4{margin:6px 0 10px;font-size:18px;font-weight:700}.gp-cblk-row{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:#cbd5e1}',
        caption: 'Custom reusable block instance authored by an external app or user.',
      },
    },
  ],
};
