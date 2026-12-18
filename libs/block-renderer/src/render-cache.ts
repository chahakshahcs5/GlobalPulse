import { createHash } from 'node:crypto';
import type { ExportedAsset } from './exporter';

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(record).sort()) {
      if (record[k] !== undefined) {
        out[k] = canonicalize(record[k]);
      }
    }
    return out;
  }
  return value;
}

export function computeRenderCacheKey(descriptor: Record<string, unknown>): {
  cacheKey: string;
  etag: string;
} {
  const normalized = JSON.stringify(canonicalize(descriptor));
  const hash = createHash('sha256').update(normalized, 'utf8').digest('hex');
  return {
    cacheKey: `render:${hash}`,
    etag: `"${hash.slice(0, 32)}"`,
  };
}

interface CacheEntry {
  asset: ExportedAsset;
  bytes: number;
  etag: string;
  storedAt: number;
}

/**
 * Process-local LRU content-addressed cache for rendered templates and custom blocks.
 * Stores buffers keyed by cryptographic content digest so repeated requests for identical
 * payloads, versions, brands, locales, and formats return immediately without Chromium.
 */
export class RenderResultCache {
  private entries = new Map<string, CacheEntry>();
  private totalBytes = 0;

  constructor(
    private readonly maxEntries = 128,
    private readonly maxTotalBytes = 128 * 1024 * 1024,
    private readonly ttlMs = 15 * 60 * 1000
  ) {}

  get(cacheKey: string): ExportedAsset | null {
    const entry = this.entries.get(cacheKey);
    if (!entry) return null;
    if (Date.now() - entry.storedAt > this.ttlMs) {
      this.delete(cacheKey);
      return null;
    }
    // Promote in LRU order
    this.entries.delete(cacheKey);
    this.entries.set(cacheKey, entry);
    return {
      ...entry.asset,
      buffer: Buffer.from(entry.asset.buffer),
      slides: entry.asset.slides?.map((s) => ({ ...s, buffer: Buffer.from(s.buffer) })),
      cacheHit: true,
      etag: entry.etag,
    };
  }

  set(cacheKey: string, etag: string, asset: ExportedAsset): void {
    if (asset.buffer.length > 24 * 1024 * 1024) return;
    if (this.entries.has(cacheKey)) {
      this.delete(cacheKey);
    }

    const slidesBytes = asset.slides?.reduce((sum, s) => sum + (s.buffer?.length ?? 0), 0) ?? 0;
    const bytes = asset.buffer.length + slidesBytes;

    while (
      this.entries.size > 0 &&
      (this.entries.size >= this.maxEntries || this.totalBytes + bytes > this.maxTotalBytes)
    ) {
      const oldestKey = this.entries.keys().next().value;
      if (!oldestKey) break;
      this.delete(oldestKey);
    }

    const cloned: ExportedAsset = {
      ...asset,
      buffer: Buffer.from(asset.buffer),
      slides: asset.slides?.map((s) => ({ ...s, buffer: Buffer.from(s.buffer) })),
      etag,
    };
    this.entries.set(cacheKey, {
      asset: cloned,
      bytes,
      etag,
      storedAt: Date.now(),
    });
    this.totalBytes += bytes;
  }

  delete(cacheKey: string): boolean {
    const existing = this.entries.get(cacheKey);
    if (!existing) return false;
    this.totalBytes = Math.max(0, this.totalBytes - existing.bytes);
    return this.entries.delete(cacheKey);
  }

  clear(): void {
    this.entries.clear();
    this.totalBytes = 0;
  }

  stats(): { entries: number; totalBytes: number } {
    return { entries: this.entries.size, totalBytes: this.totalBytes };
  }
}

export const sharedRenderCache = new RenderResultCache();
