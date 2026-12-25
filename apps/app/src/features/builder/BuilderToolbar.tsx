import * as Slider from '@radix-ui/react-slider';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Sparkles,
  Wand2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { resolveItemForBuild, useBuilderStore } from '../../store/useBuilderStore';
import { t } from '../../i18n';
import { PolarityIcon, getPolarityColorClass } from '../../components/ui/PolarityIcon';

export function BuilderToolbar() {
  const catalog = useBuilderStore((s) => s.catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const calculation = useBuilderStore((s) => s.calculation);
  const polarityEditMode = useBuilderStore((s) => s.polarityEditMode);
  const isOptimizingForma = useBuilderStore((s) => s.isOptimizingForma);
  const formaResult = useBuilderStore((s) => s.formaOptimizationResult);
  const formaError = useBuilderStore((s) => s.formaOptimizerError);

  const toggleReactorOrCatalyst = useBuilderStore((s) => s.toggleReactorOrCatalyst);
  const setItemRank = useBuilderStore((s) => s.setItemRank);
  const togglePolarityEditMode = useBuilderStore((s) => s.togglePolarityEditMode);
  const runFormaOptimizer = useBuilderStore((s) => s.runFormaOptimizer);
  const applyFormaPolarities = useBuilderStore((s) => s.applyFormaPolarities);
  const clearFormaResult = useBuilderStore((s) => s.clearFormaResult);

  if (!activeBuild) return null;

  const item = resolveItemForBuild(catalog, modularCatalog, activeBuild);
  const maxRank = item?.isAdversary || item?.maxRank === 40 ? 40 : 30;
  const isWarframe = activeBuild.itemCategory === 'warframe';

  const capacity = calculation?.capacity ?? {
    used: 0,
    max: activeBuild.hasReactorOrCatalyst ? activeBuild.itemRank * 2 : activeBuild.itemRank,
    remaining: 0,
    isOverCapacity: false,
    formaRequiredEstimate: 0,
    slotDrains: [],
  };

  const ratio = capacity.max > 0 ? Math.min(100, Math.max(0, (capacity.used / capacity.max) * 100)) : 0;
  const warnings = calculation?.warnings ?? [];

  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left controls: Reactor/Catalyst, Rank, Forma Mode */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Reactor / Catalyst Toggle */}
          <button
            type="button"
            onClick={toggleReactorOrCatalyst}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
              activeBuild.hasReactorOrCatalyst
                ? 'border-orokin/50 bg-orokin/15 text-orokin-light'
                : 'border-border-subtle bg-void text-ink-muted hover:border-border-bright'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>{isWarframe ? t('toolbar.reactor') : t('toolbar.catalyst')}</span>
            <span className="font-mono text-[10px] uppercase opacity-80">
              {activeBuild.hasReactorOrCatalyst ? t('toolbar.installed') : t('toolbar.missing')}
            </span>
          </button>

          {/* Item Rank Slider */}
          <div className="flex items-center gap-2 rounded-lg border border-border-subtle bg-void px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-ink-muted">{t('toolbar.rank')}</span>
            <Slider.Root
              className="relative flex h-4 w-20 touch-none items-center select-none sm:w-24"
              value={[Math.min(activeBuild.itemRank, maxRank)]}
              max={maxRank}
              min={0}
              step={1}
              onValueChange={(vals) => {
                const v = vals[0];
                if (v !== undefined) setItemRank(v);
              }}
            >
              <Slider.Track className="relative h-1.5 grow rounded-full bg-surface-hover">
                <Slider.Range className="absolute h-full rounded-full bg-energy" />
              </Slider.Track>
              <Slider.Thumb
                aria-label={t('toolbar.rank')}
                className="block h-3.5 w-3.5 rounded-full border border-energy-bright bg-void shadow-sm focus:outline-none focus:ring-2 focus:ring-energy/50"
              />
            </Slider.Root>
            <span className="w-9 text-right font-mono text-xs font-semibold tabular-nums text-ink">
              {activeBuild.itemRank}/{maxRank}
            </span>
          </div>

          {/* Polarity Forma Edit Toggle */}
          <button
            type="button"
            onClick={togglePolarityEditMode}
            title={t('toolbar.formaModeHint')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
              polarityEditMode
                ? 'border-energy bg-energy/20 text-energy-bright energy-glow'
                : 'border-border-subtle bg-void text-ink-secondary hover:border-border-bright hover:text-ink'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>{t('toolbar.formaMode')}</span>
          </button>

          {/* Auto-Forma Optimizer Button */}
          <button
            type="button"
            onClick={() => void runFormaOptimizer({ allowUmbraForma: true })}
            disabled={isOptimizingForma}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-orokin/45 bg-orokin/15 px-2.5 text-xs font-semibold text-orokin-light transition hover:bg-orokin/25 disabled:opacity-50"
          >
            {isOptimizingForma ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            <span>
              {isOptimizingForma ? t('toolbar.optimizing') : t('toolbar.autoForma')}
            </span>
          </button>
        </div>

        {/* Right: Capacity Bar */}
        <div className="flex min-w-[180px] flex-1 items-center justify-end gap-3 sm:max-w-[260px]">
          <div className="flex-1">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="font-medium text-ink-muted">{t('toolbar.capacity')}</span>
              <div className="flex items-center gap-1.5">
                {capacity.formaRequiredEstimate > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-orokin/15 px-1.5 py-0.5 font-mono text-[10px] text-orokin-light">
                    <Sparkles className="h-2.5 w-2.5" />
                    {t('toolbar.formaEst', { count: capacity.formaRequiredEstimate })}
                  </span>
                )}
                <span
                  className={`font-mono font-bold tabular-nums ${
                    capacity.isOverCapacity
                      ? 'text-mismatch'
                      : capacity.remaining <= 4
                        ? 'text-warn'
                        : 'text-match'
                  }`}
                >
                  {capacity.used} / {capacity.max}
                </span>
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-void">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  capacity.isOverCapacity
                    ? 'bg-mismatch'
                    : capacity.remaining <= 4
                      ? 'bg-warn'
                      : 'bg-gradient-to-r from-energy-dim to-energy-bright'
                }`}
                style={{ width: `${capacity.isOverCapacity ? 100 : ratio}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Forma edit hint */}
      {polarityEditMode && (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-energy/30 bg-energy/10 px-2.5 py-1.5 text-[11px] text-energy-bright">
          <Wrench className="h-3.5 w-3.5 shrink-0" />
          <span>{t('toolbar.formaModeHint')}</span>
        </div>
      )}

      {/* Auto-Forma Optimizer Error */}
      {formaError && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-mismatch/40 bg-mismatch/15 px-2.5 py-1.5 text-xs text-mismatch">
          <span>{formaError}</span>
          <button
            type="button"
            onClick={clearFormaResult}
            aria-label={t('common.dismiss')}
            className="rounded p-0.5 hover:bg-mismatch/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Auto-Forma Optimizer Result Card */}
      {formaResult && (
        <div className="mt-2.5 rounded-lg border border-orokin/40 bg-orokin/10 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-orokin-light" />
              <span className="text-xs font-semibold text-orokin-light">
                {t('toolbar.formaOptimizerTitle')}:
              </span>
              <span className="rounded bg-void px-2 py-0.5 font-mono text-xs font-bold text-ink">
                {t('toolbar.formaCount', { count: formaResult.formaCount })}
              </span>
              <span className="font-mono text-[11px] text-ink-secondary">
                {formaResult.capacityBefore} →{' '}
                <strong className={formaResult.feasible ? 'text-match' : 'text-warn'}>
                  {formaResult.capacityAfter}
                </strong>{' '}
                / {formaResult.maxCapacity}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {formaResult.assignments.length > 0 && (
                <button
                  type="button"
                  onClick={() => applyFormaPolarities(formaResult)}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-match/50 bg-match/20 px-2.5 text-xs font-semibold text-match transition hover:bg-match/30"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{t('toolbar.applyPolarities')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={clearFormaResult}
                aria-label={t('common.dismiss')}
                className="rounded p-1 text-ink-muted hover:bg-void hover:text-ink-secondary"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {formaResult.assignments.length === 0 ? (
            <p className="mt-1.5 text-[11px] text-ink-secondary">
              {t('toolbar.noChangesNeeded')}
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {formaResult.assignments.map((a) => (
                <div
                  key={a.slotIndex}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-void px-2 py-1 font-mono text-[10px] text-ink-secondary"
                >
                  <span className="text-ink-muted">
                    {a.slotIndex === 8 ? t('grid.exilus') : t('toolbar.slotShort', { index: a.slotIndex + 1 })}
                  </span>
                  <PolarityIcon
                    polarity={a.fromPolarity}
                    className={`h-3 w-3 ${getPolarityColorClass(a.fromPolarity)}`}
                  />
                  <ArrowRight className="h-2.5 w-2.5 text-ink-subtle" />
                  <PolarityIcon
                    polarity={a.toPolarity}
                    className={`h-3 w-3 ${getPolarityColorClass(a.toPolarity)}`}
                  />
                  <span className="text-match">
                    {a.drainBefore}→{a.drainAfter}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Active Warnings Strip */}
      {warnings.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {warnings.map((w, idx) => (
            <div
              key={`${w.code}-${idx}`}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium ${
                w.severity === 'error'
                  ? 'border-mismatch/40 bg-mismatch/15 text-mismatch'
                  : w.severity === 'warning'
                    ? 'border-warn/40 bg-warn/15 text-warn'
                    : 'border-energy/35 bg-energy/10 text-energy-bright'
              }`}
            >
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span>{t(w.messageKey, w.params)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
