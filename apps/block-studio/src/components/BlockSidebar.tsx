'use client';

import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Layers,
  Moon,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  Sun,
  Trash2,
} from 'lucide-react';
import type { StudioCategoryGroup } from '@ai-news/block-studio';
import type { CustomBlockDefinition, StoryBlock } from '@ai-news/schemas';
import type { ChromeTheme } from './StudioShell';
import type { StoryContext } from './story-context';
import { StoryPanel } from './StoryPanel';

interface BlockSidebarProps {
  categories: StudioCategoryGroup[];
  customBlocks?: CustomBlockDefinition[];
  selectedType: string;
  query: string;
  chromeTheme: ChromeTheme;
  /** The class that turns on the chrome's dark utilities. */
  darkClass: string;
  open: boolean;
  /** The story the studio is working in, when it was opened from one. */
  storyContext: StoryContext | null;
  /** The block currently open in the studio. */
  activeBlockId?: string;
  onSelectStoryBlock: (block: StoryBlock) => void;
  /** Moves a block up or down in the story. */
  onMoveStoryBlock?: (blockId: string, delta: number) => void;
  onQueryChange: (query: string) => void;
  onSelectType: (type: string) => void;
  onToggleChromeTheme: () => void;
  onToggleOpen: () => void;
  onSwitchToTemplateStudio?: () => void;
  onNewCustomBlock?: () => void;
  onEditCustomBlock?: (def: CustomBlockDefinition) => void;
  onDeleteCustomBlock?: (idOrType: string) => void;
}

/**
 * One category of block types.
 *
 * The catalog is long, so each category collapses to its heading. The first
 * category starts open — it is the one an editor is usually reaching for —
 * and the rest start closed.
 */
function CategoryGroup({
  group,
  isOpen,
  onToggle,
  selectedType,
  onSelectType,
}: {
  group: StudioCategoryGroup;
  isOpen: boolean;
  onToggle: () => void;
  selectedType: string;
  onSelectType: (type: string) => void;
}) {
  return (
    <section className="mb-2">
      <h2>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="group flex w-full items-center gap-2 rounded-md py-1.5 pl-1.5 pr-2 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-300"
        >
          <span className="flex h-4 w-4 shrink-0 items-center justify-center">
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </span>
          <span className="flex-1 truncate">{group.label}</span>
          {/*
            Both counts are plain numbers on the same right edge, so their
            digits line up. A chip around one of them and not the other
            would inset its digit and break the column.
          */}
          <span className="shrink-0 font-mono text-[11px] font-normal normal-case tabular-nums text-slate-500 dark:text-slate-400">
            {group.blocks.length}
          </span>
        </button>
      </h2>

      {isOpen && (
        <ul className="mt-0.5 space-y-px">
          {group.blocks.map((block) => {
            const isSelected = block.type === selectedType;
            return (
              <li key={block.type}>
                <button
                  type="button"
                  onClick={() => onSelectType(block.type)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`flex w-full items-center justify-between gap-2 rounded-md py-1.5 pl-[30px] pr-2 text-left text-[13px] transition-colors ${
                    isSelected
                      ? 'bg-blue-50 font-semibold text-blue-700 ring-1 ring-blue-500/30 dark:bg-blue-600/20 dark:text-blue-200 dark:ring-blue-500/40'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className="truncate font-mono">{block.type}</span>
                  {block.variants.length > 1 && (
                    <span
                      title={`${block.variants.length} variants`}
                      className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400"
                    >
                      {block.variants.length}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * The catalog.
 *
 * Every registered block type, grouped by the registry's own categories, so
 * the sidebar cannot drift from what the platform actually supports.
 */
export function BlockSidebar({
  categories,
  customBlocks = [],
  selectedType,
  query,
  chromeTheme,
  darkClass,
  open,
  storyContext,
  activeBlockId,
  onSelectStoryBlock,
  onMoveStoryBlock,
  onQueryChange,
  onSelectType,
  onToggleChromeTheme,
  onToggleOpen,
  onSwitchToTemplateStudio,
  onNewCustomBlock,
  onEditCustomBlock,
  onDeleteCustomBlock,
}: BlockSidebarProps) {
  const normalizedQuery = query.trim().toLowerCase();
  const visibleCustomBlocks = normalizedQuery
    ? customBlocks.filter(
        (cb) =>
          cb.blockType.toLowerCase().includes(normalizedQuery) ||
          cb.name.toLowerCase().includes(normalizedQuery) ||
          cb.description.toLowerCase().includes(normalizedQuery)
      )
    : customBlocks;
  const total =
    categories.reduce((count, group) => count + group.blocks.length, 0) +
    visibleCustomBlocks.length;
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const isGroupOpen = (category: string, index: number) => openGroups[category] ?? index === 0;

  const toggleGroup = (category: string, index: number) =>
    setOpenGroups((previous) => ({ ...previous, [category]: !isGroupOpen(category, index) }));

  if (!open) {
    return (
      <aside
        className={`flex h-screen w-11 flex-col items-center gap-2 overflow-hidden border-r border-slate-200 bg-white py-3 dark:border-slate-800 dark:bg-[#0d1220] ${darkClass}`}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          title="Show the block catalog"
          aria-label="Show the block catalog"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 text-slate-500 transition-colors hover:text-slate-800 dark:border-slate-700 dark:text-slate-400"
        >
          <PanelLeft className="h-3.5 w-3.5" />
        </button>
        <span
          className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          style={{ writingMode: 'vertical-rl' }}
        >
          Catalog
        </span>
      </aside>
    );
  }

  return (
    <aside
      className={`flex h-screen flex-col overflow-hidden border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1220] ${darkClass}`}
    >
      <div className="border-b border-slate-200 px-3 py-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-600 text-[12px] font-black text-white">
            B
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[13.5px] font-bold leading-tight text-slate-900 dark:text-white">
              Block Studio
            </h1>
            <p className="truncate text-[10.5px] text-slate-500 dark:text-slate-400">
              {total} block{total === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleOpen}
            title="Hide the block catalog"
            aria-label="Hide the block catalog"
            className="shrink-0 flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 text-slate-500 transition-colors hover:border-slate-400 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleChromeTheme}
            title={
              chromeTheme === 'dark' ? 'Switch to the light studio' : 'Switch to the dark studio'
            }
            aria-label="Toggle the studio theme"
            className="shrink-0 flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 text-slate-500 transition-colors hover:border-slate-400 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-100"
          >
            {chromeTheme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {onSwitchToTemplateStudio && (
          <div className="mt-3 flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900">
            <button
              type="button"
              className="flex-1 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-bold text-white"
            >
              Single Block
            </button>
            <button
              type="button"
              onClick={onSwitchToTemplateStudio}
              className="flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <Layers className="h-3 w-3" />
              Templates
            </button>
          </div>
        )}

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search blocks…"
            aria-label="Search block types"
            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-200 dark:placeholder:text-slate-500"
          />
        </div>
      </div>

      <StoryPanel
        context={storyContext}
        activeBlockId={activeBlockId}
        onSelectBlock={onSelectStoryBlock}
        onMoveBlock={onMoveStoryBlock}
      />

      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {(onNewCustomBlock || visibleCustomBlocks.length > 0) && (
          <section className="mb-2.5 border-b border-slate-200/80 pb-2 dark:border-slate-800/80">
            <div className="mb-1 flex items-center justify-between px-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Custom{visibleCustomBlocks.length > 0 ? ` (${visibleCustomBlocks.length})` : ''}
              </span>
              {onNewCustomBlock && (
                <button
                  type="button"
                  onClick={onNewCustomBlock}
                  className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10.5px] font-semibold text-violet-600 transition-colors hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-500/15"
                >
                  <Plus className="h-3 w-3" />
                  New
                </button>
              )}
            </div>
            {visibleCustomBlocks.length > 0 && (
              <ul className="space-y-px">
                {visibleCustomBlocks.map((cb) => {
                  const isSelected = cb.blockType === selectedType;
                  return (
                    <li key={cb.id} className="group flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectType(cb.blockType)}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md py-1.5 pl-2.5 pr-2 text-left text-[12px] transition-colors ${
                          isSelected
                            ? 'bg-violet-50 font-semibold text-violet-700 ring-1 ring-violet-500/30 dark:bg-violet-600/20 dark:text-violet-200 dark:ring-violet-500/40'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span className="truncate font-mono">{cb.blockType}</span>
                        <span className="shrink-0 rounded bg-slate-200/80 px-1 py-0.5 text-[9px] uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                          {cb.visibility === 'organization' ? 'org' : cb.visibility}
                        </span>
                      </button>
                      {onEditCustomBlock && (
                        <button
                          type="button"
                          onClick={() => onEditCustomBlock(cb)}
                          title={`Edit ${cb.name}`}
                          aria-label={`Edit ${cb.name}`}
                          className="hidden rounded p-1 text-slate-400 hover:text-blue-500 group-hover:block"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                      {onDeleteCustomBlock && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomBlock(cb.id)}
                          title={`Delete ${cb.name}`}
                          aria-label={`Delete ${cb.name}`}
                          className="hidden rounded p-1 text-slate-400 hover:text-rose-500 group-hover:block"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {categories.length === 0 && visibleCustomBlocks.length === 0 && (
          <p className="px-2 py-6 text-center text-[13px] text-slate-500 dark:text-slate-400">
            No block type matches “{query}”.
          </p>
        )}

        {categories.map((group, index) => (
          <CategoryGroup
            key={group.category}
            group={group}
            isOpen={isGroupOpen(group.category, index)}
            onToggle={() => toggleGroup(group.category, index)}
            selectedType={selectedType}
            onSelectType={onSelectType}
          />
        ))}
      </nav>
    </aside>
  );
}
