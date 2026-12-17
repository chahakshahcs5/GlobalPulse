'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  resolveResourceVisibility,
  type CustomBlockDefinition,
  type CustomBlockDefinitionCreateInput,
  type CustomBlockDefinitionUpdate,
} from '@ai-news/schemas';
import {
  createCustomBlock,
  deleteCustomBlock,
  listCustomBlocks,
  updateCustomBlock,
} from '../lib/newsroom-api';

const STORAGE_KEY = 'block_studio_local_custom_blocks';

export type CustomBlockSource = 'server' | 'local';

function readLocalCustomBlocks(): CustomBlockDefinition[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CustomBlockDefinition[]) : [];
  } catch {
    return [];
  }
}

function writeLocalCustomBlocks(defs: CustomBlockDefinition[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(defs));
  } catch {
    // Private mode or storage quota exceeded.
  }
}

/**
 * Manages user-specific custom blocks authored in Block Studio (or via API/MCP),
 * with transparent browser-local fallback when the API server is offline.
 */
export function useCustomBlocks() {
  const [customBlocks, setCustomBlocks] = useState<CustomBlockDefinition[]>([]);
  const [source, setSource] = useState<CustomBlockSource>('server');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await listCustomBlocks();
        if (cancelled) return;
        setCustomBlocks(list);
        setSource('server');
        setError(null);
      } catch {
        if (cancelled) return;
        const local = readLocalCustomBlocks();
        setCustomBlocks(local);
        setSource('local');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveNewCustomBlock = useCallback(
    async (
      input: CustomBlockDefinitionCreateInput
    ): Promise<{ customBlock: CustomBlockDefinition; shared: boolean }> => {
      try {
        const created = await createCustomBlock(input);
        setCustomBlocks((curr) => [...curr.filter((b) => b.id !== created.id), created]);
        setSource('server');
        setError(null);
        return { customBlock: created, shared: true };
      } catch (cause) {
        const now = new Date().toISOString();
        const id = input.id || `cblk_${Date.now().toString(36)}`;
        const localDef: CustomBlockDefinition = {
          id,
          blockType: input.blockType,
          name: input.name,
          description: input.description ?? '',
          category: input.category ?? 'specialized',
          visibility: resolveResourceVisibility(input.visibility, undefined, 'private'),
          createdBy: 'local_user',
          version: 1,
          fields: (input.fields ?? []).map((f) => ({
            ...f,
            type: f.type ?? 'string',
            required: f.required ?? false,
          })),
          defaultData: input.defaultData ?? {},
          renderSpec: {
            ...input.renderSpec,
            mode: input.renderSpec.mode ?? 'html_template',
          },
          recommendedFor: input.recommendedFor,
          builtIn: false,
          createdAt: now,
          updatedAt: now,
        };
        const updated = [...readLocalCustomBlocks().filter((b) => b.id !== id), localDef];
        writeLocalCustomBlocks(updated);
        setCustomBlocks(updated);
        setSource('local');
        setError(cause instanceof Error ? cause.message : null);
        return { customBlock: localDef, shared: false };
      }
    },
    []
  );

  const saveExistingCustomBlock = useCallback(
    async (
      idOrType: string,
      update: CustomBlockDefinitionUpdate
    ): Promise<{ customBlock: CustomBlockDefinition | null; shared: boolean }> => {
      try {
        const updated = await updateCustomBlock(idOrType, update);
        setCustomBlocks((curr) => [...curr.filter((b) => b.id !== updated.id), updated]);
        setSource('server');
        setError(null);
        return { customBlock: updated, shared: true };
      } catch {
        const local = readLocalCustomBlocks();
        const idx = local.findIndex((b) => b.id === idOrType || b.blockType === idOrType);
        if (idx === -1) return { customBlock: null, shared: false };
        const merged: CustomBlockDefinition = {
          ...local[idx],
          ...update,
          fields: update.fields
            ? update.fields.map((f) => ({
                ...f,
                type: f.type ?? 'string',
                required: f.required ?? false,
              }))
            : local[idx].fields,
          version: local[idx].version + 1,
          updatedAt: new Date().toISOString(),
        };
        local[idx] = merged;
        writeLocalCustomBlocks(local);
        setCustomBlocks([...local]);
        setSource('local');
        return { customBlock: merged, shared: false };
      }
    },
    []
  );

  const removeCustomBlock = useCallback(async (idOrType: string) => {
    try {
      await deleteCustomBlock(idOrType);
      setCustomBlocks((curr) => curr.filter((b) => b.id !== idOrType && b.blockType !== idOrType));
    } catch {
      const local = readLocalCustomBlocks().filter(
        (b) => b.id !== idOrType && b.blockType !== idOrType
      );
      writeLocalCustomBlocks(local);
      setCustomBlocks(local);
    }
  }, []);

  return {
    customBlocks,
    source,
    error,
    saveNewCustomBlock,
    saveExistingCustomBlock,
    removeCustomBlock,
  };
}
