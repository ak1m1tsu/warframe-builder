import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Download, Image as ImageIcon, Loader2, X } from 'lucide-react';
import type { Arcane, Mod } from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../../store/useBuilderStore';
import { t } from '../../i18n';
import { getPlatformAdapter } from '../../lib/platform/adapter';
import { collectBuildMarketRequests } from '../pricing/service';
import { isTauriRuntime, useBuildPriceSummary } from '../pricing/useMarketPrices';
import {
  BuildCardSurface,
  collectBuildImagePaths,
  renderElementToPngBytes,
  useResolvedExportImages,
} from './exportCardShared';

interface BuildCardExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BuildCardExportModal({ open, onOpenChange }: BuildCardExportModalProps) {
  const catalog = useBuilderStore((s) => s.catalog);
  const phase2Catalog = useBuilderStore((s) => s.phase2Catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const calculation = useBuilderStore((s) => s.calculation);
  const enemyTarget = useBuilderStore((s) => s.enemyTarget);
  const rivens = useBuilderStore((s) => s.rivens);
  const marketSlugMap = useBuilderStore((s) => s.marketSlugMap);
  const marketSnapshotGeneratedAt = useBuilderStore((s) => s.marketSnapshotGeneratedAt);
  const marketIsRefreshing = useBuilderStore((s) => s.marketIsRefreshing);
  const refreshMarketPrices = useBuilderStore((s) => s.refreshMarketPrices);

  const cardRef = useRef<HTMLDivElement>(null);
  const fetchedForExportRef = useRef<string | null>(null);
  const [includePrice, setIncludePrice] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const item = useMemo(
    () => resolveItemForBuild(catalog, modularCatalog, activeBuild),
    [catalog, modularCatalog, activeBuild],
  );

  const priceSummary = useBuildPriceSummary(activeBuild, item);

  const modsById = useMemo(
    () => new Map<string, Mod>(catalog?.mods.map((m) => [m.id, m]) ?? []),
    [catalog],
  );
  const rivensById = useMemo(
    () => new Map(rivens.map((r) => [r.id, r])),
    [rivens],
  );
  const arcanesById = useMemo(
    () => new Map(catalog?.arcanes.map((a) => [a.id, a]) ?? []),
    [catalog],
  );

  const imagePaths = useMemo(
    () => collectBuildImagePaths(item, activeBuild, modsById, arcanesById),
    [item, activeBuild, modsById, arcanesById],
  );
  const { imageMap, isLoading: isLoadingImages } = useResolvedExportImages(imagePaths, open);

  const buildPriceRequests = useMemo(() => {
    if (!activeBuild || !catalog || !marketSlugMap) return [];
    const modsRecord: Record<string, Mod> = {};
    for (const mod of catalog.mods) modsRecord[mod.id] = mod;
    const arcanesRecord: Record<string, Arcane> = {};
    for (const arcane of catalog.arcanes) arcanesRecord[arcane.id] = arcane;
    return collectBuildMarketRequests(
      activeBuild,
      item,
      modsRecord,
      arcanesRecord,
      marketSlugMap,
    );
  }, [activeBuild, item, catalog, marketSlugMap]);

  useEffect(() => {
    if (!open) {
      fetchedForExportRef.current = null;
      return;
    }
    if (!includePrice || !activeBuild) return;
    const fetchKey = `${activeBuild.id}:${isTauriRuntime() ? 'tauri' : 'web'}`;
    if (fetchedForExportRef.current === fetchKey) return;
    fetchedForExportRef.current = fetchKey;

    const shouldForceWebSnapshot = !isTauriRuntime() && !marketSnapshotGeneratedAt;
    void refreshMarketPrices(buildPriceRequests, { force: shouldForceWebSnapshot });
  }, [
    open,
    includePrice,
    activeBuild,
    buildPriceRequests,
    marketSnapshotGeneratedAt,
    refreshMarketPrices,
  ]);

  const isFetchingPrices = includePrice && marketIsRefreshing;

  const handleExportPng = async () => {
    if (!cardRef.current || !activeBuild) return;
    setExporting(true);
    setExported(false);
    setErrorMsg(null);

    const slug =
      activeBuild.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'warframe-build';
    const filename = `${slug}-card.png`;

    try {
      if (includePrice) {
        const shouldForceWebSnapshot = !isTauriRuntime() && !marketSnapshotGeneratedAt;
        await refreshMarketPrices(buildPriceRequests, { force: shouldForceWebSnapshot });
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      }
      const bytes = await renderElementToPngBytes(cardRef.current);
      await getPlatformAdapter().exportBinaryFile(
        filename,
        bytes,
        'image/png',
        'PNG Image',
        ['png'],
      );
      setExported(true);
      setTimeout(() => setExported(false), 2500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('exportCard.error'),
      );
    } finally {
      setExporting(false);
    }
  };

  if (!activeBuild || !item) return null;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 dialog-overlay backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[95vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-orokin/40 bg-surface p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-base font-semibold text-orokin">
                <ImageIcon className="h-4 w-4" />
                <span>{t('exportCard.title')}</span>
              </Dialog.Title>
              <Dialog.Description className="text-xs text-ink-muted">
                {t('exportCard.subtitle')}
              </Dialog.Description>
            </div>
            <Dialog.Close className="rounded-md p-1 text-ink-muted hover:bg-surface-hover hover:text-ink">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border-subtle bg-void/70 p-3">
            {/* Renderable Orokin Summary Card */}
            <div ref={cardRef} className="mx-auto w-full min-w-[600px] max-w-[720px]">
              <BuildCardSurface
                item={item}
                build={activeBuild}
                calculation={calculation}
                enemyTarget={enemyTarget}
                modsById={modsById}
                rivensById={rivensById}
                arcanesById={arcanesById}
                localeStrings={localeStrings}
                imageMap={imageMap}
                priceSummary={includePrice ? priceSummary : undefined}
                phase2Catalog={phase2Catalog}
              />
            </div>
          </div>

          {errorMsg && (
            <div className="mt-2 rounded-md border border-mismatch/40 bg-mismatch/15 px-3 py-1.5 text-xs text-mismatch">
              {errorMsg}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-ink-secondary select-none">
                <input
                  type="checkbox"
                  checked={includePrice}
                  onChange={(e) => setIncludePrice(e.target.checked)}
                  className="h-3.5 w-3.5 cursor-pointer rounded border-border-bright bg-void accent-orokin"
                />
                <span>{t('price.includeInExport')}</span>
              </label>
              {isFetchingPrices && (
                <span className="inline-flex items-center gap-1.5 text-orokin-light">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t('price.loadingPrices')}</span>
                </span>
              )}
              {isLoadingImages && (
                <span className="inline-flex items-center gap-1.5 text-energy-bright">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t('exportCard.loadingArtwork')}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Dialog.Close className="rounded-lg border border-border-subtle bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-border-bright hover:text-ink">
                {t('modular.cancel')}
              </Dialog.Close>
              <button
                type="button"
                onClick={() => void handleExportPng()}
                disabled={exporting || isLoadingImages || isFetchingPrices}
                className="inline-flex items-center gap-1.5 rounded-lg border border-orokin/60 bg-orokin/20 px-4 py-1.5 text-xs font-semibold text-orokin-light transition hover:bg-orokin/30 disabled:opacity-50"
              >
                {exporting || isLoadingImages || isFetchingPrices ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : exported ? (
                  <Check className="h-3.5 w-3.5 text-match" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {isFetchingPrices
                    ? t('price.loadingPrices')
                    : isLoadingImages
                      ? t('exportCard.loadingArtworkShort')
                      : exporting
                        ? t('exportCard.exporting')
                        : exported
                          ? t('exportCard.exported')
                          : t('exportCard.downloadPng')}
                </span>
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
