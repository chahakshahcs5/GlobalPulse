'use client';

import { useCallback, useEffect, useState } from 'react';
import { CANONICAL_BLOCK_TEMPLATES } from '@ai-news/block-studio';
import {
  resolveResourceVisibility,
  type BlockTemplate,
  type BlockTemplateInput,
  type BlockTemplateUpdate,
} from '@ai-news/schemas';
import {
  createBlockTemplate,
  deleteBlockTemplate,
  listBlockTemplates,
  updateBlockTemplate,
} from '../lib/newsroom-api';

const STORAGE_KEY = 'block_studio_local_templates';

function readLocalTemplates(): BlockTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as BlockTemplate[]) : [];
  } catch {
    return [];
  }
}

function writeLocalTemplates(templates: BlockTemplate[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
  } catch {
    // Ignore private mode storage errors
  }
}

function mergeTemplates(serverOrLocal: BlockTemplate[]): BlockTemplate[] {
  const byId = new Map<string, BlockTemplate>();
  for (const preset of CANONICAL_BLOCK_TEMPLATES) {
    byId.set(preset.id, preset);
  }
  for (const tpl of serverOrLocal) {
    byId.set(tpl.id, tpl);
  }
  return Array.from(byId.values());
}

export function useBlockTemplates() {
  const [templates, setTemplates] = useState<BlockTemplate[]>(() => CANONICAL_BLOCK_TEMPLATES);
  const [source, setSource] = useState<'server' | 'local'>('server');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await listBlockTemplates();
        if (cancelled) return;
        setTemplates(mergeTemplates(list));
        setSource('server');
      } catch {
        if (cancelled) return;
        setTemplates(mergeTemplates(readLocalTemplates()));
        setSource('local');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveNewTemplate = useCallback(
    async (input: BlockTemplateInput): Promise<{ template: BlockTemplate; shared: boolean }> => {
      try {
        const created = await createBlockTemplate(input);
        setTemplates((curr) => mergeTemplates([...curr.filter((t) => !t.builtIn), created]));
        setSource('server');
        return { template: created, shared: true };
      } catch {
        const now = new Date().toISOString();
        const id = input.id || `local_tpl_${Date.now().toString(36)}`;
        const visibility = resolveResourceVisibility(input.visibility, input.shared, 'private');
        const localTemplate: BlockTemplate = {
          id,
          slug:
            input.slug ||
            input.name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '') ||
            id,
          name: input.name,
          description: input.description ?? '',
          category: input.category ?? 'custom',
          version: input.version ?? 1,
          visibility,
          shared: visibility === 'public' ? true : Boolean(input.shared),
          builtIn: false,
          canvas: input.canvas,
          variables: input.variables,
          blocks: input.blocks,
          createdAt: now,
          updatedAt: now,
        };
        const updatedLocal = [...readLocalTemplates().filter((t) => t.id !== id), localTemplate];
        writeLocalTemplates(updatedLocal);
        setTemplates(mergeTemplates(updatedLocal));
        setSource('local');
        return { template: localTemplate, shared: false };
      }
    },
    []
  );

  const saveExistingTemplate = useCallback(
    async (
      id: string,
      update: BlockTemplateUpdate
    ): Promise<{ template: BlockTemplate | null; shared: boolean }> => {
      try {
        const updated = await updateBlockTemplate(id, update);
        setTemplates((curr) =>
          mergeTemplates(curr.filter((t) => !t.builtIn && t.id !== updated.id).concat(updated))
        );
        setSource('server');
        return { template: updated, shared: true };
      } catch {
        const local = readLocalTemplates();
        const idx = local.findIndex((t) => t.id === id);
        if (idx === -1) return { template: null, shared: false };
        const merged: BlockTemplate = {
          ...local[idx],
          ...update,
          canvas: update.canvas ? { ...local[idx].canvas, ...update.canvas } : local[idx].canvas,
          version: local[idx].version + 1,
          updatedAt: new Date().toISOString(),
        };
        local[idx] = merged;
        writeLocalTemplates(local);
        setTemplates(mergeTemplates(local));
        setSource('local');
        return { template: merged, shared: false };
      }
    },
    []
  );

  const removeTemplate = useCallback(async (id: string) => {
    try {
      await deleteBlockTemplate(id);
      setTemplates((curr) => curr.filter((t) => t.id !== id));
    } catch {
      const local = readLocalTemplates().filter((t) => t.id !== id);
      writeLocalTemplates(local);
      setTemplates(mergeTemplates(local));
    }
  }, []);

  return { templates, source, saveNewTemplate, saveExistingTemplate, removeTemplate };
}
