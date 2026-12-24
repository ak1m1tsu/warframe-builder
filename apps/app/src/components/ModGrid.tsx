import { useMemo } from 'react';
import { BarChart3, Loader2, Sparkles, X } from 'lucide-react';
import type { Arcane, BuildModSlot, Polarity } from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../store/useBuilderStore';
import { getLocalizedName, t } from '../i18n';
import { ModSlotCard } from './ModSlotCard';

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
            <ModSlotCard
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
              label={
                auraOrStanceSlot.kind === 'stance' ? t('grid.stance') : t('grid.aura')
              }
            />
          )}

          {exilusSlot && (
            <ModSlotCard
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
              label={t('grid.exilus')}
            />
          )}
        </div>
      )}

      {/* 2x4 Main Slots (1-8 order for elemental combining) */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
          <span className="font-semibold tracking-wider uppercase">Main Mod Slots (1–8)</span>
          <span className="hidden sm:inline">{t('grid.orderHint')}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {mainSlots.map((slot, idx) => (
            <ModSlotCard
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
        <div className="rounded-lg border border-purple-400/40 bg-purple-500/10 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-purple-200">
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
              aria-label="Dismiss"
              className="rounded p-0.5 text-slate-400 hover:bg-void hover:text-slate-100"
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
                <div className="rounded-md border border-purple-400/35 bg-void/70 p-2">
                  <div className="text-[10px] text-purple-300 uppercase">{t('riven.rivenDps')}</div>
                  <div className="font-mono text-sm font-bold text-slate-100">
                    {Math.round(rivenComparisonResult.rivenDps).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-md border border-border-subtle bg-void/70 p-2">
                  <div className="text-[10px] text-slate-400 uppercase">
                    {rivenComparisonResult.bestNormalModName ?? t('riven.bestNormalDps')}
                  </div>
                  <div className="font-mono text-sm font-bold text-energy-bright">
                    {Math.round(rivenComparisonResult.bestNormalDps).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-md border border-border-subtle bg-void/70 p-2">
                  <div className="text-[10px] text-slate-400 uppercase">Delta vs Normal</div>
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
                  <div className="mb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    {t('riven.topAlternatives')}
                  </div>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {rivenComparisonResult.topAlternatives.map((alt) => (
                      <div
                        key={alt.modId}
                        className="flex items-center justify-between rounded border border-border-subtle bg-void/60 px-2 py-1 text-[11px]"
                      >
                        <span className="truncate text-slate-200">{alt.modName}</span>
                        <span className="ml-2 shrink-0 font-mono text-slate-400">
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
                <div
                  key={arcSlot.slotIndex}
                  className="flex items-center gap-2 rounded-lg border border-orokin/30 bg-surface-elevated p-2"
                >
                  <select
                    value={arcSlot.arcaneId ?? ''}
                    onChange={(e) =>
                      assignArcane(
                        arcSlot.slotIndex,
                        e.target.value || undefined,
                      )
                    }
                    className="min-w-0 flex-1 rounded-md border border-border-subtle bg-void px-2 py-1.5 text-xs text-slate-100 focus:border-orokin focus:outline-none"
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
                      <select
                        value={arcSlot.rank}
                        onChange={(e) =>
                          setArcaneRank(arcSlot.slotIndex, Number(e.target.value))
                        }
                        aria-label="Arcane Rank"
                        className="w-14 rounded-md border border-border-subtle bg-void px-1.5 py-1.5 font-mono text-xs text-orokin-light focus:border-orokin focus:outline-none"
                      >
                        {Array.from(
                          { length: selectedArcane.maxRank + 1 },
                          (_, r) => (
                            <option key={r} value={r}>
                              R{r}
                            </option>
                          ),
                        )}
                      </select>
                      <button
                        type="button"
                        onClick={() => assignArcane(arcSlot.slotIndex, undefined)}
                        aria-label={t('grid.clear')}
                        className="rounded p-1 text-slate-500 hover:bg-mismatch/20 hover:text-mismatch"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
