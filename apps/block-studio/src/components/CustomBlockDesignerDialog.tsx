'use client';

import React from 'react';
import { Code2, FileCode, Plus, Sparkles, Trash2, X } from 'lucide-react';
import {
  buildCustomBlockSampleData,
  hydrateCustomBlockInstance,
  parseHtmlSnippetToCustomBlock,
} from '@ai-news/block-studio';
import type {
  CustomBlockCategory,
  CustomBlockDefinition,
  CustomBlockDefinitionInput,
  CustomBlockField,
  CustomBlockFieldType,
  ResourceVisibility,
} from '@ai-news/schemas';
import { BlockPreviewFrame } from './BlockPreviewFrame';
import { useFocusTrap } from './useFocusTrap';

export interface CustomBlockDesignerDialogProps {
  initial?: CustomBlockDefinition | null;
  darkClass: string;
  onClose: () => void;
  onSave: (payload: CustomBlockDefinitionInput, existingId?: string) => Promise<void> | void;
}

const CUSTOM_CATEGORIES: Array<{ value: CustomBlockCategory; label: string }> = [
  { value: 'specialized', label: 'Specialized' },
  { value: 'data', label: 'Data & Metrics' },
  { value: 'map', label: 'Geo & Maps' },
  { value: 'interactive', label: 'Interactive Widget' },
  { value: 'media', label: 'Media Card' },
  { value: 'text', label: 'Editorial Text' },
  { value: 'context', label: 'Context & Explainers' },
  { value: 'evidence', label: 'Evidence & Proof' },
  { value: 'immersive', label: 'Immersive Visual' },
];

const FIELD_TYPES: CustomBlockFieldType[] = [
  'string',
  'number',
  'boolean',
  'array',
  'object',
  'url',
  'color',
];

function slugifyBlockType(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .replace(/_+$/g, '')
    .slice(0, 64);
  return clean.length >= 2 ? clean : 'custom_widget';
}

const DEFAULT_HTML_TEMPLATE = `<div class="card">
  <div class="badge">{{eyebrow | CUSTOM INSIGHT}}</div>
  <h3>{{title | Key Metric Snapshot}}</h3>
  <p>{{summary | Add variables to bind live structured data inside this custom block.}}</p>
  <div class="metric-row">
    <span class="metric-value">{{metric | +42%}}</span>
    <span class="metric-label">{{metricLabel | Year over Year}}</span>
  </div>
</div>`;

const DEFAULT_SCOPED_CSS = `.card {
  padding: 20px 24px;
  border-radius: 14px;
  border: 1px solid rgba(56, 189, 248, 0.25);
  background: linear-gradient(135deg, #0f172a, #1e293b);
  color: #f8fafc;
}
.badge {
  display: inline-block;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #38bdf8;
  margin-bottom: 6px;
}
.card h3 {
  margin: 0 0 8px 0;
  font-size: 20px;
  font-weight: 800;
}
.card p {
  margin: 0 0 14px 0;
  font-size: 13px;
  color: #cbd5e1;
  line-height: 1.5;
}
.metric-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.metric-value {
  font-size: 28px;
  font-weight: 900;
  color: #22d3ee;
}
.metric-label {
  font-size: 12px;
  color: #94a3b8;
}`;

const DEFAULT_FIELDS: CustomBlockField[] = [
  { key: 'eyebrow', label: 'Eyebrow', type: 'string', required: false, example: 'MARKET BRIEF' },
  {
    key: 'title',
    label: 'Title',
    type: 'string',
    required: true,
    example: 'Solar Microgrid Expansion',
  },
  {
    key: 'summary',
    label: 'Summary',
    type: 'string',
    required: false,
    example: 'Rural storage deployments accelerated across 14 districts in Q4.',
  },
  { key: 'metric', label: 'Metric', type: 'string', required: false, example: '1.8 GW' },
  {
    key: 'metricLabel',
    label: 'Metric Label',
    type: 'string',
    required: false,
    example: 'New capacity installed',
  },
];

export function CustomBlockDesignerDialog({
  initial,
  darkClass,
  onClose,
  onSave,
}: CustomBlockDesignerDialogProps) {
  const isEditing = Boolean(initial);
  const dialogRef = useFocusTrap<HTMLDivElement>(true);

  const [name, setName] = React.useState(initial?.name ?? 'Custom Metric Card');
  const [blockType, setBlockType] = React.useState(initial?.blockType ?? 'custom_metric_card');
  const [slugLocked, setSlugLocked] = React.useState(Boolean(initial));
  const [description, setDescription] = React.useState(
    initial?.description ?? 'User-specific reusable HTML + CSS card block.'
  );
  const [category, setCategory] = React.useState<CustomBlockCategory>(
    initial?.category ?? 'specialized'
  );
  const [visibility, setVisibility] = React.useState<ResourceVisibility>(
    initial?.visibility ?? 'private'
  );
  const [mode, setMode] = React.useState<'html_template' | 'sandbox'>(
    initial?.renderSpec.mode === 'sandbox' ? 'sandbox' : 'html_template'
  );
  const [htmlTemplate, setHtmlTemplate] = React.useState(
    initial?.renderSpec.htmlTemplate ?? initial?.renderSpec.html ?? DEFAULT_HTML_TEMPLATE
  );
  const [css, setCss] = React.useState(initial?.renderSpec.css ?? DEFAULT_SCOPED_CSS);
  const [script, setScript] = React.useState(
    initial?.renderSpec.script ??
      'const el = document.getElementById("root"); if (el && window.__blockData?.title) { el.setAttribute("data-hydrated", "true"); }'
  );
  const [height, setHeight] = React.useState<number>(initial?.renderSpec.height ?? 260);
  const [fields, setFields] = React.useState<CustomBlockField[]>(
    initial?.fields?.length ? structuredClone(initial.fields) : structuredClone(DEFAULT_FIELDS)
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [showImportHtml, setShowImportHtml] = React.useState(false);
  const [importRawHtml, setImportRawHtml] = React.useState(
    '<div class="kpi"><h3>{{headline | Quarterly Revenue}}</h3><p>{{delta | +18.4% YoY}}</p></div>'
  );
  const [importRawCss, setImportRawCss] = React.useState(
    '.kpi { padding: 18px; border-radius: 12px; background: #0f172a; color: #f8fafc; }'
  );

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const draftDefinition = React.useMemo<CustomBlockDefinition>(() => {
    const defaultData: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.example !== undefined) defaultData[f.key] = f.example;
      else if (f.defaultValue !== undefined) defaultData[f.key] = f.defaultValue;
    }
    const now = new Date().toISOString();
    return {
      id: initial?.id ?? 'preview',
      blockType: blockType || 'custom_widget',
      name: name || 'Custom Block',
      description,
      category,
      visibility,
      createdBy: initial?.createdBy ?? 'preview_user',
      version: initial?.version ?? 1,
      fields,
      defaultData,
      renderSpec:
        mode === 'sandbox'
          ? { mode: 'sandbox', html: htmlTemplate, css, script, allowScripts: true, height }
          : { mode: 'html_template', htmlTemplate, css },
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    };
  }, [
    initial,
    blockType,
    name,
    description,
    category,
    visibility,
    fields,
    mode,
    htmlTemplate,
    css,
    script,
    height,
  ]);

  const previewHydrated = React.useMemo(() => {
    const sample = buildCustomBlockSampleData(draftDefinition);
    return hydrateCustomBlockInstance(draftDefinition, 'designer_preview', 0, { data: sample })
      .block;
  }, [draftDefinition]);

  const addField = () => {
    setFields((curr) => [
      ...curr,
      {
        key: `field_${curr.length + 1}`,
        label: `Field ${curr.length + 1}`,
        type: 'string',
        required: false,
        example: 'Sample value',
      },
    ]);
  };

  const applySandboxStarter = () => {
    setMode('sandbox');
    setName('Interactive Bar Micro-Chart');
    if (!slugLocked) setBlockType('interactive_bar_widget');
    setFields([
      {
        key: 'title',
        label: 'Chart Title',
        type: 'string',
        required: true,
        example: 'Regional Adoption %',
      },
      { key: 'accent', label: 'Accent Color', type: 'color', required: false, example: '#38bdf8' },
    ]);
    setHtmlTemplate('<div id="chart-root"><h3>{{title}}</h3><div id="bars"></div></div>');
    setCss('#chart-root { font-family: system-ui, sans-serif; color: #f8fafc; padding: 16px; }');
    setScript(
      `const root = document.getElementById('bars');
if (root) {
  const accent = (window.__blockData && window.__blockData.accent) || '#38bdf8';
  const items = [['North', 82], ['West', 68], ['South', 91], ['East', 54]];
  root.innerHTML = items.map(([k, v]) =>
    '<div style="margin:8px 0"><div style="font-size:12px">' + k + ' (' + v + '%)</div>' +
    '<div style="height:8px;border-radius:4px;background:#1e293b"><div style="width:' + v + '%;height:100%;border-radius:4px;background:' + accent + '"></div></div></div>'
  ).join('');
}`
    );
    setHeight(240);
  };

  const applyImportedHtmlSnippet = () => {
    const parsed = parseHtmlSnippetToCustomBlock({
      html: importRawHtml,
      css: importRawCss,
      name: name.trim() || undefined,
      category,
      visibility,
    });
    setMode(parsed.renderSpec.mode === 'sandbox' ? 'sandbox' : 'html_template');
    if (parsed.fields.length > 0) {
      setFields(parsed.fields);
    }
    setHtmlTemplate(parsed.renderSpec.htmlTemplate ?? parsed.renderSpec.html ?? importRawHtml);
    setCss(parsed.renderSpec.css ?? importRawCss);
    if (!slugLocked && parsed.blockType) {
      setBlockType(parsed.blockType);
    }
    setShowImportHtml(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[a-z][a-z0-9_-]*$/.test(blockType)) {
      setError('Block Type slug must start with a lowercase letter and use only a-z, 0-9, _ or -.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload: CustomBlockDefinitionInput = {
        blockType,
        name: name.trim(),
        description: description.trim(),
        category,
        visibility,
        fields,
        defaultData: draftDefinition.defaultData,
        renderSpec: draftDefinition.renderSpec,
      };
      await onSave(payload, initial?.id);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to save custom block.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm ${darkClass}`}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? 'Edit Custom Block' : 'Create Custom Block'}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0d1220]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-600 text-white">
              <Code2 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {isEditing ? `Edit Custom Block (${initial?.blockType})` : 'New Custom Block'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                User-scoped reusable block callable by apps, AI agents, and templates.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!isEditing && (
              <>
                <button
                  type="button"
                  onClick={() => setShowImportHtml((curr) => !curr)}
                  className="flex items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300"
                >
                  <FileCode className="h-3 w-3" />
                  Import HTML Snippet
                </button>
                <button
                  type="button"
                  onClick={applySandboxStarter}
                  className="flex items-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300"
                >
                  <Sparkles className="h-3 w-3" />
                  JS Widget Starter
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close custom block designer"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="grid flex-1 gap-0 overflow-hidden md:grid-cols-[1.15fr_0.85fr]"
        >
          <div className="space-y-4 overflow-y-auto border-r border-slate-200 p-5 text-xs dark:border-slate-800">
            {showImportHtml && !isEditing && (
              <div className="space-y-2 rounded-xl border border-blue-300 bg-blue-50/70 p-3 dark:border-blue-500/30 dark:bg-blue-500/10">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-blue-800 dark:text-blue-300">
                    Paste HTML + CSS with {'{{tokens}}'} to Auto-Generate Schema
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={importRawHtml}
                  onChange={(e) => setImportRawHtml(e.target.value)}
                  className="w-full rounded border border-blue-200 bg-white p-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={2}
                  value={importRawCss}
                  onChange={(e) => setImportRawCss(e.target.value)}
                  className="w-full rounded border border-blue-200 bg-white p-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImportHtml(false)}
                    className="rounded px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={applyImportedHtmlSnippet}
                    className="rounded bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-500"
                  >
                    Parse Tokens &amp; Populate Block
                  </button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Display Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setName(nextName);
                    if (!slugLocked) setBlockType(slugifyBlockType(nextName));
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Block Type Slug</span>
                <input
                  type="text"
                  required
                  disabled={isEditing}
                  value={blockType}
                  onChange={(e) => {
                    setSlugLocked(true);
                    setBlockType(e.target.value.toLowerCase());
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CustomBlockCategory)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {CUSTOM_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Visibility (Scoping)</span>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as ResourceVisibility)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="private">Private (Only Me)</option>
                  <option value="organization">Organization</option>
                  <option value="public">Public</option>
                </select>
              </label>

              <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Render Mode</span>
                <select
                  value={mode}
                  onChange={(e) =>
                    setMode(e.target.value === 'sandbox' ? 'sandbox' : 'html_template')
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="html_template">HTML + Scoped CSS</option>
                  <option value="sandbox">Interactive JS Sandbox</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
              <span>Description</span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Input Data Fields ({fields.length})
                </span>
                <button
                  type="button"
                  onClick={addField}
                  className="flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:text-slate-200"
                >
                  <Plus className="h-3 w-3" />
                  Add Field
                </button>
              </div>
              <div className="space-y-1.5">
                {fields.map((field, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_1fr_92px_1fr_28px] gap-1.5">
                    <input
                      type="text"
                      value={field.key}
                      placeholder="key"
                      onChange={(e) =>
                        setFields((curr) =>
                          curr.map((f, i) => (i === idx ? { ...f, key: e.target.value } : f))
                        )
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={field.label}
                      placeholder="Label"
                      onChange={(e) =>
                        setFields((curr) =>
                          curr.map((f, i) => (i === idx ? { ...f, label: e.target.value } : f))
                        )
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <select
                      value={field.type}
                      onChange={(e) =>
                        setFields((curr) =>
                          curr.map((f, i) =>
                            i === idx ? { ...f, type: e.target.value as CustomBlockFieldType } : f
                          )
                        )
                      }
                      className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {FIELD_TYPES.map((ft) => (
                        <option key={ft} value={ft}>
                          {ft}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={field.example !== undefined ? String(field.example) : ''}
                      placeholder="Sample value"
                      onChange={(e) =>
                        setFields((curr) =>
                          curr.map((f, i) => (i === idx ? { ...f, example: e.target.value } : f))
                        )
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setFields((curr) => curr.filter((_, i) => i !== idx))}
                      aria-label={`Remove field ${field.key}`}
                      className="flex items-center justify-center rounded text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
              <span>
                {mode === 'sandbox' ? 'Sandbox HTML' : 'HTML Template ({{token}} / {{#each}})'}
              </span>
              <textarea
                rows={6}
                value={htmlTemplate}
                onChange={(e) => setHtmlTemplate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
              <span>Scoped CSS</span>
              <textarea
                rows={4}
                value={css}
                onChange={(e) => setCss(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            {mode === 'sandbox' && (
              <div className="space-y-3">
                <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                  <span>Sandbox Script (JavaScript — receives window.__blockData)</span>
                  <textarea
                    rows={5}
                    value={script}
                    onChange={(e) => setScript(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                  <span>Frame Height (px)</span>
                  <input
                    type="number"
                    min={60}
                    max={1600}
                    value={height}
                    onChange={(e) => setHeight(Number(e.target.value) || 260)}
                    className="w-24 rounded border border-slate-300 bg-white px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>
              </div>
            )}

            {error && (
              <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
                {error}
              </p>
            )}
          </div>

          <div className="flex flex-col justify-between bg-slate-50 p-5 dark:bg-[#080c16]">
            <div className="space-y-2 overflow-auto">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Live Custom Block Preview
              </div>
              <BlockPreviewFrame
                block={previewHydrated}
                theme="dark"
                width={420}
                label={`Preview of ${name}`}
                renderKey={`${blockType}:${mode}:${htmlTemplate.length}:${css.length}:${script.length}`}
              />
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {busy ? 'Saving…' : isEditing ? 'Update Custom Block' : 'Save Custom Block'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
