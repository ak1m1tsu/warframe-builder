import { useMemo } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { BarChart3, Loader2, Sparkles, X } from 'lucide-react';
import type { Arcane, BuildArcaneSlot, BuildModSlot, CapacitySlotDrain, Mod, Polarity, Riven } from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../../store/useBuilderStore';
import { getLocalizedName, t } from '../../i18n';
import { useSlotPriceBadge } from '../pricing/useMarketPrices';
import { ModSlotCard } from './ModSlotCard';

const UNTRADEABLE_BADGE = {
  price: null,
  status: 'untradeable' as const,
  isFallbackRank: false,
  wfmUrl: null,
};

function ModSlotCardWithPrice({
  slot,
  mod,
  riven,
  ...rest
}: {
  slot: BuildModSlot;
  mod?: Mod;
  riven?: Riven;
  slotPolarity: Polarity;
  drainInfo?: CapacitySlotDrain;
  localeStrings: Record<string, string>;
  polarityEditMode: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onCyclePolarity: () => void;
  onRemove: () => void;
  onRankChange: (rank: number) => void;
  onActiveStacksChange?: (stacks: number) => void;
  includeConditionalMods?: boolean;
  onCompareRiven?: () => void;
  label: string;
  orderNumber?: number;
}) {
  const isRiven = Boolean(riven || slot.rivenId || mod?.rarity === 'riven');
  const badge = useSlotPriceBadge(
    'mod',
    isRiven ? undefined : mod?.id,
    isRiven ? undefined : (slot.modRank ?? mod?.maxRank),
  );
  const priceBadge = isRiven ? UNTRADEABLE_BADGE : mod ? badge : undefined;

  return <ModSlotCard slot={slot} mod={mod} riven={riven} priceBadge={priceBadge} {...rest} />;
}

function ArcaneSlotRowWithPrice({
  arcSlot,
  selectedArcane,
  compatibleArcanes,
  localeStrings,
  onAssign,
  onRankChange,
}: {
  arcSlot: BuildArcaneSlot;
  selectedArcane?: Arcane;
  compatibleArcanes: Arcane[];
  localeStrings: Record<string, string>;
  onAssign: (arcaneId: string | undefined) => void;
  onRankChange: (rank: number) => void;
}) {
  const badge = useSlotPriceBadge('arcane', selectedArcane?.id, arcSlot.rank);

  return (
    <div className="flex items-center gap-2 rounded-lg border border-orokin/30 bg-surface-elevated p-2">
      <select
        value={arcSlot.arcaneId ?? ''}
        onChange={(e) => onAssign(e.target.value || undefined)}
        className="min-w-0 flex-1 rounded-md border border-border-subtle bg-void px-2 py-1.5 text-xs text-ink focus:border-orokin focus:outline-none"
      >
        <option value="">{t('grid.emptyArcane')}</option>
        {compatibleArcanes.map((arcane) => (
          <option key={arcane.id} value={arcane.id}>
            {getLocalizedName(arcane, localeStrings)}
          </option>
        ))}
      </select>

      {selectedArcane && (
        <>
          {badge.status === 'priced' && badge.price !== null ? (
            badge.isFallbackRank && badge.usedRank !== undefined ? (
              <Tooltip.Root>
                <Tooltip.Trigger asChild>
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-accent-amber-strong/35 bg-accent-amber-strong/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-accent-amber">
                    <span>~{t('price.platSuffix', { price: badge.price.toLocaleString() })}</span>
                    <span className="text-[9px] text-accent-amber">
                      {t('price.fallbackShort', { rank: badge.usedRank })}
                    </span>
                  </span>
                </Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Content
                    side="top"
                    sideOffset={4}
                    className="z-50 max-w-[200px] rounded border border-border-bright bg-surface-elevated px-2 py-1 text-[10px] text-ink-secondary shadow-xl"
                  >
                    {t('price.fallbackRankTooltip', { rank: badge.usedRank })}
                    <Tooltip.Arrow className="fill-border-bright" />
                  </Tooltip.Content>
                </Tooltip.Portal>
              </Tooltip.Root>
            ) : (
              <span className="shrink-0 rounded border border-orokin/35 bg-orokin/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-orokin-light">
                {t('price.platSuffix', { price: badge.price.toLocaleString() })}
              </span>
            )
          ) : badge.status === 'untradeable' ? (
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <span className="shrink-0 rounded border border-border-subtle bg-void/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-subtle">
                  {t('price.untradeableShort')}
                </span>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  side="top"
                  sideOffset={4}
                  className="z-50 rounded border border-border-bright bg-surface-elevated px-2 py-1 text-[10px] text-ink-secondary shadow-xl"
                >
                  {t('price.untradeable')}
                  <Tooltip.Arrow className="fill-border-bright" />
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>
          ) : (
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <span className="shrink-0 rounded border border-border-subtle bg-void/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-subtle">
                  —
                </span>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  side="top"
                  sideOffset={4}
                  className="z-50 rounded border border-border-bright bg-surface-elevated px-2 py-1 text-[10px] text-ink-secondary shadow-xl"
                >
                  {t('price.noData')}
                  <Tooltip.Arrow className="fill-border-bright" />
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>
          )}

          <select
            value={arcSlot.rank}
            onChange={(e) => onRankChange(Number(e.target.value))}
            aria-label={t('grid.arcaneRank')}
            className="w-14 rounded-md border border-border-subtle bg-void px-1.5 py-1.5 font-mono text-xs text-orokin-light focus:border-orokin focus:outline-none"
          >
            {Array.from({ length: selectedArcane.maxRank + 1 }, (_, r) => (
              <option key={r} value={r}>
                {t('grid.rankShort', { rank: r })}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onAssign(undefined)}
            aria-label={t('grid.clear')}
            className="rounded p-1 text-ink-subtle hover:bg-mismatch/20 hover:text-mismatch"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </div>
  );
}

export function ModGrid() {
  const catalog = useBuilderStore((s) => s.catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const rivens = useBuilderStore((s) => s.rivens);
  const calculation = useBuilderStore((s) => s.calculation);
  const polarityEditMode = useBuilderStore((s) => s.polarityEditMode);
  const selectedSlotIndex = useBuilderStore((s) => s.selectedSlotIndex);

  const isComparingRiven = useBuilderStore((s) => s.isComparingRiven);
  const rivenComparisonResult = useBuilderStore((s) => s.rivenComparisonResult);
  const rivenComparisonError = useBuilderStore((s) => s.rivenComparisonError);

  const setSelectedSlotIndex = useBuilderStore((s) => s.setSelectedSlotIndex);
  const cycleSlotPolarity = useBuilderStore((s) => s.cycleSlotPolarity);
  const removeModFromSlot = useBuilderStore((s) => s.removeModFromSlot);
  const setSlotModRank = useBuilderStore((s) => s.setSlotModRank);
  const setSlotActiveStacks = useBuilderStore((s) => s.setSlotActiveStacks);
  const assignArcane = useBuilderStore((s) => s.assignArcane);
  const setArcaneRank = useBuilderStore((s) => s.setArcaneRank);
  const runRivenComparison = useBuilderStore((s) => s.runRivenComparison);
  const clearRivenComparison = useBuilderStore((s) => s.clearRivenComparison);

  const item = useMemo(
    () => resolveItemForBuild(catalog, modularCatalog, activeBuild),
    [catalog, modularCatalog, activeBuild],
  );

  const modsById = useMemo(
    () => new Map(catalog?.mods.map((m) => [m.id, m]) ?? []),
    [catalog],
  );

  const rivensById = useMemo(
    () => new Map(rivens.map((r) => [r.id, r])),
    [rivens],
  );

  const compatibleArcanes = useMemo<Arcane[]>(() => {
    if (!catalog || !item) return [];
    const targetSlotType = item.category === 'exalted' ? 'melee' : item.category;
    return catalog.arcanes.filter((a) => a.slotType === targetSlotType);
  }, [catalog, item]);

  if (!activeBuild || !item) return null;

  const drainMap = new Map(
    (calculation?.capacity.slotDrains ?? []).map((d) => [d.slotIndex, d]),
  );

  const getSlotPolarity = (slot: BuildModSlot): Polarity => {
    if (slot.polarityOverride) return slot.polarityOverride;
    if (slot.kind === 'aura' || slot.kind === 'stance') {
      return item.auraOrStancePolarity ?? 'none';
    }
    if (slot.kind === 'exilus') {
      return item.exilusPolarity ?? 'none';
    }
    return item.polarities[slot.slotIndex] ?? 'none';
  };

  const rawAuraOrStanceSlot = activeBuild.slots.find((s) => s.slotIndex === 9);
  const isGunCategory =
    activeBuild.itemCategory === 'primary' || activeBuild.itemCategory === 'secondary';
  const auraOrStanceSlot =
    rawAuraOrStanceSlot &&
    (!isGunCategory || rawAuraOrStanceSlot.modId || rawAuraOrStanceSlot.rivenId)
      ? rawAuraOrStanceSlot
      : undefined;
  const exilusSlot = activeBuild.slots.find((s) => s.slotIndex === 8);
  const mainSlots = activeBuild.slots
    .filter((s) => s.kind === 'main')
    .sort((a, b) => a.slotIndex - b.slotIndex);

  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-3 space-y-3">
      {/* Top Row: Aura/Stance + Exilus */}
      {(auraOrStanceSlot || exilusSlot) && (
        <div
          className={
            auraOrStanceSlot && exilusSlot
              ? 'grid grid-cols-1 gap-2.5 sm:grid-cols-2'
              : 'grid grid-cols-1 gap-2.5'
          }
        >
          {auraOrStanceSlot && (
            <ModSlotCardWithPrice
              slot={auraOrStanceSlot}
              mod={auraOrStanceSlot.modId ? modsById.get(auraOrStanceSlot.modId) : undefined}
              slotPolarity={getSlotPolarity(auraOrStanceSlot)}
              drainInfo={drainMap.get(auraOrStanceSlot.slotIndex)}
              localeStrings={localeStrings}
              polarityEditMode={polarityEditMode}
              isSelected={selectedSlotIndex === auraOrStanceSlot.slotIndex}
              onSelect={() =>
                setSelectedSlotIndex(
                  selectedSlotIndex === auraOrStanceSlot.slotIndex
                    ? null
                    : auraOrStanceSlot.slotIndex,
                )
              }
              onCyclePolarity={() => cycleSlotPolarity(auraOrStanceSlot.slotIndex)}
              onRemove={() => removeModFromSlot(auraOrStanceSlot.slotIndex)}
              onRankChange={(r) => setSlotModRank(auraOrStanceSlot.slotIndex, r)}
              onActiveStacksChange={(st) => setSlotActiveStacks(auraOrStanceSlot.slotIndex, st)}
              includeConditionalMods={activeBuild.conditionalSettings.includeConditionalMods}
              label={
                auraOrStanceSlot.kind === 'stance' ? t('grid.stance') : t('grid.aura')
              }
            />
          )}

          {exilusSlot && (
            <ModSlotCardWithPrice
              slot={exilusSlot}
              mod={exilusSlot.modId ? modsById.get(exilusSlot.modId) : undefined}
              slotPolarity={getSlotPolarity(exilusSlot)}
              drainInfo={drainMap.get(exilusSlot.slotIndex)}
              localeStrings={localeStrings}
              polarityEditMode={polarityEditMode}
              isSelected={selectedSlotIndex === exilusSlot.slotIndex}
              onSelect={() =>
                setSelectedSlotIndex(
                  selectedSlotIndex === exilusSlot.slotIndex
                    ? null
                    : exilusSlot.slotIndex,
                )
              }
              onCyclePolarity={() => cycleSlotPolarity(exilusSlot.slotIndex)}
              onRemove={() => removeModFromSlot(exilusSlot.slotIndex)}
              onRankChange={(r) => setSlotModRank(exilusSlot.slotIndex, r)}
              onActiveStacksChange={(st) => setSlotActiveStacks(exilusSlot.slotIndex, st)}
              includeConditionalMods={activeBuild.conditionalSettings.includeConditionalMods}
              label={t('grid.exilus')}
            />
          )}
        </div>
      )}

      {/* 2x4 Main Slots (1-8 order for elemental combining) */}
      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] text-ink-muted">
          <span className="whitespace-nowrap font-semibold tracking-wider uppercase">{t('grid.mainSlotsTitle')}</span>
          <span className="hidden sm:inline">{t('grid.orderHint')}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
          {mainSlots.map((slot, idx) => (
            <ModSlotCardWithPrice
              key={slot.slotIndex}
              slot={slot}
              mod={slot.modId ? modsById.get(slot.modId) : undefined}
              riven={slot.rivenId ? rivensById.get(slot.rivenId) : undefined}
              slotPolarity={getSlotPolarity(slot)}
              drainInfo={drainMap.get(slot.slotIndex)}
              localeStrings={localeStrings}
              polarityEditMode={polarityEditMode}
              isSelected={selectedSlotIndex === slot.slotIndex}
              onSelect={() =>
                setSelectedSlotIndex(
                  selectedSlotIndex === slot.slotIndex ? null : slot.slotIndex,
                )
              }
              onCyclePolarity={() => cycleSlotPolarity(slot.slotIndex)}
              onRemove={() => removeModFromSlot(slot.slotIndex)}
              onRankChange={(r) => setSlotModRank(slot.slotIndex, r)}
              onActiveStacksChange={(st) => setSlotActiveStacks(slot.slotIndex, st)}
              includeConditionalMods={activeBuild.conditionalSettings.includeConditionalMods}
              onCompareRiven={
                slot.rivenId
                  ? () => void runRivenComparison(slot.slotIndex, slot.rivenId)
                  : undefined
              }
              label={t('grid.mainSlot', { index: idx + 1 })}
              orderNumber={idx + 1}
            />
          ))}
        </div>
      </div>

      {/* Riven vs Best Normal Mod Comparison Result */}
      {(isComparingRiven || rivenComparisonResult || rivenComparisonError) && (
        <div className="rounded-lg border border-accent-riven-strong/40 bg-accent-riven-strong/10 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-accent-riven">
              {isComparingRiven ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BarChart3 className="h-3.5 w-3.5" />
              )}
              <span>
                {isComparingRiven ? t('riven.comparing') : t('riven.comparisonTitle')}
              </span>
            </div>
            <button
              type="button"
              onClick={clearRivenComparison}
              aria-label={t('common.dismiss')}
              className="rounded p-0.5 text-ink-muted hover:bg-void hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {rivenComparisonError && (
            <p className="mt-1.5 text-xs text-mismatch">{rivenComparisonError}</p>
          )}

          {rivenComparisonResult && (
            <div className="mt-2 space-y-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-md border border-accent-riven-strong/35 bg-void/70 p-2">
                  <div className="text-[10px] text-accent-riven uppercase">{t('riven.rivenDps')}</div>
                  <div className="font-mono text-sm font-bold text-ink">
                    {Math.round(rivenComparisonResult.rivenDps).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-md border border-border-subtle bg-void/70 p-2">
                  <div className="text-[10px] text-ink-muted uppercase">
                    {(() => {
                      const bestMod = rivenComparisonResult.bestNormalModId
                        ? modsById.get(rivenComparisonResult.bestNormalModId)
                        : undefined;
                      if (bestMod) return getLocalizedName(bestMod, localeStrings);
                      return rivenComparisonResult.bestNormalModName ?? t('riven.bestNormalDps');
                    })()}
                  </div>
                  <div className="font-mono text-sm font-bold text-energy-bright">
                    {Math.round(rivenComparisonResult.bestNormalDps).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-md border border-border-subtle bg-void/70 p-2">
                  <div className="text-[10px] text-ink-muted uppercase">{t('riven.deltaVsNormal')}</div>
                  <div
                    className={`font-mono text-sm font-bold ${
                      rivenComparisonResult.deltaDps >= 0 ? 'text-match' : 'text-mismatch'
                    }`}
                  >
                    {rivenComparisonResult.deltaPercent >= 0 ? '+' : ''}
                    {rivenComparisonResult.deltaPercent.toFixed(1)}%
                  </div>
                </div>
              </div>

              {rivenComparisonResult.topAlternatives.length > 0 && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                    {t('riven.topAlternatives')}
                  </div>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {rivenComparisonResult.topAlternatives.map((alt) => (
                      <div
                        key={alt.modId}
                        className="flex items-center justify-between rounded border border-border-subtle bg-void/60 px-2 py-1 text-[11px]"
                      >
                        <span className="truncate text-ink-secondary">
                          {(() => {
                            const altMod = modsById.get(alt.modId);
                            return altMod ? getLocalizedName(altMod, localeStrings) : alt.modName;
                          })()}
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-ink-muted">
                          {Math.round(alt.dps).toLocaleString()}{' '}
                          <span
                            className={
                              alt.deltaPercentVsRiven >= 0 ? 'text-match' : 'text-mismatch'
                            }
                          >
                            ({alt.deltaPercentVsRiven >= 0 ? '+' : ''}
                            {alt.deltaPercentVsRiven.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Arcane Slots */}
      {activeBuild.arcanes.length > 0 && (
        <div className="border-t border-border-subtle pt-3">
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-orokin uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t('grid.arcanes')}</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {activeBuild.arcanes.map((arcSlot) => {
              const selectedArcane = arcSlot.arcaneId
                ? catalog?.arcanes.find((a) => a.id === arcSlot.arcaneId)
                : undefined;
              return (
                <ArcaneSlotRowWithPrice
                  key={arcSlot.slotIndex}
                  arcSlot={arcSlot}
                  selectedArcane={selectedArcane}
                  compatibleArcanes={compatibleArcanes}
                  localeStrings={localeStrings}
                  onAssign={(arcaneId) => assignArcane(arcSlot.slotIndex, arcaneId)}
                  onRankChange={(rank) => setArcaneRank(arcSlot.slotIndex, rank)}
                />
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
