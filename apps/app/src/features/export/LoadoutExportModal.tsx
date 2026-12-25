import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Coins, Download, Flame, Image as ImageIcon, Layers, Loader2, X } from 'lucide-react';
import {
  getBuffDef,
  type Arcane,
  type Build,
  type CalculationResult,
  type EnemyTarget,
  type Item,
  type Loadout,
  type Mod,
  type Phase2Catalog,
  type Riven,
} from '@wf-builder/data';
import type { LoadoutEvaluationResult } from '@wf-builder/engine';
import { getLocalizedEnemyName, t, useLocale } from '../../i18n';
import { getLocalizedBuffLabel } from '../../i18n/labels';
import { getPlatformAdapter, type LivePriceRequest } from '../../lib/platform/adapter';
import { collectBuildMarketRequests } from '../pricing/service';
import { isTauriRuntime, useLoadoutPriceSummary } from '../pricing/useMarketPrices';
import { useBuilderStore } from '../../store/useBuilderStore';
import {
  BuildCardSurface,
  collectBuildImagePaths,
  formatExportNumber,
  getActiveExternalBuffPills,
  renderElementToPngBytes,
  useResolvedExportImages,
} from './exportCardShared';

export interface LoadoutExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loadout: Loadout;
  buildsById: Record<string, Build>;
  itemsById: Record<string, Item>;
  modsById: Map<string, Mod>;
  rivensById: Map<string, Riven>;
  arcanesById: Map<string, Arcane>;
  loadoutEval: LoadoutEvaluationResult | null;
  combinedDps: number;
  enemyTarget: EnemyTarget;
  localeStrings: Record<string, string>;
  phase2Catalog?: Partial<Phase2Catalog> | null;
}

interface ResolvedLoadoutEntry {
  key: string;
  slotLabel: string;
  build: Build;
  item: Item;
  calculation: CalculationResult | null;
}

export function LoadoutExportModal({
  open,
  onOpenChange,
  loadout,
  buildsById,
  itemsById,
  modsById,
  rivensById,
  arcanesById,
  loadoutEval,
  combinedDps,
  enemyTarget,
  localeStrings,
  phase2Catalog: phase2CatalogProp,
}: LoadoutExportModalProps) {
  const storePhase2Catalog = useBuilderStore((s) => s.phase2Catalog);
  const phase2Catalog = phase2CatalogProp ?? storePhase2Catalog;
  const marketSlugMap = useBuilderStore((s) => s.marketSlugMap);
  const marketSnapshotGeneratedAt = useBuilderStore((s) => s.marketSnapshotGeneratedAt);
  const marketIsRefreshing = useBuilderStore((s) => s.marketIsRefreshing);
  const refreshMarketPrices = useBuilderStore((s) => s.refreshMarketPrices);

  const { locale } = useLocale();
  const sheetRef = useRef<HTMLDivElement>(null);
  const fetchedForExportRef = useRef<string | null>(null);
  const [includePrice, setIncludePrice] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const priceSummary = useLoadoutPriceSummary(loadout, buildsById, itemsById);

  const entries = useMemo<ResolvedLoadoutEntry[]>(() => {
    const list: ResolvedLoadoutEntry[] = [];
    const pushEntry = (
      key: string,
      slotLabel: string,
      buildId: string | undefined,
      calc: CalculationResult | undefined,
    ) => {
      if (!buildId) return;
      const build = buildsById[buildId];
      if (!build) return;
      const item = itemsById[build.itemId];
      if (!item) return;
      list.push({
        key,
        slotLabel,
        build,
        item,
        calculation: calc ?? null,
      });
    };

    pushEntry('warframe', t('loadout.warframeSlot'), loadout.warframeBuildId, loadoutEval?.warframe);
    pushEntry('primary', t('loadout.primarySlot'), loadout.primaryBuildId, loadoutEval?.primary);
    pushEntry('secondary', t('loadout.secondarySlot'), loadout.secondaryBuildId, loadoutEval?.secondary);
    pushEntry('melee', t('loadout.meleeSlot'), loadout.meleeBuildId, loadoutEval?.melee);

    if (loadout.exaltedBuildIds) {
      for (const [exaltedId, buildId] of Object.entries(loadout.exaltedBuildIds)) {
        pushEntry(
          `exalted-${exaltedId}`,
          t('loadout.exaltedSlot'),
          buildId,
          loadoutEval?.exalted?.[exaltedId],
        );
      }
    }

    return list;
  }, [loadout, buildsById, itemsById, loadoutEval]);

  const allImagePaths = useMemo(() => {
    const paths: (string | undefined)[] = [];
    for (const entry of entries) {
      paths.push(...collectBuildImagePaths(entry.item, entry.build, modsById, arcanesById));
    }
    return paths;
  }, [entries, modsById, arcanesById]);

  const { imageMap, isLoading: isLoadingImages } = useResolvedExportImages(allImagePaths, open);

  const loadoutPriceRequests = useMemo(() => {
    if (!marketSlugMap || entries.length === 0) return [];
    const modsRecord: Record<string, Mod> = {};
    for (const [id, mod] of modsById) modsRecord[id] = mod;
    const arcanesRecord: Record<string, Arcane> = {};
    for (const [id, arcane] of arcanesById) arcanesRecord[id] = arcane;
    const seen = new Set<string>();
    const combined: LivePriceRequest[] = [];
    for (const entry of entries) {
      for (const req of collectBuildMarketRequests(
        entry.build,
        entry.item,
        modsRecord,
        arcanesRecord,
        marketSlugMap,
      )) {
        const key = `${req.slug}:${req.targetRank ?? ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        combined.push(req);
      }
    }
    return combined;
  }, [entries, modsById, arcanesById, marketSlugMap]);

  useEffect(() => {
    if (!open) {
      fetchedForExportRef.current = null;
      return;
    }
    if (!includePrice) return;
    const fetchKey = `${loadout.id}:${isTauriRuntime() ? 'tauri' : 'web'}`;
    if (fetchedForExportRef.current === fetchKey) return;
    fetchedForExportRef.current = fetchKey;

    const shouldForceWebSnapshot = !isTauriRuntime() && !marketSnapshotGeneratedAt;
    void refreshMarketPrices(loadoutPriceRequests, { force: shouldForceWebSnapshot });
  }, [
    open,
    includePrice,
    loadout.id,
    loadoutPriceRequests,
    marketSnapshotGeneratedAt,
    refreshMarketPrices,
  ]);

  const isFetchingPrices = includePrice && marketIsRefreshing;

  const derivedBuffPills = useMemo(
    () => getActiveExternalBuffPills(loadoutEval?.derivedWeaponBuffs, 'decimal'),
    [loadoutEval?.derivedWeaponBuffs, locale],
  );

  const handleExportPng = async () => {
    if (!sheetRef.current || entries.length === 0) return;
    setExporting(true);
    setExported(false);
    setErrorMsg(null);

    const slug =
      loadout.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'warframe-loadout';
    const filename = `${slug}-loadout.png`;

    try {
      if (includePrice) {
        const shouldForceWebSnapshot = !isTauriRuntime() && !marketSnapshotGeneratedAt;
        await refreshMarketPrices(loadoutPriceRequests, { force: shouldForceWebSnapshot });
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      }
      const bytes = await renderElementToPngBytes(sheetRef.current);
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
      setErrorMsg(err instanceof Error ? err.message : t('loadoutExport.error'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[96vw] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-orokin/40 bg-surface p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-base font-semibold text-orokin">
                <ImageIcon className="h-4 w-4" />
                <span>{t('loadoutExport.title')}</span>
              </Dialog.Title>
              <Dialog.Description className="text-xs text-ink-muted">
                {t('loadoutExport.subtitle')}
              </Dialog.Description>
            </div>
            <Dialog.Close className="rounded-md p-1 text-ink-muted hover:bg-surface-hover hover:text-ink">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border-subtle bg-void/70 p-3">
            {entries.length === 0 ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-border-bright/60 bg-[#090b10] p-8 text-center">
                <Layers className="mb-2 h-8 w-8 text-ink-faint" />
                <p className="text-sm font-semibold text-ink-secondary">{t('loadoutExport.emptyTitle')}</p>
                <p className="mt-1 text-xs text-ink-subtle">
                  {t('loadoutExport.emptyBody')}
                </p>
              </div>
            ) : (
              <div
                ref={sheetRef}
                className="export-card-dark dark mx-auto w-full min-w-[640px] max-w-[820px] space-y-4 rounded-xl border border-orokin/50 bg-[#07090e] p-5 text-slate-100 shadow-2xl"
              >
                {/* Loadout Sheet Header */}
                <div className="rounded-xl border border-orokin/45 bg-[#0b0e16] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.22em] text-orokin uppercase">
                        <Layers className="h-3.5 w-3.5" />
                        <span>{t('app.title')} • {t('loadoutExport.sheetTag')}</span>
                      </div>
                      <h2 className="mt-1 truncate text-2xl font-bold tracking-tight text-slate-50">
                        {loadout.name}
                      </h2>
                    </div>

                    <div className="flex shrink-0 items-center gap-4 text-right">
                      <div>
                        <div className="text-[9px] font-semibold tracking-wider text-orokin uppercase">
                          {t('loadout.combinedDps')}
                        </div>
                        <div className="font-mono text-2xl font-bold tabular-nums text-orokin-light">
                          {formatExportNumber(combinedDps)}
                        </div>
                      </div>
                      <div className="border-l border-orokin/25 pl-4 font-mono text-[10px] text-slate-400">
                        <div className="font-semibold text-rose-300">{getLocalizedEnemyName(enemyTarget)}</div>
                        <div>
                          {t('enemy.levelShort', { level: enemyTarget.level })} {enemyTarget.isSteelPath ? t('enemy.steelPathShort') : ''} •{' '}
                          {t(`faction.${enemyTarget.faction}`)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Active Ability Buffs & Derived Buff Flow Pills */}
                  {(loadout.activeAbilityBuffs.some((id) => !id.startsWith('!')) ||
                    derivedBuffPills.length > 0) && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-orokin/20 pt-2.5">
                      <span className="inline-flex items-center gap-1 pr-1 text-[9px] font-bold tracking-wider text-amber-300 uppercase">
                        <Flame className="h-3 w-3" />
                        <span>{t('loadoutExport.buffFlow')}</span>
                      </span>
                      {loadout.activeAbilityBuffs
                        .filter((buffId) => !buffId.startsWith('!'))
                        .map((buffId) => (
                          <span
                            key={`active-${buffId}`}
                            className="rounded-full border border-orokin/35 bg-orokin/10 px-2 py-0.5 text-[9.5px] font-semibold capitalize text-orokin-light"
                          >
                            {(() => {
                              const bd = getBuffDef(buffId);
                              return bd ? getLocalizedBuffLabel(bd.id, bd.label) : buffId;
                            })()}
                          </span>
                        ))}
                      {derivedBuffPills.map((pill) => (
                        <span
                          key={`derived-${pill.key}`}
                          className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-semibold ${pill.className}`}
                        >
                          {pill.label} {pill.valueText}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Optional Loadout Price Summary Strip */}
                  {includePrice && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orokin/35 bg-orokin/10 px-3 py-2 font-mono text-[10.5px] tabular-nums">
                      <div className="flex items-center gap-1.5 text-orokin">
                        <Coins className="h-3.5 w-3.5 shrink-0" />
                        <span className="font-bold tracking-wider uppercase">
                          {t('price.loadoutTitle')}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-slate-300">
                          {t('price.loadoutFullValue')}:{' '}
                          <strong className="text-orokin-light">
                            {t('price.platSuffix', {
                              price: priceSummary.fullValue.toLocaleString(),
                            })}
                          </strong>
                        </span>
                        <span className="text-slate-300">
                          {t('price.remainingCost')}:{' '}
                          <strong className="text-energy-bright">
                            {t('price.platSuffix', {
                              price: priceSummary.remainingCost.toLocaleString(),
                            })}
                          </strong>
                        </span>
                        {priceSummary.unpricedCount > 0 && (
                          <span className="rounded border border-border-subtle bg-[#07090e]/80 px-1.5 py-0.5 text-[9.5px] text-slate-400">
                            {t('price.unpricedCount', { count: priceSummary.unpricedCount })}
                          </span>
                        )}
                        {priceSummary.dedupedCount > 0 && (
                          <span className="text-[9.5px] font-sans text-slate-400">
                            {t('price.dedupedNote', { count: priceSummary.dedupedCount })}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Stacked Build Cards */}
                <div className="space-y-3">
                  {entries.map((entry) => (
                    <BuildCardSurface
                      key={entry.key}
                      item={entry.item}
                      build={entry.build}
                      calculation={entry.calculation}
                      enemyTarget={enemyTarget}
                      modsById={modsById}
                      rivensById={rivensById}
                      arcanesById={arcanesById}
                      localeStrings={localeStrings}
                      imageMap={imageMap}
                      compact
                      phase2Catalog={phase2Catalog}
                    />
                  ))}
                </div>
              </div>
            )}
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
              {isLoadingImages && entries.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-energy-bright">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Loading card artwork...</span>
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
                disabled={exporting || isLoadingImages || isFetchingPrices || entries.length === 0}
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
