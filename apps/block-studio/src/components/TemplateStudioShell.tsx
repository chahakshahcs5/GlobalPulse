'use client';

import React from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CopyPlus,
  Download,
  FilePlus2,
  Layers,
  LayoutGrid,
  Moon,
  Plus,
  RotateCcw,
  Save,
  Scissors,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  BlockForm,
  JsonEditor,
  auditTemplateBlueprint,
  autoPaginateTemplateSlots,
  buildBlockFormSections,
  buildCustomBlockSampleData,
  buildSampleDataForTemplate,
  hydrateTemplate,
  issuesByPath,
  listStudioBlocks,
  schemaForType,
  setAtPath,
  type StudioPayload,
  type ValidationIssue,
} from '@ai-news/block-studio';
import {
  TEMPLATE_CANVAS_PRESETS,
  type BlockTemplate,
  type BlockTemplateCategory,
  type BlockTemplateSlot,
  type ResourceVisibility,
  type StudioBrandKit,
  type TemplateCanvasPreset,
} from '@ai-news/schemas';
import { listBrandKits } from '../lib/newsroom-api';
import { TemplateExportDialog } from './TemplateExportDialog';
import { TemplatePreviewFrame } from './TemplatePreviewFrame';
import { useBlockTemplates } from './useBlockTemplates';
import { useCustomBlocks } from './useCustomBlocks';

export interface TemplateStudioShellProps {
  chromeTheme: 'light' | 'dark';
  darkClass: string;
  onSwitchToSingleBlock: () => void;
  onToggleChromeTheme: () => void;
}

type RightTab = 'data' | 'slot' | 'canvas';

function createBlankTemplate(): BlockTemplate {
  const now = new Date().toISOString();
  return {
    id: `draft_${Date.now().toString(36)}`,
    slug: 'custom-explainer-template',
    name: 'Untitled Block Template',
    description: 'Custom multi-block template ready for data injection and export.',
    category: 'explainer',
    version: 1,
    visibility: 'private',
    shared: false,
    builtIn: false,
    createdAt: now,
    updatedAt: now,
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
        type: 'solid',
        value: '#0b0f19',
      },
      brand: {
        name: '{{brandName | My App}}',
        accentColor: '#3b82f6',
        headerText: 'TEMPLATE STUDIO',
      },
    },
    variables: [
      {
        key: 'brandName',
        label: 'Brand Name',
        type: 'string',
        required: false,
        defaultValue: 'My App',
      },
      {
        key: 'title',
        label: 'Headline',
        type: 'string',
        required: true,
        example: 'How Our Pipeline Generates Visual Explainers',
      },
    ],
    blocks: [
      {
        id: 'slot_heading',
        blockType: 'heading',
        sortOrder: 0,
        payload: {
          data: {
            level: 1,
            style: 'plain',
            text: '{{title}}',
            subtext: 'Edit blocks, bind {{variables}}, and export to PNG, PDF, or HTML.',
          },
        },
      },
    ],
  };
}

export function TemplateStudioShell({
  chromeTheme,
  darkClass,
  onSwitchToSingleBlock,
  onToggleChromeTheme,
}: TemplateStudioShellProps) {
  const { templates, source, saveNewTemplate, saveExistingTemplate, removeTemplate } =
    useBlockTemplates();
  const { customBlocks } = useCustomBlocks();
  const [template, setTemplate] = React.useState<BlockTemplate>(() =>
    structuredClone(templates[0])
  );
  const [isUnsavedDraft, setIsUnsavedDraft] = React.useState(false);
  const [data, setData] = React.useState<Record<string, unknown>>(() =>
    buildSampleDataForTemplate(templates[0])
  );
  const [selectedSlotId, setSelectedSlotId] = React.useState<string>(
    templates[0]?.blocks[0]?.id ?? ''
  );
  const [rightTab, setRightTab] = React.useState<RightTab>('data');
  const [addBlockType, setAddBlockType] = React.useState<string>('callout');
  const [exportOpen, setExportOpen] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = React.useState<string>('all');
  const [mineOnly, setMineOnly] = React.useState<boolean>(false);
  const [brandKits, setBrandKits] = React.useState<StudioBrandKit[]>([]);
  const [selectedBrandKitId, setSelectedBrandKitId] = React.useState<string>('');
  const [previewLocale, setPreviewLocale] = React.useState<string>('');
  const [previewRtl, setPreviewRtl] = React.useState<boolean>(false);
  const [auditReport, setAuditReport] = React.useState<ReturnType<
    typeof auditTemplateBlueprint
  > | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    listBrandKits()
      .then((kits) => {
        if (!cancelled) setBrandKits(kits);
      })
      .catch(() => {
        // Brand kits require auth; ignore gracefully in anonymous mode
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const studioBlocks = React.useMemo(() => listStudioBlocks(), []);

  const selectTemplate = React.useCallback((next: BlockTemplate) => {
    const cloned = structuredClone(next);
    setTemplate(cloned);
    setData(buildSampleDataForTemplate(cloned));
    setSelectedSlotId(cloned.blocks[0]?.id ?? '');
    setIsUnsavedDraft(false);
  }, []);

  const hydrated = React.useMemo(
    () =>
      hydrateTemplate(template, data, {
        customBlocks,
        locale: previewLocale || undefined,
        rtl: previewRtl || undefined,
      }),
    [template, data, customBlocks, previewLocale, previewRtl]
  );

  const selectedSlot =
    template.blocks.find((b) => b.id === selectedSlotId) ?? template.blocks[0] ?? null;

  const updateSlot = React.useCallback(
    (slotId: string, updater: (slot: BlockTemplateSlot) => BlockTemplateSlot) => {
      setTemplate((curr) => ({
        ...curr,
        blocks: curr.blocks.map((slot) => (slot.id === slotId ? updater(slot) : slot)),
      }));
      setIsUnsavedDraft(true);
    },
    []
  );

  const addSlot = () => {
    const customDef = customBlocks.find((c) => c.blockType === addBlockType);
    const builtInDef = customDef ? undefined : studioBlocks.find((b) => b.type === addBlockType);
    if (!customDef && !builtInDef) return;
    const newId = `${addBlockType}_${Date.now().toString(36).slice(-4)}`;
    const newSlot: BlockTemplateSlot = {
      id: newId,
      blockType: customDef ? customDef.blockType : builtInDef!.type,
      sortOrder: template.blocks.length,
      payload: {
        data: customDef
          ? buildCustomBlockSampleData(customDef)
          : structuredClone(builtInDef!.variants[0]?.data ?? {}),
      },
    };
    setTemplate((curr) => ({
      ...curr,
      blocks: [...curr.blocks, newSlot],
    }));
    setSelectedSlotId(newId);
    setRightTab('slot');
    setIsUnsavedDraft(true);
  };

  const duplicateSlot = (slot: BlockTemplateSlot) => {
    const copy = structuredClone(slot);
    copy.id = `${slot.blockType}_${Date.now().toString(36).slice(-4)}`;
    copy.sortOrder = template.blocks.length;
    setTemplate((curr) => ({
      ...curr,
      blocks: [...curr.blocks, copy].map((b, idx) => ({ ...b, sortOrder: idx })),
    }));
    setSelectedSlotId(copy.id);
    setIsUnsavedDraft(true);
  };

  const moveSlot = (slotId: string, delta: -1 | 1) => {
    setTemplate((curr) => {
      const idx = curr.blocks.findIndex((b) => b.id === slotId);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= curr.blocks.length) return curr;
      const next = [...curr.blocks];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return {
        ...curr,
        blocks: next.map((b, order) => ({ ...b, sortOrder: order })),
      };
    });
    setIsUnsavedDraft(true);
  };

  const deleteSlot = (slotId: string) => {
    if (template.blocks.length <= 1) return;
    setTemplate((curr) => {
      const filtered = curr.blocks
        .filter((b) => b.id !== slotId)
        .map((b, order) => ({ ...b, sortOrder: order }));
      if (selectedSlotId === slotId && filtered[0]) {
        setSelectedSlotId(filtered[0].id);
      }
      return { ...curr, blocks: filtered };
    });
    setIsUnsavedDraft(true);
  };

  const handleSaveTemplate = async () => {
    const desiredVisibility: ResourceVisibility =
      template.visibility ??
      (template.builtIn ? 'private' : template.shared ? 'public' : 'private');
    const desiredShared = desiredVisibility === 'public';

    if (template.builtIn || template.id.startsWith('draft_')) {
      const cloneName = template.builtIn ? `${template.name} (Custom)` : template.name;
      const { template: created, shared } = await saveNewTemplate({
        name: cloneName,
        description: template.description,
        category: template.category,
        version: 1,
        visibility: desiredVisibility,
        shared: desiredShared,
        canvas: template.canvas,
        variables: template.variables,
        blocks: template.blocks,
      });
      setTemplate(structuredClone(created));
      setIsUnsavedDraft(false);
      setNotice(
        shared
          ? `Saved "${created.name}" (${created.visibility ?? desiredVisibility}) to server.`
          : `Saved "${created.name}" locally in this browser.`
      );
    } else {
      const { template: updated, shared } = await saveExistingTemplate(template.id, {
        name: template.name,
        description: template.description,
        category: template.category,
        visibility: desiredVisibility,
        shared: desiredShared,
        canvas: template.canvas,
        variables: template.variables,
        blocks: template.blocks,
      });
      if (updated) setTemplate(structuredClone(updated));
      setIsUnsavedDraft(false);
      setNotice(
        shared ? `Updated "${template.name}" on server.` : `Updated "${template.name}" locally.`
      );
    }
    setTimeout(() => setNotice(null), 5000);
  };

  const applyPresetDimensions = (preset: TemplateCanvasPreset) => {
    const dims = TEMPLATE_CANVAS_PRESETS[preset];
    setTemplate((curr) => ({
      ...curr,
      canvas: {
        ...curr.canvas,
        preset,
        width: dims.width,
        height: dims.height,
      },
    }));
    setIsUnsavedDraft(true);
  };

  const slotSchema = React.useMemo(
    () => (selectedSlot ? schemaForType(selectedSlot.blockType) : undefined),
    [selectedSlot]
  );
  const slotSections = React.useMemo(
    () =>
      selectedSlot && slotSchema
        ? buildBlockFormSections(selectedSlot.blockType, slotSchema)
        : null,
    [selectedSlot, slotSchema]
  );
  const slotIssueMap = React.useMemo(() => {
    if (!selectedSlot) return new Map<string, ValidationIssue[]>();
    const prefix = `blocks.${selectedSlot.id}.`;
    const slotIssues = hydrated.issues
      .filter((i) => i.path.startsWith(prefix))
      .map((i) => ({ ...i, path: i.path.slice(prefix.length) }));
    return issuesByPath(slotIssues);
  }, [hydrated.issues, selectedSlot]);

  const filteredTemplates = templates.filter(
    (t) => (categoryFilter === 'all' || t.category === categoryFilter) && (!mineOnly || !t.builtIn)
  );

  return (
    <div
      className="grid h-screen overflow-hidden bg-[#f8fafc] dark:bg-[#080c16]"
      style={{ gridTemplateColumns: 'min(264px, 22vw) minmax(0, 1fr) min(336px, 26vw)' }}
    >
      {/* LEFT PANEL: Template Gallery + Block Slot Stack */}
      <aside
        className={`flex h-screen flex-col overflow-hidden border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1220] ${darkClass}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
          <div className="flex min-w-0 flex-1 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900">
            <button
              type="button"
              onClick={onSwitchToSingleBlock}
              className="flex-1 rounded-md px-2 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Single
            </button>
            <button
              type="button"
              className="flex flex-1 items-center justify-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-bold text-white"
            >
              <Layers className="h-3 w-3" />
              Templates
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleChromeTheme}
            title="Toggle studio chrome theme"
            aria-label="Toggle studio chrome theme"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400"
          >
            {chromeTheme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Template Selector */}
        <div className="border-b border-slate-200 p-3 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Templates ({filteredTemplates.length})
            </span>
            <button
              type="button"
              onClick={() => selectTemplate(createBlankTemplate())}
              className="flex items-center gap-1 rounded-md border border-dashed border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:text-slate-300"
            >
              <FilePlus2 className="h-3 w-3" />
              New
            </button>
          </div>
          <div className="mb-2 flex items-center gap-1.5">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter templates by category"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="all">All categories</option>
              <option value="explainer">Explainer graphics</option>
              <option value="social">Social cards</option>
              <option value="carousel">Multi-slide carousels</option>
              <option value="report">PDF reports</option>
              <option value="newsletter">Email newsletters</option>
              <option value="documentation">Technical docs</option>
              <option value="marketing">Marketing comparisons</option>
              <option value="video_frame">Vertical video frames</option>
              <option value="custom">Custom</option>
            </select>
            <button
              type="button"
              onClick={() => setMineOnly((v) => !v)}
              className={`shrink-0 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-colors ${
                mineOnly
                  ? 'border-blue-500 bg-blue-600 text-white'
                  : 'border-slate-300 bg-slate-50 text-slate-600 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              Mine
            </button>
          </div>

          <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
            {filteredTemplates.map((item) => {
              const active = item.id === template.id;
              const visLabel = item.builtIn
                ? 'built-in'
                : (item.visibility ?? (item.shared ? 'public' : 'private'));
              return (
                <div key={item.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => selectTemplate(item)}
                    className={`flex-1 truncate rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                      active
                        ? 'bg-blue-50 font-semibold text-blue-700 ring-1 ring-blue-500/30 dark:bg-blue-600/20 dark:text-blue-200'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="truncate">{item.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {item.category} · {item.canvas.width}px · {visLabel}
                    </div>
                  </button>
                  {!item.builtIn && (
                    <button
                      type="button"
                      onClick={() => void removeTemplate(item.id)}
                      aria-label={`Delete ${item.name}`}
                      className="hidden rounded p-1 text-slate-400 hover:text-rose-500 group-hover:block"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Block Slot Stack */}
        <div className="flex flex-1 flex-col overflow-hidden p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Block Slots ({template.blocks.length})
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {hydrated.slides.length} slide{hydrated.slides.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {template.blocks.map((slot, index) => {
              const active = slot.id === selectedSlot?.id;
              return (
                <div
                  key={slot.id}
                  className={`rounded-lg border p-2 transition-colors ${
                    active
                      ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500/60 dark:bg-blue-500/15'
                      : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSlotId(slot.id);
                        setRightTab('slot');
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {index + 1}. {slot.blockType}
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        id: {slot.id}
                        {slot.pageBreakAfter ? ' · slide break' : ''}
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => moveSlot(slot.id, -1)}
                        disabled={index === 0}
                        title="Move up"
                        className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-white"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSlot(slot.id, 1)}
                        disabled={index === template.blocks.length - 1}
                        title="Move down"
                        className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-white"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateSlot(slot.id, (s) => ({
                            ...s,
                            pageBreakAfter: !s.pageBreakAfter,
                          }))
                        }
                        title="Toggle slide / page break after this block"
                        className={`rounded p-1 ${
                          slot.pageBreakAfter
                            ? 'text-indigo-500'
                            : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
                        }`}
                      >
                        <Scissors className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateSlot(slot)}
                        title="Duplicate slot"
                        className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                      >
                        <CopyPlus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSlot(slot.id)}
                        disabled={template.blocks.length <= 1}
                        title="Delete slot"
                        className="rounded p-1 text-slate-400 hover:text-rose-500 disabled:opacity-30"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
            <select
              value={addBlockType}
              onChange={(e) => setAddBlockType(e.target.value)}
              aria-label="Choose block type to add"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {customBlocks.length > 0 && (
                <optgroup label={`My Custom Blocks (${customBlocks.length})`}>
                  {customBlocks.map((cb) => (
                    <option key={cb.id} value={cb.blockType}>
                      {cb.blockType} ({cb.name})
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Standard Blocks">
                {studioBlocks.map((b) => (
                  <option key={b.type} value={b.type}>
                    {b.type}
                  </option>
                ))}
              </optgroup>
            </select>
            <button
              type="button"
              onClick={addSlot}
              className="flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>
      </aside>

      {/* CENTER CANVAS */}
      <main
        className={`flex h-screen min-w-0 flex-col overflow-hidden ${
          darkClass ? 'bg-[#080c16]' : 'bg-slate-100'
        }`}
      >
        <header
          className={`flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#0d1220] ${darkClass}`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <input
              type="text"
              value={template.name}
              onChange={(e) => {
                setTemplate((curr) => ({ ...curr, name: e.target.value }));
                setIsUnsavedDraft(true);
              }}
              aria-label="Template name"
              className="min-w-0 max-w-[240px] flex-1 truncate rounded border border-transparent bg-transparent px-1 py-0.5 text-[13.5px] font-bold text-slate-900 focus:border-blue-500 focus:outline-none dark:text-white"
            />
            <span
              title={
                source === 'server'
                  ? 'Synced with the newsroom API'
                  : 'Stored in this browser only — newsroom API unreachable'
              }
              className="hidden shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 xl:inline-block dark:bg-slate-800 dark:text-slate-400"
            >
              {source === 'server' ? 'synced' : 'local'}
            </span>
            {!hydrated.ok && (
              <span className="shrink-0 rounded bg-rose-100 px-1.5 py-0.5 text-[10.5px] font-bold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                {hydrated.issues.length} issue{hydrated.issues.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <select
              value={template.canvas.preset}
              onChange={(e) => applyPresetDimensions(e.target.value as TemplateCanvasPreset)}
              aria-label="Canvas preset size"
              className="h-7 max-w-[140px] rounded-lg border border-slate-200 bg-slate-100 px-2 text-[11.5px] font-semibold text-slate-700 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-200"
            >
              {Object.values(TEMPLATE_CANVAS_PRESETS).map((p) => (
                <option key={p.preset} value={p.preset}>
                  {p.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setTemplate((curr) => ({
                  ...curr,
                  canvas: {
                    ...curr.canvas,
                    layout: curr.canvas.layout === 'stack' ? 'grid' : 'stack',
                    columns: curr.canvas.layout === 'stack' ? Math.max(2, curr.canvas.columns) : 1,
                  },
                }));
                setIsUnsavedDraft(true);
              }}
              title="Toggle stack / grid layout"
              className="flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-100 px-2 text-[11.5px] font-semibold text-slate-700 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-200"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">
                {template.canvas.layout === 'grid' ? `Grid ${template.canvas.columns}c` : 'Stack'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTemplate((curr) => ({
                  ...curr,
                  canvas: {
                    ...curr.canvas,
                    theme: curr.canvas.theme === 'dark' ? 'light' : 'dark',
                  },
                }));
                setIsUnsavedDraft(true);
              }}
              title={`Preview theme: ${template.canvas.theme === 'dark' ? 'Dark' : 'Light'}`}
              aria-label="Toggle preview theme"
              className="flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-100 px-2 text-[11.5px] font-semibold text-slate-700 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-200"
            >
              {template.canvas.theme === 'dark' ? (
                <Moon className="h-3.5 w-3.5" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-amber-500" />
              )}
              <span className="hidden md:inline">
                {template.canvas.theme === 'dark' ? 'Dark' : 'Light'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSaveTemplate}
              className="flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-100 px-2.5 text-[11.5px] font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-200"
            >
              <Save className="h-3.5 w-3.5" />
              {template.builtIn ? 'Copy' : 'Save'}
            </button>

            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="flex h-7 items-center gap-1 whitespace-nowrap rounded-lg bg-blue-600 px-2.5 text-[11.5px] font-semibold text-white hover:bg-blue-500"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-auto p-4 sm:p-5">
          <div className="mx-auto flex w-fit min-w-full justify-center">
            <TemplatePreviewFrame
              slides={hydrated.slides}
              canvas={hydrated.canvas}
              renderKey={`${template.id}:${template.version}:${hydrated.canvas.theme}`}
            />
          </div>
        </div>
      </main>

      {/* RIGHT INSPECTOR: Data Feed | Slot Editor | Canvas & Brand */}
      <aside
        className={`flex h-screen flex-col overflow-hidden border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1220] ${darkClass}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900/70">
            {(
              [
                { id: 'data', label: 'Data' },
                { id: 'slot', label: 'Slot' },
                { id: 'canvas', label: 'Brand' },
              ] as Array<{ id: RightTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                  rightTab === t.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setData(buildSampleDataForTemplate(template))}
            title="Reset data feed to template example data"
            className="flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300"
          >
            <RotateCcw className="h-3 w-3" />
            Sample
          </button>
        </div>

        {!hydrated.ok && (
          <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 dark:border-rose-500/20 dark:bg-rose-500/10">
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              {hydrated.issues.length} validation issue{hydrated.issues.length === 1 ? '' : 's'}
            </div>
            <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-rose-600 dark:text-rose-300/80">
              {hydrated.issues.slice(0, 4).map((issue, idx) => (
                <li key={idx}>
                  {issue.path || '(root)'}: {issue.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {rightTab === 'data' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
                <div className="flex items-center gap-1.5 font-bold">
                  <Sparkles className="h-3.5 w-3.5" />
                  Live Data Feed
                </div>
                <p className="mt-1 text-[11px] opacity-85">
                  Change values below (or paste JSON from your app) to hydrate{' '}
                  <code>{'{{variable}}'}</code> placeholders across all blocks in real time.
                </p>
              </div>

              {template.variables.map((variable) => {
                const currentValue = data[variable.key];
                const isComplex = variable.type === 'array' || variable.type === 'object';
                return (
                  <div key={variable.key} className="space-y-1">
                    <label className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <span>
                        {variable.label}{' '}
                        <span className="font-mono text-[10px] text-slate-400">
                          {`{{${variable.key}}}`}
                        </span>
                      </span>
                      {variable.required && (
                        <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">
                          required
                        </span>
                      )}
                    </label>
                    {variable.type === 'boolean' ? (
                      <input
                        type="checkbox"
                        checked={Boolean(currentValue)}
                        onChange={(e) =>
                          setData((curr) => ({ ...curr, [variable.key]: e.target.checked }))
                        }
                      />
                    ) : isComplex ? (
                      <textarea
                        rows={4}
                        value={
                          typeof currentValue === 'string'
                            ? currentValue
                            : JSON.stringify(
                                currentValue ?? (variable.type === 'array' ? [] : {}),
                                null,
                                2
                              )
                        }
                        onChange={(e) => {
                          try {
                            const parsed = JSON.parse(e.target.value) as unknown;
                            setData((curr) => ({ ...curr, [variable.key]: parsed }));
                          } catch {
                            // Keep editing until valid JSON
                          }
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    ) : (
                      <input
                        type={variable.type === 'number' ? 'number' : 'text'}
                        value={currentValue === undefined ? '' : String(currentValue)}
                        onChange={(e) => {
                          const val =
                            variable.type === 'number' ? Number(e.target.value) : e.target.value;
                          setData((curr) => ({ ...curr, [variable.key]: val }));
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    )}
                  </div>
                );
              })}

              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="mb-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  Raw Input JSON
                </div>
                <JsonEditor
                  data={data}
                  onChange={(next) => setData(next as Record<string, unknown>)}
                />
              </div>
            </div>
          )}

          {rightTab === 'slot' && selectedSlot && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {selectedSlot.blockType} ({selectedSlot.id})
                </span>
                {template.canvas.layout === 'grid' && (
                  <label className="flex items-center gap-1.5 text-xs">
                    Span
                    <input
                      type="number"
                      min={1}
                      max={template.canvas.columns}
                      value={selectedSlot.colSpan ?? 1}
                      onChange={(e) =>
                        updateSlot(selectedSlot.id, (s) => ({
                          ...s,
                          colSpan: Math.max(1, Number(e.target.value)),
                        }))
                      }
                      className="w-14 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </label>
                )}
              </div>

              {slotSections ? (
                <BlockForm
                  sections={slotSections}
                  payload={selectedSlot.payload as StudioPayload}
                  onChange={(path, value) =>
                    updateSlot(selectedSlot.id, (s) => ({
                      ...s,
                      payload: setAtPath(s.payload, path, value),
                    }))
                  }
                  issues={slotIssueMap}
                />
              ) : (
                <JsonEditor
                  data={selectedSlot.payload}
                  onChange={(next) =>
                    updateSlot(selectedSlot.id, (s) => ({
                      ...s,
                      payload: next as BlockTemplateSlot['payload'],
                    }))
                  }
                />
              )}
            </div>
          )}

          {rightTab === 'canvas' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                  <span>Width (px)</span>
                  <input
                    type="number"
                    min={240}
                    max={4096}
                    value={template.canvas.width}
                    onChange={(e) => {
                      setTemplate((curr) => ({
                        ...curr,
                        canvas: {
                          ...curr.canvas,
                          preset: 'custom',
                          width: Number(e.target.value) || 1200,
                        },
                      }));
                      setIsUnsavedDraft(true);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>

                <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                  <span>Height (px or empty)</span>
                  <input
                    type="number"
                    min={200}
                    max={8192}
                    placeholder="Auto"
                    value={template.canvas.height ?? ''}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      setTemplate((curr) => ({
                        ...curr,
                        canvas: {
                          ...curr.canvas,
                          preset: 'custom',
                          height: val ? Number(val) : null,
                        },
                      }));
                      setIsUnsavedDraft(true);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>

                <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                  <span>Padding (px)</span>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={template.canvas.padding}
                    onChange={(e) => {
                      setTemplate((curr) => ({
                        ...curr,
                        canvas: { ...curr.canvas, padding: Number(e.target.value) || 0 },
                      }));
                      setIsUnsavedDraft(true);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>

                <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                  <span>Gap (px)</span>
                  <input
                    type="number"
                    min={0}
                    max={160}
                    value={template.canvas.gap}
                    onChange={(e) => {
                      setTemplate((curr) => ({
                        ...curr,
                        canvas: { ...curr.canvas, gap: Number(e.target.value) || 0 },
                      }));
                      setIsUnsavedDraft(true);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>
              </div>

              <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Category</span>
                <select
                  value={template.category}
                  onChange={(e) => {
                    setTemplate((curr) => ({
                      ...curr,
                      category: e.target.value as BlockTemplateCategory,
                    }));
                    setIsUnsavedDraft(true);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="explainer">Explainer</option>
                  <option value="social">Social</option>
                  <option value="carousel">Carousel</option>
                  <option value="report">Report</option>
                  <option value="newsletter">Newsletter</option>
                  <option value="documentation">Documentation</option>
                  <option value="marketing">Marketing</option>
                  <option value="microsite">Microsite</option>
                  <option value="video_frame">Video Frame</option>
                  <option value="custom">Custom</option>
                </select>
              </label>

              <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Visibility (Scoping)</span>
                <select
                  value={
                    template.builtIn
                      ? 'public'
                      : (template.visibility ?? (template.shared ? 'public' : 'private'))
                  }
                  disabled={Boolean(template.builtIn)}
                  onChange={(e) => {
                    const nextVis = e.target.value as ResourceVisibility;
                    setTemplate((curr) => ({
                      ...curr,
                      visibility: nextVis,
                      shared: nextVis === 'public',
                    }));
                    setIsUnsavedDraft(true);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="private">Private (Only Me — User Specific)</option>
                  <option value="organization">Organization Shared</option>
                  <option value="public">Public (Workspace Readable)</option>
                </select>
              </label>

              <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Brand Name</span>
                <input
                  type="text"
                  value={template.canvas.brand?.name ?? ''}
                  onChange={(e) => {
                    setTemplate((curr) => ({
                      ...curr,
                      canvas: {
                        ...curr.canvas,
                        brand: { ...(curr.canvas.brand ?? {}), name: e.target.value },
                      },
                    }));
                    setIsUnsavedDraft(true);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Header Badge</span>
                <input
                  type="text"
                  value={template.canvas.brand?.headerText ?? ''}
                  onChange={(e) => {
                    setTemplate((curr) => ({
                      ...curr,
                      canvas: {
                        ...curr.canvas,
                        brand: { ...(curr.canvas.brand ?? {}), headerText: e.target.value },
                      },
                    }));
                    setIsUnsavedDraft(true);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Footer Attribution</span>
                <input
                  type="text"
                  value={template.canvas.brand?.footerText ?? ''}
                  onChange={(e) => {
                    setTemplate((curr) => ({
                      ...curr,
                      canvas: {
                        ...curr.canvas,
                        brand: { ...(curr.canvas.brand ?? {}), footerText: e.target.value },
                      },
                    }));
                    setIsUnsavedDraft(true);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                <span>Background (CSS Color or Gradient)</span>
                <input
                  type="text"
                  value={template.canvas.background?.value ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTemplate((curr) => ({
                      ...curr,
                      canvas: {
                        ...curr.canvas,
                        background: {
                          type: val.includes('gradient(') ? 'gradient' : 'solid',
                          value: val,
                        },
                      },
                    }));
                    setIsUnsavedDraft(true);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              {brandKits.length > 0 && (
                <label className="block space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                  <span>Apply Saved Brand Kit</span>
                  <select
                    value={selectedBrandKitId}
                    onChange={(e) => {
                      const kitId = e.target.value;
                      setSelectedBrandKitId(kitId);
                      const kit = brandKits.find((k) => k.id === kitId);
                      if (!kit) return;
                      setTemplate((curr) => ({
                        ...curr,
                        canvas: {
                          ...curr.canvas,
                          brand: { ...(curr.canvas.brand ?? {}), ...kit.brand },
                        },
                      }));
                      if (kit.locale?.locale) setPreviewLocale(kit.locale.locale);
                      if (kit.locale?.rtl !== undefined) setPreviewRtl(kit.locale.rtl);
                      setIsUnsavedDraft(true);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="">-- Select Brand Kit --</option>
                    {brandKits.map((kit) => (
                      <option key={kit.id} value={kit.id}>
                        {kit.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <label className="space-y-1 font-semibold text-slate-700 dark:text-slate-200">
                  <span>Preview Locale</span>
                  <select
                    value={previewLocale}
                    onChange={(e) => {
                      const loc = e.target.value;
                      setPreviewLocale(loc);
                      if (loc === 'ar-SA' || loc === 'he-IL') setPreviewRtl(true);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="">Default (en-US)</option>
                    <option value="ar-SA">Arabic (ar-SA RTL)</option>
                    <option value="he-IL">Hebrew (he-IL RTL)</option>
                    <option value="hi-IN">Hindi (hi-IN)</option>
                    <option value="fr-FR">French (fr-FR)</option>
                    <option value="ja-JP">Japanese (ja-JP)</option>
                  </select>
                </label>

                <label className="flex items-end gap-2 pb-1.5 font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={previewRtl}
                    onChange={(e) => setPreviewRtl(e.target.checked)}
                  />
                  <span>RTL Direction</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const paginated = autoPaginateTemplateSlots(template);
                    setTemplate(paginated);
                    setIsUnsavedDraft(true);
                    setNotice('Auto-paginated template blocks across page/slide boundaries.');
                    setTimeout(() => setNotice(null), 2600);
                  }}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Auto-Paginate Slides
                </button>
                <button
                  type="button"
                  onClick={() => setAuditReport(auditTemplateBlueprint(template, { customBlocks }))}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Audit Blueprint Quality
                </button>
              </div>

              {auditReport && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] dark:border-slate-700 dark:bg-slate-900/70">
                  <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-100">
                    <span>Blueprint Audit Score: {auditReport.score}/100</span>
                    <button
                      type="button"
                      onClick={() => setAuditReport(null)}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      Dismiss
                    </button>
                  </div>
                  {auditReport.suggestions.length === 0 ? (
                    <p className="mt-1 text-emerald-600 dark:text-emerald-400">
                      No contrast, validation, or pagination issues detected.
                    </p>
                  ) : (
                    <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
                      {auditReport.suggestions.map((s, idx) => (
                        <li key={idx}>
                          <span className="font-mono font-bold uppercase">[{s.severity}]</span>{' '}
                          {s.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {exportOpen && (
        <TemplateExportDialog
          template={template}
          data={data}
          isUnsavedDraft={isUnsavedDraft || template.id.startsWith('draft_')}
          darkClass={darkClass}
          onClose={() => setExportOpen(false)}
        />
      )}

      {notice && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 shadow-lg dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
          {notice}
        </div>
      )}
    </div>
  );
}
