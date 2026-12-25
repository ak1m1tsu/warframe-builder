import React, { useEffect, useState } from 'react';
import type { PriceSnapshot } from '@wf-builder/engine';

export interface LivePriceRequest {
  slug: string;
  targetRank?: number;
}

export interface LivePriceResult {
  slug: string;
  price?: number | null;
  sampleCount?: number;
  usedRank?: number | null;
  isFallbackRank?: boolean;
  ranks?: Record<string, number> | null;
  rankSamples?: Record<string, number> | null;
  fetchedAt?: number;
  error?: string | null;
}

function parsePriceSnapshot(raw: unknown): PriceSnapshot {
  if (
    !raw ||
    typeof raw !== 'object' ||
    (raw as { schemaVersion?: unknown }).schemaVersion !== 1 ||
    !(raw as { prices?: unknown }).prices ||
    typeof (raw as { prices?: unknown }).prices !== 'object' ||
    Array.isArray((raw as { prices?: unknown }).prices)
  ) {
    throw new Error('Invalid market price snapshot format');
  }
  return raw as PriceSnapshot;
}

export interface AssetCacheStats {
  fileCount: number;
  totalBytes: number;
}

export interface PrefetchResult {
  total: number;
  downloaded: number;
  skipped: number;
  failed: number;
}

export const WEB_ART_CACHE_NAME = 'warframe-art-cache';
export const PUBLIC_EXPORT_BASE = 'https://content.warframe.com/PublicExport';

/**
 * Resolves a catalog `imagePath` into an absolute fetchable URL.
 * - Returns absolute `http://` / `https://` URLs as-is.
 * - Prefixes leading-slash PublicExport paths (e.g. `/Lotus/...!00_...`) with `PUBLIC_EXPORT_BASE`.
 * - Returns `undefined` for empty strings or bare wiki filenames without `/` (e.g. `Enkaus.png`)
 *   so callers avoid issuing broken localhost requests and fall back to initials cleanly.
 */
export function resolveCatalogAssetUrl(imagePath?: string): string | undefined {
  if (!imagePath) return undefined;
  const trimmed = imagePath.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) {
    return `${PUBLIC_EXPORT_BASE}${trimmed}`;
  }
  return undefined;
}

export interface PlatformAdapter {
  readonly kind: 'web' | 'tauri';
  fetchAssetUrl(assetPath: string): Promise<string>;
  exportFile(filename: string, contents: string, mimeType?: string): Promise<void>;
  exportBinaryFile(
    filename: string,
    bytes: Uint8Array,
    mimeType: string,
    filterName?: string,
    extensions?: string[],
  ): Promise<void>;
  importFile(accept?: string): Promise<string | null>;
  getAssetCacheStats(): Promise<AssetCacheStats>;
  clearAssetCache(): Promise<void>;
  prefetchAssetPack(
    urls: string[],
    onProgress?: (done: number, total: number) => void,
    signal?: AbortSignal,
  ): Promise<PrefetchResult>;
  fetchMarketSnapshot(url: string): Promise<PriceSnapshot>;
  fetchLiveMarketPrices(requests: LivePriceRequest[]): Promise<LivePriceResult[]>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: {
      invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__ !== 'undefined';
}

function createWebAdapter(): PlatformAdapter {
  return {
    kind: 'web',
    async fetchAssetUrl(assetPath: string): Promise<string> {
      return assetPath;
    },
    async exportFile(filename: string, contents: string, mimeType = 'application/json'): Promise<void> {
      const blob = new Blob([contents], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    },
    async exportBinaryFile(
      filename: string,
      bytes: Uint8Array,
      mimeType: string,
    ): Promise<void> {
      const copy = new Uint8Array(bytes);
      const blob = new Blob([copy.buffer as ArrayBuffer], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    },
    async importFile(accept = '.json,application/json'): Promise<string | null> {
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) {
            resolve(null);
            return;
          }
          resolve(await file.text());
        };
        input.oncancel = () => resolve(null);
        input.click();
      });
    },
    async getAssetCacheStats(): Promise<AssetCacheStats> {
      if (typeof caches === 'undefined') {
        return { fileCount: 0, totalBytes: 0 };
      }
      try {
        const cache = await caches.open(WEB_ART_CACHE_NAME);
        const keys = await cache.keys();
        let totalBytes = 0;
        for (const req of keys) {
          const resp = await cache.match(req);
          if (!resp) continue;
          const contentLength = resp.headers.get('content-length');
          if (contentLength && Number.isFinite(Number(contentLength))) {
            totalBytes += Number(contentLength);
          } else {
            try {
              const buf = await resp.clone().arrayBuffer();
              totalBytes += buf.byteLength;
            } catch {
              // Opaque responses cannot be measured
            }
          }
        }
        return { fileCount: keys.length, totalBytes };
      } catch {
        return { fileCount: 0, totalBytes: 0 };
      }
    },
    async clearAssetCache(): Promise<void> {
      if (typeof caches === 'undefined') return;
      try {
        await caches.delete(WEB_ART_CACHE_NAME);
      } catch {
        // Ignore storage errors
      }
    },
    async prefetchAssetPack(
      urls: string[],
      onProgress?: (done: number, total: number) => void,
      signal?: AbortSignal,
    ): Promise<PrefetchResult> {
      const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
      const result: PrefetchResult = {
        total: uniqueUrls.length,
        downloaded: 0,
        skipped: 0,
        failed: 0,
      };
      if (uniqueUrls.length === 0 || typeof caches === 'undefined') {
        onProgress?.(0, uniqueUrls.length);
        return result;
      }

      const cache = await caches.open(WEB_ART_CACHE_NAME);
      const batchSize = 6;
      let done = 0;

      for (let i = 0; i < uniqueUrls.length; i += batchSize) {
        if (signal?.aborted) break;
        const batch = uniqueUrls.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (url) => {
            if (signal?.aborted) return;
            try {
              const existing = await cache.match(url);
              if (existing) {
                result.skipped += 1;
              } else {
                const resp = await fetch(url, { mode: 'cors', signal });
                if (resp.ok) {
                  await cache.put(url, resp.clone());
                  result.downloaded += 1;
                } else {
                  result.failed += 1;
                }
              }
            } catch {
              if (!signal?.aborted) {
                result.failed += 1;
              }
            } finally {
              done += 1;
              onProgress?.(done, uniqueUrls.length);
            }
          }),
        );
      }

      return result;
    },
    async fetchMarketSnapshot(url: string): Promise<PriceSnapshot> {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch market snapshot (HTTP ${response.status})`);
      }
      const data: unknown = await response.json();
      return parsePriceSnapshot(data);
    },
    async fetchLiveMarketPrices(_requests: LivePriceRequest[]): Promise<LivePriceResult[]> {
      return [];
    },
  };
}

function createTauriAdapter(): PlatformAdapter {
  return {
    kind: 'tauri',
    async fetchAssetUrl(assetPath: string): Promise<string> {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const cached = await invoke<string | null>('get_cached_asset', { url: assetPath });
        return cached ?? assetPath;
      } catch {
        return assetPath;
      }
    },
    async exportFile(filename: string, contents: string): Promise<void> {
      let dialogMod;
      let fsMod;
      try {
        [dialogMod, fsMod] = await Promise.all([
          import('@tauri-apps/plugin-dialog'),
          import('@tauri-apps/plugin-fs'),
        ]);
      } catch (err) {
        console.error('[adapter] Tauri dialog/fs plugin unavailable for exportFile:', err);
        throw new Error(
          `Unable to save "${filename}": desktop file plugin unavailable (${err instanceof Error ? err.message : String(err)})`,
        );
      }
      const target = await dialogMod.save({
        defaultPath: filename,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (!target) return;
      try {
        await fsMod.writeTextFile(target, contents);
      } catch (err) {
        console.error(`[adapter] Failed to write text file "${target}":`, err);
        throw new Error(
          `Failed to save "${target}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    async exportBinaryFile(
      filename: string,
      bytes: Uint8Array,
      _mimeType: string,
      filterName = 'PNG Image',
      extensions = ['png'],
    ): Promise<void> {
      let dialogMod;
      let fsMod;
      try {
        [dialogMod, fsMod] = await Promise.all([
          import('@tauri-apps/plugin-dialog'),
          import('@tauri-apps/plugin-fs'),
        ]);
      } catch (err) {
        console.error('[adapter] Tauri dialog/fs plugin unavailable for exportBinaryFile:', err);
        throw new Error(
          `Unable to save "${filename}": desktop file plugin unavailable (${err instanceof Error ? err.message : String(err)})`,
        );
      }
      const target = await dialogMod.save({
        defaultPath: filename,
        filters: [{ name: filterName, extensions }],
      });
      if (!target) return;
      try {
        await fsMod.writeFile(target, bytes);
      } catch (err) {
        console.error(`[adapter] Failed to write binary file "${target}":`, err);
        throw new Error(
          `Failed to save "${target}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    async importFile(): Promise<string | null> {
      let dialogMod;
      let fsMod;
      try {
        [dialogMod, fsMod] = await Promise.all([
          import('@tauri-apps/plugin-dialog'),
          import('@tauri-apps/plugin-fs'),
        ]);
      } catch (err) {
        console.error('[adapter] Tauri dialog/fs plugin unavailable for importFile:', err);
        throw new Error(
          `Unable to open file dialog: desktop file plugin unavailable (${err instanceof Error ? err.message : String(err)})`,
        );
      }
      const selected = await dialogMod.open({
        multiple: false,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (typeof selected !== 'string') return null;
      try {
        return await fsMod.readTextFile(selected);
      } catch (err) {
        console.error(`[adapter] Failed to read text file "${selected}":`, err);
        throw new Error(
          `Failed to read "${selected}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    async getAssetCacheStats(): Promise<AssetCacheStats> {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const stats = await invoke<{ fileCount?: number; file_count?: number; totalBytes?: number; total_bytes?: number }>('get_cache_stats');
        return {
          fileCount: stats.fileCount ?? stats.file_count ?? 0,
          totalBytes: stats.totalBytes ?? stats.total_bytes ?? 0,
        };
      } catch {
        return { fileCount: 0, totalBytes: 0 };
      }
    },
    async clearAssetCache(): Promise<void> {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('clear_asset_cache');
      } catch {
        // Ignore if unavailable
      }
    },
    async prefetchAssetPack(
      urls: string[],
      onProgress?: (done: number, total: number) => void,
      signal?: AbortSignal,
    ): Promise<PrefetchResult> {
      const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
      const result: PrefetchResult = {
        total: uniqueUrls.length,
        downloaded: 0,
        skipped: 0,
        failed: 0,
      };
      if (uniqueUrls.length === 0) {
        onProgress?.(0, 0);
        return result;
      }
      const { invoke } = await import('@tauri-apps/api/core');
      const batchSize = 20;
      let done = 0;

      for (let i = 0; i < uniqueUrls.length; i += batchSize) {
        if (signal?.aborted) break;
        const batch = uniqueUrls.slice(i, i + batchSize);
        try {
          const batchResult = await invoke<Partial<PrefetchResult>>('prefetch_assets', {
            urls: batch,
          });
          result.downloaded += batchResult.downloaded ?? 0;
          result.skipped += batchResult.skipped ?? 0;
          result.failed += batchResult.failed ?? 0;
        } catch {
          result.failed += batch.length;
        }
        done = Math.min(uniqueUrls.length, done + batch.length);
        onProgress?.(done, uniqueUrls.length);
      }

      return result;
    },
    async fetchMarketSnapshot(url: string): Promise<PriceSnapshot> {
      const { invoke } = await import('@tauri-apps/api/core');
      const rawText = await invoke<string>('fetch_market_snapshot', { url });
      const data: unknown = JSON.parse(rawText);
      return parsePriceSnapshot(data);
    },
    async fetchLiveMarketPrices(requests: LivePriceRequest[]): Promise<LivePriceResult[]> {
      if (requests.length === 0) return [];
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<LivePriceResult[]>('fetch_market_prices', { requests });
    },
  };
}

let cachedAdapter: PlatformAdapter | null = null;

export function getPlatformAdapter(): PlatformAdapter {
  if (!cachedAdapter) {
    cachedAdapter = isTauriRuntime() ? createTauriAdapter() : createWebAdapter();
  }
  return cachedAdapter;
}

interface LazyGameImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function LazyGameImage({ src, alt, className = '', fallbackLabel }: LazyGameImageProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    const normalized = resolveCatalogAssetUrl(src);
    if (!normalized) {
      setResolvedUrl(null);
      return;
    }
    void getPlatformAdapter()
      .fetchAssetUrl(normalized)
      .then((url) => {
        if (active) setResolvedUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [src]);

  const initials = (fallbackLabel ?? alt)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  if (!resolvedUrl || failed) {
    return React.createElement(
      'div',
      {
        className: `flex items-center justify-center rounded-md border border-border-subtle bg-surface-elevated font-mono text-xs font-semibold tracking-wider text-orokin/80 select-none ${className}`,
        'aria-label': alt,
      },
      initials || 'WF',
    );
  }

  return React.createElement('img', {
    src: resolvedUrl,
    alt,
    crossOrigin: 'anonymous',
    loading: 'lazy',
    decoding: 'async',
    onError: () => setFailed(true),
    className: `object-contain ${className}`,
  });
}
