import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  CloudDownload,
  HardDrive,
  Loader2,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useBuilderStore } from '../../store/useBuilderStore';
import {
  getPlatformAdapter,
  resolveCatalogAssetUrl,
  type AssetCacheStats,
  type PrefetchResult,
} from '../../lib/platform/adapter';
import { t } from '../../i18n';

interface OfflineManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function OfflineManagerDialog({ open, onOpenChange }: OfflineManagerDialogProps) {
  const catalog = useBuilderStore((s) => s.catalog);

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [stats, setStats] = useState<AssetCacheStats>({ fileCount: 0, totalBytes: 0 });
  const [loadingStats, setLoadingStats] = useState(false);

  const [isPrefetching, setIsPrefetching] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [lastResult, setLastResult] = useState<PrefetchResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const assetUrls = useMemo(() => {
    if (!catalog) return [];
    const unique = new Set<string>();
    const add = (imagePath?: string) => {
      const resolved = resolveCatalogAssetUrl(imagePath);
      if (resolved) {
        unique.add(resolved);
      }
    };
    for (const wf of catalog.warframes) add(wf.imagePath);
    for (const w of catalog.weapons) add(w.imagePath);
    for (const m of catalog.mods) add(m.imagePath);
    for (const a of catalog.arcanes) add(a.imagePath);
    return Array.from(unique);
  }, [catalog]);

  const refreshStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const next = await getPlatformAdapter().getAssetCacheStats();
      setStats(next);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (open) {
      void refreshStats();
      setLastResult(null);
    } else if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setIsPrefetching(false);
    }
  }, [open, refreshStats]);

  const handleDownloadAll = async () => {
    if (isPrefetching) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsPrefetching(true);
    setLastResult(null);
    setProgress({ done: 0, total: assetUrls.length });

    try {
      const result = await getPlatformAdapter().prefetchAssetPack(
        assetUrls,
        (done, total) => setProgress({ done, total }),
        controller.signal,
      );
      setLastResult(result);
      await refreshStats();
    } finally {
      abortRef.current = null;
      setIsPrefetching(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleClear = async () => {
    await getPlatformAdapter().clearAssetCache();
    setLastResult(null);
    await refreshStats();
  };

  const pct =
    progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 dialog-overlay backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-xl border border-border-bright bg-surface p-4 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-base font-semibold text-orokin">
                <HardDrive className="h-4 w-4" />
                <span>{t('offline.title')}</span>
              </Dialog.Title>
              <Dialog.Description className="text-xs text-ink-muted">
                {t('offline.subtitle')}
              </Dialog.Description>
            </div>
            <Dialog.Close className="rounded-md p-1 text-ink-muted hover:bg-surface-hover hover:text-ink">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          {/* Status & Bundle Version */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-border-subtle bg-void/70 p-2.5">
              <div className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
                {t('offline.status')}
              </div>
              <div className="mt-1 flex items-center gap-1.5 font-semibold">
                {isOnline ? (
                  <>
                    <Wifi className="h-3.5 w-3.5 text-match" />
                    <span className="text-match">{t('offline.online')}</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5 text-accent-amber" />
                    <span className="text-accent-amber">{t('offline.offline')}</span>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border-subtle bg-void/70 p-2.5">
              <div className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
                {t('offline.bundleVersion')}
              </div>
              <div className="mt-1 truncate font-mono font-semibold text-ink">
                {catalog?.manifest.version ?? '—'}
              </div>
            </div>
          </div>

          {/* Cache Stats */}
          <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-ink-muted">{t('offline.cachedAssets')}</span>
              <span className="font-mono font-semibold tabular-nums text-energy-bright">
                {loadingStats ? (
                  <Loader2 className="inline h-3.5 w-3.5 animate-spin" />
                ) : (
                  t('offline.cachedCount', {
                    count: stats.fileCount,
                    size: formatBytes(stats.totalBytes),
                  })
                )}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-subtle">
              <span>{t('offline.availableUrls')}</span>
              <span className="font-mono tabular-nums">{assetUrls.length}</span>
            </div>
          </div>

          {/* Progress Bar */}
          {isPrefetching && (
            <div className="space-y-1.5 rounded-lg border border-energy/35 bg-void/60 p-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-energy-bright">{t('offline.downloading')}</span>
                <span className="font-mono tabular-nums text-ink-secondary">
                  {progress.done} / {progress.total} ({pct}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-hover">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-energy to-orokin transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          {lastResult && !isPrefetching && (
            <div className="rounded-lg border border-match/35 bg-match/10 px-3 py-2 font-mono text-[11px] text-ink-secondary">
              {t('offline.summary', {
                downloaded: lastResult.downloaded,
                skipped: lastResult.skipped,
                failed: lastResult.failed,
              })}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={isPrefetching || stats.fileCount === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-void px-3 text-xs font-medium text-ink-secondary transition hover:border-mismatch/50 hover:text-mismatch disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('offline.clearCache')}</span>
            </button>

            {isPrefetching ? (
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-mismatch/50 bg-mismatch/15 px-3 text-xs font-semibold text-mismatch hover:bg-mismatch/25"
              >
                <X className="h-3.5 w-3.5" />
                <span>{t('offline.cancel')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleDownloadAll()}
                disabled={!isOnline || assetUrls.length === 0}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-orokin/50 bg-orokin/20 px-3 text-xs font-semibold text-orokin-light transition hover:bg-orokin/30 disabled:opacity-40"
              >
                <CloudDownload className="h-3.5 w-3.5" />
                <span>{t('offline.downloadAll')}</span>
              </button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
