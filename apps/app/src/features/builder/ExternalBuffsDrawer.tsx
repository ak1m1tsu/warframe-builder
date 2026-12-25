import { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronDown, ChevronRight, Flame, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  BUFF_REGISTRY,
  DEFAULT_CRITICAL_SURGE_METERS,
  DEFAULT_FURIOUS_JAVELIN_ENEMIES,
  DEFAULT_THERMAL_TRANSFER_ELEMENT,
  applySharedBuffToExternalBuffs,
  mergeExternalBuffs,
  resolveBuffScaledValue,
  type BuffGroup,
  type CombiningElementalBuffs,
  type ExternalBuffParams,
  type ExternalBuffs,
  type ItemCategory,
  type StandaloneElementalBuffs,
  type ThermalTransferElement,
} from '@wf-builder/data';
import { useBuilderStore } from '../../store/useBuilderStore';
import { t } from '../../i18n';
import {
  getLocalizedBuffGroup,
  getLocalizedBuffLabel,
  getLocalizedBuffNote,
  getLocalizedBuffScope,
} from '../../i18n/labels';

interface ExternalBuffsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type ScalarBuffKey =
  | 'roarPercent'
  | 'nourishViralPercent'
  | 'eclipsePercent'
  | 'flatCritChance'
  | 'additiveCritChance'
  | 'critDamageAdditive'
  | 'baseDamagePercent'
  | 'fireRatePercent'
  | 'reloadSpeedPercent'
  | 'multishotPercent';

interface BuffFieldDef {
  key: ScalarBuffKey;
  labelKey: string;
  accent: string;
  placeholder: string;
  step?: number;
}

const BUFF_FIELDS: BuffFieldDef[] = [
  { key: 'roarPercent', labelKey: 'buffs.roar', accent: 'text-orokin-light', placeholder: '30', step: 5 },
  { key: 'nourishViralPercent', labelKey: 'buffs.nourishViral', accent: 'text-dmg-viral', placeholder: '45', step: 5 },
  { key: 'eclipsePercent', labelKey: 'buffs.eclipse', accent: 'text-accent-amber', placeholder: '150', step: 10 },
  { key: 'baseDamagePercent', labelKey: 'buffs.baseDamage', accent: 'text-ink', placeholder: '165', step: 10 },
  { key: 'fireRatePercent', labelKey: 'buffs.fireRate', accent: 'text-accent-sky', placeholder: '60', step: 5 },
  { key: 'reloadSpeedPercent', labelKey: 'buffs.reloadSpeed', accent: 'text-accent-sky', placeholder: '30', step: 5 },
  { key: 'multishotPercent', labelKey: 'buffs.multishot', accent: 'text-match', placeholder: '60', step: 5 },
  { key: 'flatCritChance', labelKey: 'buffs.flatCrit', accent: 'text-energy-bright', placeholder: '45', step: 5 },
  { key: 'additiveCritChance', labelKey: 'buffs.additiveCrit', accent: 'text-accent-sky', placeholder: '200', step: 10 },
  { key: 'critDamageAdditive', labelKey: 'buffs.critDamageAdd', accent: 'text-accent-orange', placeholder: '200', step: 10 },
];

const ELEMENT_TEXT_CLASS: Record<
  keyof StandaloneElementalBuffs | keyof CombiningElementalBuffs,
  string
> = {
  heat: 'text-dmg-heat',
  cold: 'text-dmg-cold',
  electricity: 'text-dmg-electricity',
  viral: 'text-dmg-viral',
  toxin: 'text-dmg-toxin',
  void: 'text-dmg-void',
  corrosive: 'text-dmg-corrosive',
  radiation: 'text-dmg-radiation',
  blast: 'text-dmg-blast',
};

const COMBINING_ELEMENTS: readonly (keyof CombiningElementalBuffs)[] = [
  'heat',
  'cold',
  'electricity',
] as const;

const STANDALONE_ELEMENTS: readonly (keyof StandaloneElementalBuffs)[] = [
  'heat',
  'cold',
  'viral',
  'toxin',
  'void',
  'corrosive',
  'radiation',
  'blast',
] as const;

const BUFF_GROUPS: readonly BuffGroup[] = [
  'multipliers',
  'combining_elemental',
  'standalone_elemental',
  'fire_rate_crit',
] as const;

interface ManualPercentDraft {
  scalars: Partial<Record<ScalarBuffKey, number>>;
  combining: Partial<Record<keyof CombiningElementalBuffs, number>>;
  standalone: Partial<Record<keyof StandaloneElementalBuffs, number>>;
}

function roundPct(decimal: number): number | undefined {
  if (!Number.isFinite(decimal) || Math.abs(decimal) < 1e-7) return undefined;
  return Math.round(decimal * 10000) / 100;
}

function computePresetBuffsDecimal(
  params: ExternalBuffParams | undefined,
  weaponCategory: ItemCategory | undefined,
): ExternalBuffs {
  const activeIds = params?.activePresetIds ?? [];
  if (activeIds.length === 0) return {};
  const helminthSet = new Set(params?.helminthPresetIds ?? []);
  const strength = (params?.abilityStrengthPercent ?? 100) / 100;
  const result: ExternalBuffs = {};
  for (const id of activeIds) {
    applySharedBuffToExternalBuffs(result, id, {
      abilityStrength: strength,
      isHelminth: helminthSet.has(id),
      weaponCategory,
      params,
    });
  }
  return result;
}

function extractManualPercentDraft(
  existing: ExternalBuffs | undefined,
  weaponCategory: ItemCategory | undefined,
): ManualPercentDraft {
  if (!existing) {
    return { scalars: {}, combining: {}, standalone: {} };
  }
  const preset = computePresetBuffsDecimal(existing.params, weaponCategory);

  const scalars: Partial<Record<ScalarBuffKey, number>> = {};
  for (const field of BUFF_FIELDS) {
    const diff = (existing[field.key] ?? 0) - (preset[field.key] ?? 0);
    const pct = roundPct(diff);
    if (pct !== undefined) scalars[field.key] = pct;
  }

  const combining: Partial<Record<keyof CombiningElementalBuffs, number>> = {};
  for (const el of COMBINING_ELEMENTS) {
    const diff =
      (existing.combiningElementalBuffs?.[el] ?? 0) -
      (preset.combiningElementalBuffs?.[el] ?? 0);
    const pct = roundPct(diff);
    if (pct !== undefined) combining[el] = pct;
  }

  const standalone: Partial<Record<keyof StandaloneElementalBuffs, number>> = {};
  for (const el of STANDALONE_ELEMENTS) {
    const diff =
      (existing.standaloneElementalBuffs?.[el] ?? 0) -
      (preset.standaloneElementalBuffs?.[el] ?? 0);
    const pct = roundPct(diff);
    if (pct !== undefined) standalone[el] = pct;
  }

  return { scalars, combining, standalone };
}

function formatScaledPercent(decimal: number): string {
  const pct = decimal * 100;
  const rounded = Math.abs(pct) < 10 ? Number(pct.toFixed(1)) : Math.round(pct);
  return `${rounded >= 0 ? '+' : ''}${rounded}%`;
}

function hasAnyBuffValue(buffs: ExternalBuffs): boolean {
  for (const f of BUFF_FIELDS) {
    if (typeof buffs[f.key] === 'number' && Math.abs(buffs[f.key]!) > 1e-9) return true;
  }
  if (buffs.combiningElementalBuffs) {
    for (const v of Object.values(buffs.combiningElementalBuffs)) {
      if (typeof v === 'number' && Math.abs(v) > 1e-9) return true;
    }
  }
  if (buffs.standaloneElementalBuffs) {
    for (const v of Object.values(buffs.standaloneElementalBuffs)) {
      if (typeof v === 'number' && Math.abs(v) > 1e-9) return true;
    }
  }
  return Boolean(buffs.damageReductionSources && buffs.damageReductionSources.length > 0);
}

function cleanZeroFields(buffs: ExternalBuffs): ExternalBuffs {
  const cleaned: ExternalBuffs = {};
  for (const f of BUFF_FIELDS) {
    const val = buffs[f.key];
    if (typeof val === 'number' && Number.isFinite(val) && Math.abs(val) > 1e-9) {
      cleaned[f.key] = Math.round(val * 1_000_000) / 1_000_000;
    }
  }
  if (buffs.abilityStrengthFlat && Math.abs(buffs.abilityStrengthFlat) > 1e-9) {
    cleaned.abilityStrengthFlat = buffs.abilityStrengthFlat;
  }
  if (buffs.combiningElementalBuffs) {
    const comb: CombiningElementalBuffs = {};
    for (const el of COMBINING_ELEMENTS) {
      const val = buffs.combiningElementalBuffs[el];
      if (typeof val === 'number' && Number.isFinite(val) && Math.abs(val) > 1e-9) {
        comb[el] = Math.round(val * 1_000_000) / 1_000_000;
      }
    }
    if (Object.keys(comb).length > 0) cleaned.combiningElementalBuffs = comb;
  }
  if (buffs.standaloneElementalBuffs) {
    const stand: StandaloneElementalBuffs = {};
    for (const el of STANDALONE_ELEMENTS) {
      const val = buffs.standaloneElementalBuffs[el];
      if (typeof val === 'number' && Number.isFinite(val) && Math.abs(val) > 1e-9) {
        stand[el] = Math.round(val * 1_000_000) / 1_000_000;
      }
    }
    if (Object.keys(stand).length > 0) cleaned.standaloneElementalBuffs = stand;
  }
  if (buffs.damageReductionSources && buffs.damageReductionSources.length > 0) {
    cleaned.damageReductionSources = buffs.damageReductionSources;
  }
  return cleaned;
}

export function ExternalBuffsDrawer({ open, onOpenChange }: ExternalBuffsDrawerProps) {
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const setStandaloneBuffs = useBuilderStore((s) => s.setStandaloneBuffs);
  const clearStandaloneBuffs = useBuilderStore((s) => s.clearStandaloneBuffs);

  const weaponCategory = activeBuild?.itemCategory;

  const [manual, setManual] = useState<ManualPercentDraft>({
    scalars: {},
    combining: {},
    standalone: {},
  });
  const [params, setParams] = useState<ExternalBuffParams>({
    abilityStrengthPercent: 100,
    activePresetIds: [],
    helminthPresetIds: [],
  });
  const [showCustomElements, setShowCustomElements] = useState(false);

  useEffect(() => {
    if (open) {
      const existing = activeBuild?.standaloneBuffs;
      const nextManual = extractManualPercentDraft(existing, weaponCategory);
      setManual(nextManual);
      setParams({
        abilityStrengthPercent: existing?.params?.abilityStrengthPercent ?? 100,
        activePresetIds: [...(existing?.params?.activePresetIds ?? [])],
        helminthPresetIds: [...(existing?.params?.helminthPresetIds ?? [])],
        thermalTransferElement: existing?.params?.thermalTransferElement,
        furiousJavelinEnemies: existing?.params?.furiousJavelinEnemies,
        criticalSurgeMeters: existing?.params?.criticalSurgeMeters,
      });
      setShowCustomElements(
        Object.keys(nextManual.combining).length > 0 ||
          Object.keys(nextManual.standalone).length > 0,
      );
    }
  }, [open, activeBuild, weaponCategory]);

  const activePresetSet = useMemo(
    () => new Set(params.activePresetIds ?? []),
    [params.activePresetIds],
  );
  const helminthPresetSet = useMemo(
    () => new Set(params.helminthPresetIds ?? []),
    [params.helminthPresetIds],
  );
  const strengthPct = params.abilityStrengthPercent ?? 100;

  const togglePreset = (buffId: string) => {
    setParams((prev) => {
      const next = new Set(prev.activePresetIds ?? []);
      if (next.has(buffId)) next.delete(buffId);
      else next.add(buffId);
      return { ...prev, activePresetIds: Array.from(next) };
    });
  };

  const toggleHelminth = (buffId: string) => {
    setParams((prev) => {
      const next = new Set(prev.helminthPresetIds ?? []);
      if (next.has(buffId)) next.delete(buffId);
      else next.add(buffId);
      return { ...prev, helminthPresetIds: Array.from(next) };
    });
  };

  const handleApply = () => {
    const manualDecimals: ExternalBuffs = {};
    for (const f of BUFF_FIELDS) {
      const pct = manual.scalars[f.key];
      if (typeof pct === 'number' && Number.isFinite(pct) && pct !== 0) {
        manualDecimals[f.key] = pct / 100;
      }
    }

    const comb: CombiningElementalBuffs = {};
    for (const el of COMBINING_ELEMENTS) {
      const pct = manual.combining[el];
      if (typeof pct === 'number' && Number.isFinite(pct) && pct !== 0) {
        comb[el] = pct / 100;
      }
    }
    if (Object.keys(comb).length > 0) {
      manualDecimals.combiningElementalBuffs = comb;
    }

    const stand: StandaloneElementalBuffs = {};
    for (const el of STANDALONE_ELEMENTS) {
      const pct = manual.standalone[el];
      if (typeof pct === 'number' && Number.isFinite(pct) && pct !== 0) {
        stand[el] = pct / 100;
      }
    }
    if (Object.keys(stand).length > 0) {
      manualDecimals.standaloneElementalBuffs = stand;
    }

    const presetDecimals = computePresetBuffsDecimal(params, weaponCategory);
    const merged = cleanZeroFields(mergeExternalBuffs(presetDecimals, manualDecimals));

    const activePresetIds = params.activePresetIds ?? [];
    const helminthPresetIds = (params.helminthPresetIds ?? []).filter((id) =>
      activePresetIds.includes(id),
    );
    const nextParams: ExternalBuffParams = {};
    if (activePresetIds.length > 0) {
      nextParams.activePresetIds = activePresetIds;
      nextParams.abilityStrengthPercent = strengthPct;
    } else if (strengthPct !== 100) {
      nextParams.abilityStrengthPercent = strengthPct;
    }
    if (helminthPresetIds.length > 0) {
      nextParams.helminthPresetIds = helminthPresetIds;
    }
    if (params.thermalTransferElement !== undefined) {
      nextParams.thermalTransferElement = params.thermalTransferElement;
    }
    if (params.furiousJavelinEnemies !== undefined) {
      nextParams.furiousJavelinEnemies = params.furiousJavelinEnemies;
    }
    if (params.criticalSurgeMeters !== undefined) {
      nextParams.criticalSurgeMeters = params.criticalSurgeMeters;
    }

    if (hasAnyBuffValue(merged) || Object.keys(nextParams).length > 0) {
      if (Object.keys(nextParams).length > 0) {
        merged.params = nextParams;
      }
      setStandaloneBuffs(merged);
    } else {
      setStandaloneBuffs(undefined);
    }
    onOpenChange(false);
  };

  const handleReset = () => {
    setManual({ scalars: {}, combining: {}, standalone: {} });
    setParams({
      abilityStrengthPercent: 100,
      activePresetIds: [],
      helminthPresetIds: [],
    });
    clearStandaloneBuffs();
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 dialog-overlay backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[88vh] w-[94vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-bright bg-surface p-4 shadow-2xl">
          <div className="mb-1 flex shrink-0 items-center justify-between">
            <Dialog.Title className="flex items-center gap-2 text-base font-semibold tracking-wide text-orokin">
              <Flame className="h-4 w-4" />
              <span>{t('buffs.title')}</span>
            </Dialog.Title>
            <Dialog.Close
              aria-label={t('common.close')}
              className="rounded-md p-1 text-ink-muted hover:bg-surface-hover hover:text-ink"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mb-3 shrink-0 text-xs text-ink-muted">
            {t('buffs.subtitle')}
          </Dialog.Description>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
            {/* Section 1: Preset Abilities from BUFF_REGISTRY */}
            <section className="space-y-2.5 rounded-lg border border-border-subtle bg-void/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-orokin uppercase">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t('buffs.presetsTitle')}</span>
                </div>
                <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
                  <span className="text-[11px] font-medium text-ink-muted">
                    {t('buffs.abilityStrength')}
                  </span>
                  <input
                    type="number"
                    min={10}
                    max={1000}
                    step={10}
                    value={strengthPct}
                    aria-label={t('buffs.abilityStrength')}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setParams((prev) => ({
                        ...prev,
                        abilityStrengthPercent: Number.isFinite(val)
                          ? Math.max(10, Math.min(1000, val))
                          : 100,
                      }));
                    }}
                    className="h-7 w-16 rounded-md border border-border-subtle bg-surface px-2 text-center font-mono text-xs tabular-nums text-orokin-light focus:border-orokin focus:outline-none"
                  />
                  <span className="font-mono text-[11px] text-ink-subtle">%</span>
                </label>
              </div>

              <div className="space-y-2.5">
                {BUFF_GROUPS.map((group) => {
                  const defs = BUFF_REGISTRY.filter((d) => d.group === group);
                  if (defs.length === 0) return null;
                  return (
                    <div key={group} className="space-y-1.5">
                      <div className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                        {getLocalizedBuffGroup(group)}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {defs.map((def) => {
                          const isActive = activePresetSet.has(def.id);
                          const isHelminth = helminthPresetSet.has(def.id);
                          const scaledVal = resolveBuffScaledValue(def, {
                            abilityStrength: strengthPct / 100,
                            isHelminth,
                            weaponCategory,
                            params,
                          });
                          const scopeMismatch = Boolean(
                            weaponCategory &&
                              def.scope &&
                              def.scope !== 'all' &&
                              def.scope !== weaponCategory,
                          );
                          const isThermal = def.id === 'thermal-transfer';
                          const isFurious = def.id === 'furious-javelin';
                          const isCriticalSurge = def.id === 'critical-surge';

                          return (
                            <div
                              key={def.id}
                              className={`flex flex-col gap-1 rounded-lg border p-1.5 transition ${
                                isActive
                                  ? 'border-orokin/55 bg-orokin/10'
                                  : 'border-border-subtle bg-surface-elevated/80'
                              } ${scopeMismatch ? 'opacity-50' : ''}`}
                            >
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-pressed={isActive}
                                  onClick={() => togglePreset(def.id)}
                                  title={getLocalizedBuffNote(def.id, def.notes)}
                                  className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 text-left text-[11px] font-semibold transition ${
                                    isActive
                                      ? 'text-orokin-light'
                                      : 'text-ink-secondary hover:text-orokin-light'
                                  }`}
                                >
                                  <span>{getLocalizedBuffLabel(def.id, def.label)}</span>
                                  <span className="font-mono text-[10px] tabular-nums text-energy-bright">
                                    {formatScaledPercent(scaledVal)}
                                  </span>
                                </button>
                                {def.helminthValue !== undefined && (
                                  <button
                                    type="button"
                                    aria-pressed={isHelminth}
                                    onClick={() => toggleHelminth(def.id)}
                                    title={t('buffs.helminthHint')}
                                    className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase transition ${
                                      isHelminth
                                        ? 'border-accent-riven-strong/60 bg-accent-riven-strong/20 text-accent-riven'
                                        : 'border-border-subtle bg-void text-ink-subtle hover:border-border-bright hover:text-ink-secondary'
                                    }`}
                                  >
                                    {t('buffs.helminth')}
                                  </button>
                                )}
                                {def.scope && def.scope !== 'all' && (
                                  <span className="rounded bg-void px-1 py-0.5 text-[8.5px] font-semibold text-ink-subtle uppercase">
                                    {getLocalizedBuffScope(def.scope)}
                                  </span>
                                )}
                              </div>

                              {/* Variable sub-controls when active */}
                              {isActive && isThermal && (
                                <div className="flex items-center gap-1 px-1.5 pb-0.5 text-[10px]">
                                  <span className="text-ink-muted">{t('config.element')}:</span>
                                  <select
                                    value={
                                      params.thermalTransferElement ??
                                      DEFAULT_THERMAL_TRANSFER_ELEMENT
                                    }
                                    aria-label={t('buffs.thermalElementAria')}
                                    onChange={(e) =>
                                      setParams((prev) => ({
                                        ...prev,
                                        thermalTransferElement: e.target
                                          .value as ThermalTransferElement,
                                      }))
                                    }
                                    className="rounded border border-border-subtle bg-void px-1.5 py-0.5 text-[10px] text-ink focus:border-orokin focus:outline-none"
                                  >
                                    {(['cold', 'heat', 'blast'] as const).map((el) => (
                                      <option key={el} value={el}>
                                        {t(`dmg.${el}`)}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                              {isActive && isFurious && (
                                <label className="flex items-center gap-1.5 px-1.5 pb-0.5 text-[10px] text-ink-muted">
                                  <span>{t('buffs.enemiesHit')}:</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step={1}
                                    aria-label={t('buffs.furiousEnemiesAria')}
                                    value={
                                      params.furiousJavelinEnemies ??
                                      DEFAULT_FURIOUS_JAVELIN_ENEMIES
                                    }
                                    onChange={(e) =>
                                      setParams((prev) => ({
                                        ...prev,
                                        furiousJavelinEnemies: Math.max(
                                          0,
                                          Math.min(100, Math.round(Number(e.target.value) || 0)),
                                        ),
                                      }))
                                    }
                                    className="h-5 w-12 rounded border border-border-subtle bg-void px-1 text-center font-mono text-[10px] text-ink focus:border-orokin focus:outline-none"
                                  />
                                </label>
                              )}
                              {isActive && isCriticalSurge && (
                                <label className="flex items-center gap-1.5 px-1.5 pb-0.5 text-[10px] text-ink-muted">
                                  <span>{t('buffs.metersTraveled')}:</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={200}
                                    step={1}
                                    aria-label={t('buffs.criticalSurgeMetersAria')}
                                    value={
                                      params.criticalSurgeMeters ??
                                      DEFAULT_CRITICAL_SURGE_METERS
                                    }
                                    onChange={(e) =>
                                      setParams((prev) => ({
                                        ...prev,
                                        criticalSurgeMeters: Math.max(
                                          0,
                                          Math.min(200, Number(e.target.value) || 0),
                                        ),
                                      }))
                                    }
                                    className="h-5 w-12 rounded border border-border-subtle bg-void px-1 text-center font-mono text-[10px] text-ink focus:border-orokin focus:outline-none"
                                  />
                                  <span className="font-mono text-[9.5px] text-energy-bright">
                                    {t('buffs.metersCapHint', { value: formatScaledPercent(scaledVal) })}
                                  </span>
                                </label>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Section 2: Manual Custom Numeric Overrides */}
            <section className="space-y-2.5">
              <div className="text-[11px] font-bold tracking-wider text-ink-secondary uppercase">
                {t('buffs.customTitle')}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {BUFF_FIELDS.map((field) => {
                  const val = manual.scalars[field.key];
                  return (
                    <label
                      key={field.key}
                      className="flex flex-col gap-1 rounded-lg border border-border-subtle bg-surface-elevated p-2"
                    >
                      <span className={`text-[11px] font-semibold ${field.accent}`}>
                        {t(field.labelKey)}
                      </span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step={field.step ?? 1}
                          aria-label={t(field.labelKey)}
                          value={val !== undefined ? val : ''}
                          placeholder={t('buffs.placeholderExample', { val: field.placeholder })}
                          onChange={(e) => {
                            const txt = e.target.value;
                            setManual((prev) => ({
                              ...prev,
                              scalars: {
                                ...prev.scalars,
                                [field.key]: txt === '' ? undefined : Number(txt),
                              },
                            }));
                          }}
                          className="h-8 w-full rounded-md border border-border-subtle bg-void px-2 font-mono text-xs tabular-nums text-ink placeholder:text-ink-faint focus:border-orokin focus:outline-none"
                        />
                        <span className="font-mono text-[11px] text-ink-subtle">%</span>
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Collapsible custom elemental buffs */}
              <div className="rounded-lg border border-border-subtle bg-void/40 p-2">
                <button
                  type="button"
                  onClick={() => setShowCustomElements((v) => !v)}
                  className="flex w-full items-center justify-between text-left text-[11px] font-semibold text-ink-secondary hover:text-orokin-light"
                >
                  <span>{t('buffs.customElementals')}</span>
                  {showCustomElements ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
                {showCustomElements && (
                  <div className="mt-2.5 space-y-2.5 border-t border-border-subtle pt-2.5">
                    <div>
                      <div className="mb-1 text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                        {getLocalizedBuffGroup('combining_elemental')}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {COMBINING_ELEMENTS.map((el) => (
                          <label key={`comb-${el}`} className="flex flex-col gap-0.5 text-[10px]">
                            <span className={`font-semibold ${ELEMENT_TEXT_CLASS[el]}`}>
                              {t(`dmg.${el}`)}
                            </span>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step={5}
                                aria-label={t('buffs.combiningAria', { element: t(`dmg.${el}`) })}
                                value={manual.combining[el] ?? ''}
                                placeholder="0"
                                onChange={(e) => {
                                  const txt = e.target.value;
                                  setManual((prev) => ({
                                    ...prev,
                                    combining: {
                                      ...prev.combining,
                                      [el]: txt === '' ? undefined : Number(txt),
                                    },
                                  }));
                                }}
                                className="h-7 w-full rounded border border-border-subtle bg-surface px-1.5 font-mono text-[11px] text-ink focus:border-orokin focus:outline-none"
                              />
                              <span className="font-mono text-ink-subtle">%</span>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                        {getLocalizedBuffGroup('standalone_elemental')}
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {STANDALONE_ELEMENTS.map((el) => (
                          <label key={`stand-${el}`} className="flex flex-col gap-0.5 text-[10px]">
                            <span className={`font-semibold ${ELEMENT_TEXT_CLASS[el]}`}>
                              {t(`dmg.${el}`)}
                            </span>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step={5}
                                aria-label={t('buffs.standaloneAria', { element: t(`dmg.${el}`) })}
                                value={manual.standalone[el] ?? ''}
                                placeholder="0"
                                onChange={(e) => {
                                  const txt = e.target.value;
                                  setManual((prev) => ({
                                    ...prev,
                                    standalone: {
                                      ...prev.standalone,
                                      [el]: txt === '' ? undefined : Number(txt),
                                    },
                                  }));
                                }}
                                className="h-7 w-full rounded border border-border-subtle bg-surface px-1.5 font-mono text-[11px] text-ink focus:border-orokin focus:outline-none"
                              />
                              <span className="font-mono text-ink-subtle">%</span>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>

          <div className="mt-4 flex shrink-0 items-center justify-between gap-2 border-t border-border-subtle pt-3">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-void px-3 text-xs font-medium text-ink-secondary transition hover:border-mismatch/50 hover:text-mismatch"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('buffs.reset')}</span>
            </button>
            <div className="flex items-center gap-2">
              <Dialog.Close className="h-8 rounded-lg border border-border-subtle bg-surface-elevated px-3 text-xs font-medium text-ink-secondary hover:bg-surface-hover">
                {t('common.cancel')}
              </Dialog.Close>
              <button
                type="button"
                onClick={handleApply}
                className="h-8 rounded-lg border border-orokin/50 bg-orokin/20 px-3.5 text-xs font-semibold text-orokin-light transition hover:bg-orokin/30"
              >
                {t('buffs.apply')}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
