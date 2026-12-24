import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  computeRivenBounds,
  validateRiven,
  type RivenComparisonResult,
} from '@wf-builder/engine';
import type {
  Polarity,
  Riven,
  RivenStatEntry,
  RivenWeaponClass,
  StatKey,
} from '@wf-builder/data';
import { useBuilderStore } from '../store/useBuilderStore';
import { createEmptyBuild, generateBuildId } from '../data/loader';
import { t } from '../i18n';
import { sendWorkerRequest } from '../workers/workerClient';
import { PolarityIcon, getPolarityColorClass } from './PolarityIcon';

const RIVEN_POLARITIES: readonly Polarity[] = [
  'madurai',
  'vazarin',
  'naramon',
  'zenurik',
  'unairu',
] as const;

const STAT_OPTIONS: readonly { key: StatKey; label: string }[] = [
  { key: 'damage', label: 'Damage' },
  { key: 'multishot', label: 'Multishot' },
  { key: 'critChance', label: 'Critical Chance' },
  { key: 'critMultiplier', label: 'Critical Damage' },
  { key: 'statusChance', label: 'Status Chance' },
  { key: 'statusDuration', label: 'Status Duration' },
  { key: 'fireRate', label: 'Fire Rate' },
  { key: 'attackSpeed', label: 'Attack Speed' },
  { key: 'heat', label: 'Heat' },
  { key: 'cold', label: 'Cold' },
  { key: 'electricity', label: 'Electricity' },
  { key: 'toxin', label: 'Toxin' },
  { key: 'impact', label: 'Impact' },
  { key: 'puncture', label: 'Puncture' },
  { key: 'slash', label: 'Slash' },
  { key: 'reloadSpeed', label: 'Reload Speed' },
  { key: 'magazineCapacity', label: 'Magazine Capacity' },
  { key: 'punchThrough', label: 'Punch Through' },
  { key: 'meleeRange', label: 'Range' },
  { key: 'initialCombo', label: 'Initial Combo' },
  { key: 'comboDuration', label: 'Combo Duration' },
  { key: 'factionGrineer', label: 'Damage vs Grineer' },
  { key: 'factionCorpus', label: 'Damage vs Corpus' },
  { key: 'factionInfested', label: 'Damage vs Infested' },
];

function inferRivenClass(subCategory: string, category: string): RivenWeaponClass {
  const sc = subCategory.toLowerCase();
  if (category === 'melee' || sc.includes('melee') || sc.includes('sword') || sc.includes('blade')) {
    return sc.includes('zaw') ? 'zaw' : 'melee';
  }
  if (sc.includes('shotgun')) return 'shotgun';
  if (category === 'secondary' || sc.includes('pistol')) {
    return sc.includes('kitgun') ? 'kitgun' : 'pistol';
  }
  return 'rifle';
}

function createDraftRiven(weaponFamily: string): Riven {
  return {
    id: generateBuildId(),
    name: `${weaponFamily} Crita-Visi`,
    weaponFamily,
    polarity: 'madurai',
    rank: 8,
    drain: 18,
    masteryReq: 8,
    rerolls: 0,
    stats: [
      { stat: 'damage', value: 1.5, isNegative: false },
      { stat: 'critChance', value: 1.4, isNegative: false },
    ],
  };
}

export function RivensPage() {
  const catalog = useBuilderStore((s) => s.catalog);
  const phase2Catalog = useBuilderStore((s) => s.phase2Catalog);
  const rivens = useBuilderStore((s) => s.rivens);
  const enemyTarget = useBuilderStore((s) => s.enemyTarget);
  const saveRiven = useBuilderStore((s) => s.saveRiven);
  const deleteRiven = useBuilderStore((s) => s.deleteRiven);

  const weaponFamilies = useMemo(() => {
    const map = new Map<
      string,
      { family: string; disposition: number; rivenClass: RivenWeaponClass; weaponId: string }
    >();
    for (const w of catalog?.weapons ?? []) {
      if (w.category === 'exalted') continue;
      const fam = w.rivenFamily ?? w.name;
      if (!map.has(fam)) {
        map.set(fam, {
          family: fam,
          disposition: w.disposition ?? 1.0,
          rivenClass: inferRivenClass(w.subCategory, w.category),
          weaponId: w.id,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.family.localeCompare(b.family));
  }, [catalog]);

  const [draft, setDraft] = useState<Riven>(() =>
    createDraftRiven(weaponFamilies[0]?.family ?? 'Braton'),
  );
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareResult, setCompareResult] = useState<RivenComparisonResult | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);

  const familyMeta = useMemo(
    () =>
      weaponFamilies.find((f) => f.family === draft.weaponFamily) ?? {
        family: draft.weaponFamily,
        disposition: 1.0,
        rivenClass: 'rifle' as RivenWeaponClass,
        weaponId: catalog?.weapons[0]?.id ?? '',
      },
    [weaponFamilies, draft.weaponFamily, catalog],
  );

  const positives = draft.stats.filter((s) => !s.isNegative);
  const negative = draft.stats.find((s) => s.isNegative);
  const comboKey = `${positives.length}+${negative ? 1 : 0}` as '2+0' | '2+1' | '3+0' | '3+1';

  const validation = useMemo(() => {
    try {
      return validateRiven(
        draft,
        familyMeta.rivenClass,
        familyMeta.disposition,
        phase2Catalog?.rivenBaseStats,
      );
    } catch {
      return { valid: false, combo: comboKey, violations: [] };
    }
  }, [draft, familyMeta, phase2Catalog, comboKey]);

  const boundsByStat = useMemo(() => {
    try {
      const list = computeRivenBounds(
        familyMeta.rivenClass,
        familyMeta.disposition,
        comboKey,
        phase2Catalog?.rivenBaseStats,
      );
      const map = new Map<string, { min: number; max: number }>();
      for (const b of list) {
        map.set(`${b.stat}:${b.isNegative ? 'neg' : 'pos'}`, { min: b.min, max: b.max });
      }
      return map;
    } catch {
      return new Map<string, { min: number; max: number }>();
    }
  }, [familyMeta, comboKey, phase2Catalog]);

  const updateStatAt = (targetIdx: number, patch: Partial<RivenStatEntry>) => {
    setDraft((prev) => ({
      ...prev,
      stats: prev.stats.map((s, idx) => (idx === targetIdx ? { ...s, ...patch } : s)),
    }));
  };

  const addPositiveStat = () => {
    if (positives.length >= 3) return;
    const used = new Set(draft.stats.map((s) => s.stat));
    const nextKey = STAT_OPTIONS.find((o) => !used.has(o.key))?.key ?? 'critMultiplier';
    setDraft((prev) => {
      const posList = prev.stats.filter((s) => !s.isNegative);
      const negList = prev.stats.filter((s) => s.isNegative);
      return {
        ...prev,
        stats: [...posList, { stat: nextKey, value: 0.9, isNegative: false }, ...negList],
      };
    });
  };

  const removePositiveStat = (idxInAll: number) => {
    if (positives.length <= 2) return;
    setDraft((prev) => ({
      ...prev,
      stats: prev.stats.filter((_, i) => i !== idxInAll),
    }));
  };

  const toggleNegativeStat = () => {
    setDraft((prev) => {
      const hasNeg = prev.stats.some((s) => s.isNegative);
      if (hasNeg) {
        return { ...prev, stats: prev.stats.filter((s) => !s.isNegative) };
      }
      return {
        ...prev,
        stats: [...prev.stats, { stat: 'impact' as StatKey, value: -0.45, isNegative: true }],
      };
    });
  };

  const handleSave = async () => {
    const normalized: Riven = {
      ...draft,
      drain: Math.min(18, Math.max(10, 10 + draft.rank)),
    };
    await saveRiven(normalized);
    setDraft(normalized);
  };

  const handleCompare = async () => {
    if (!catalog) return;
    const weapon =
      catalog.weapons.find((w) => (w.rivenFamily ?? w.name) === draft.weaponFamily) ??
      catalog.weapons.find((w) => w.category !== 'exalted');
    if (!weapon) return;

    setCompareLoading(true);
    setCompareError(null);
    setCompareResult(null);

    try {
      const tempBuild = createEmptyBuild(weapon);
      const modsById = Object.fromEntries(catalog.mods.map((m) => [m.id, m]));
      const response = await sendWorkerRequest({
        type: 'evaluate_riven_vs_normal',
        payload: {
          context: {
            item: weapon,
            build: tempBuild,
            modsById,
            rivensById: { [draft.id]: draft },
            damage30: catalog.damage30,
            enemy: enemyTarget,
          },
          slotIndex: 0,
          candidateMods: catalog.mods,
          riven: draft,
        },
      });
      if (response.type === 'evaluate_riven_vs_normal' && response.ok) {
        setCompareResult(response.result);
      } else if (!response.ok) {
        setCompareError(response.error);
      }
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Comparison failed');
    } finally {
      setCompareLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* Left: Saved Rivens Library */}
      <section className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-surface p-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="flex items-center gap-1.5 text-sm font-bold tracking-wide text-purple-200">
              <Sparkles className="h-4 w-4 text-purple-300" />
              <span>{t('riven.pageTitle')}</span>
            </h1>
            <p className="text-[11px] text-slate-400">{rivens.length} saved</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraft(createDraftRiven(weaponFamilies[0]?.family ?? 'Braton'));
              setCompareResult(null);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-purple-400/50 bg-purple-500/15 px-2.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('riven.newRiven')}</span>
          </button>
        </div>

        <div className="flex max-h-[68vh] flex-col gap-2 overflow-y-auto pr-1">
          {rivens.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border-bright/60 bg-void/40 px-3 py-8 text-center text-xs text-slate-500">
              {t('riven.noRivens')}
            </div>
          ) : (
            rivens.map((r) => {
              const selected = r.id === draft.id;
              return (
                <div
                  key={r.id}
                  onClick={() => {
                    setDraft(structuredClone(r));
                    setCompareResult(null);
                  }}
                  className={`cursor-pointer rounded-lg border p-2.5 transition ${
                    selected
                      ? 'border-purple-400 bg-purple-500/15'
                      : 'border-border-subtle bg-surface-elevated hover:border-purple-400/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-purple-100">
                        {r.name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                        <span>{r.weaponFamily}</span>
                        <span>•</span>
                        <span>R{r.rank}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <PolarityIcon
                        polarity={r.polarity}
                        className={`h-3.5 w-3.5 ${getPolarityColorClass(r.polarity)}`}
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteRiven(r.id);
                        }}
                        aria-label={t('riven.delete')}
                        className="rounded p-1 text-slate-500 hover:bg-mismatch/20 hover:text-mismatch"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-2 font-mono text-[10px] text-slate-300">
                    {r.stats.map((s, idx) => (
                      <span
                        key={`${s.stat}-${idx}`}
                        className={s.isNegative ? 'text-mismatch' : 'text-purple-200/90'}
                      >
                        {s.value > 0 ? '+' : ''}
                        {Math.abs(s.value) < 5
                          ? `${(s.value * 100).toFixed(0)}%`
                          : s.value.toFixed(1)}{' '}
                        {s.stat}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Right: Manual Riven Editor */}
      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-100">{t('riven.editRiven')}</h2>
            <p className="text-xs text-slate-400">{t('riven.pageSubtitle')}</p>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              validation.valid
                ? 'border-match/50 bg-match/15 text-match'
                : 'border-mismatch/50 bg-mismatch/15 text-mismatch'
            }`}
          >
            {validation.valid ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5" />
            )}
            <span>
              {validation.valid ? t('riven.validRange') : t('riven.outOfRange')} ({comboKey})
            </span>
          </span>
        </div>

        {/* Metadata row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              {t('riven.name')}
            </span>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              className="h-8 w-full rounded-lg border border-border-subtle bg-void px-2.5 text-xs text-slate-100 focus:border-purple-400 focus:outline-none"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              {t('riven.weaponFamily')}
            </span>
            <select
              value={draft.weaponFamily}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, weaponFamily: e.target.value }))
              }
              className="h-8 w-full rounded-lg border border-border-subtle bg-void px-2 text-xs text-slate-100 focus:border-purple-400 focus:outline-none"
            >
              {weaponFamilies.map((f) => (
                <option key={f.family} value={f.family}>
                  {f.family} (Disp {f.disposition.toFixed(2)})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              {t('riven.polarity')}
            </span>
            <select
              value={draft.polarity}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, polarity: e.target.value as Polarity }))
              }
              className="h-8 w-full rounded-lg border border-border-subtle bg-void px-2 text-xs capitalize text-slate-100 focus:border-purple-400 focus:outline-none"
            >
              {RIVEN_POLARITIES.map((p) => (
                <option key={p} value={p}>
                  {t(`polarity.${p}`)}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              {t('riven.rank')} (0–8)
            </span>
            <input
              type="number"
              min={0}
              max={8}
              value={draft.rank}
              onChange={(e) => {
                const rank = Math.max(0, Math.min(8, Number(e.target.value) || 0));
                setDraft((prev) => ({ ...prev, rank, drain: 10 + rank }));
              }}
              className="h-8 w-full rounded-lg border border-border-subtle bg-void px-2 font-mono text-xs tabular-nums text-slate-100 focus:border-purple-400 focus:outline-none"
            />
          </label>
        </div>

        {/* Positive Stats (2-3) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-purple-200">
              {t('riven.positiveStats')}
            </span>
            {positives.length < 3 && (
              <button
                type="button"
                onClick={addPositiveStat}
                className="inline-flex h-7 items-center gap-1 rounded border border-purple-400/40 bg-purple-500/15 px-2 text-[11px] font-medium text-purple-200 hover:bg-purple-500/25"
              >
                <Plus className="h-3 w-3" />
                <span>{t('riven.addPositive')}</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {draft.stats.map((entry, idx) => {
              if (entry.isNegative) return null;
              const bound = boundsByStat.get(`${entry.stat}:pos`);
              const violation = validation.violations.find(
                (v) => v.stat === entry.stat && !v.isNegative,
              );
              return (
                <div
                  key={`pos-${idx}`}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-void/60 p-2"
                >
                  <select
                    value={entry.stat}
                    onChange={(e) => updateStatAt(idx, { stat: e.target.value as StatKey })}
                    className="h-8 min-w-[160px] flex-1 rounded border border-border-subtle bg-surface-elevated px-2 text-xs text-slate-100 focus:border-purple-400 focus:outline-none"
                  >
                    {STAT_OPTIONS.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="number"
                    step="0.05"
                    value={entry.value}
                    onChange={(e) =>
                      updateStatAt(idx, { value: Number(e.target.value) || 0 })
                    }
                    className="h-8 w-24 rounded border border-border-subtle bg-surface-elevated px-2 font-mono text-xs tabular-nums text-slate-100 focus:border-purple-400 focus:outline-none"
                  />

                  <span
                    className={`rounded border px-2 py-1 font-mono text-[10px] ${
                      violation
                        ? 'border-mismatch/40 bg-mismatch/15 text-mismatch'
                        : 'border-match/40 bg-match/10 text-match'
                    }`}
                  >
                    {bound
                      ? `[${bound.min.toFixed(2)}, ${bound.max.toFixed(2)}]`
                      : violation
                        ? 'Invalid'
                        : 'OK'}
                  </span>

                  {positives.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removePositiveStat(idx)}
                      aria-label={t('grid.clear')}
                      className="rounded p-1 text-slate-500 hover:bg-mismatch/20 hover:text-mismatch"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Optional Negative Stat */}
        <div className="space-y-2 border-t border-border-subtle pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-300">
              {t('riven.negativeStat')}
            </span>
            <button
              type="button"
              onClick={toggleNegativeStat}
              className="inline-flex h-7 items-center gap-1 rounded border border-border-subtle bg-void px-2 text-[11px] font-medium text-slate-300 hover:border-rose-400/50 hover:text-rose-200"
            >
              {negative ? t('grid.clear') : t('riven.addNegative')}
            </button>
          </div>

          {negative && (() => {
            const negIdx = draft.stats.findIndex((s) => s.isNegative);
            const bound = boundsByStat.get(`${negative.stat}:neg`);
            const violation = validation.violations.find(
              (v) => v.stat === negative.stat && v.isNegative,
            );
            return (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/15 p-2">
                <select
                  value={negative.stat}
                  onChange={(e) => updateStatAt(negIdx, { stat: e.target.value as StatKey })}
                  className="h-8 min-w-[160px] flex-1 rounded border border-border-subtle bg-surface-elevated px-2 text-xs text-slate-100 focus:border-rose-400 focus:outline-none"
                >
                  {STAT_OPTIONS.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.05"
                  value={negative.value}
                  onChange={(e) =>
                    updateStatAt(negIdx, { value: Number(e.target.value) || 0 })
                  }
                  className="h-8 w-24 rounded border border-border-subtle bg-surface-elevated px-2 font-mono text-xs tabular-nums text-rose-200 focus:border-rose-400 focus:outline-none"
                />
                <span
                  className={`rounded border px-2 py-1 font-mono text-[10px] ${
                    violation
                      ? 'border-mismatch/40 bg-mismatch/15 text-mismatch'
                      : 'border-match/40 bg-match/10 text-match'
                  }`}
                >
                  {bound
                    ? `[${bound.min.toFixed(2)}, ${bound.max.toFixed(2)}]`
                    : violation
                      ? 'Invalid'
                      : 'OK'}
                </span>
              </div>
            );
          })()}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
          <button
            type="button"
            onClick={() => void handleCompare()}
            disabled={compareLoading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-energy/45 bg-energy/15 px-3 text-xs font-semibold text-energy-bright hover:bg-energy/25 disabled:opacity-50"
          >
            {compareLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <BarChart3 className="h-3.5 w-3.5" />
            )}
            <span>
              {compareLoading ? t('riven.comparing') : t('riven.compareVsNormal')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-purple-400/60 bg-purple-500/25 px-4 text-xs font-semibold text-purple-100 hover:bg-purple-500/35"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{t('riven.save')}</span>
          </button>
        </div>

        {/* Comparison Output */}
        {compareError && (
          <div className="rounded-lg border border-mismatch/40 bg-mismatch/15 p-2.5 text-xs text-mismatch">
            {compareError}
          </div>
        )}
        {compareResult && (
          <div className="rounded-lg border border-purple-400/40 bg-purple-500/10 p-3 space-y-2">
            <div className="text-xs font-bold text-purple-200">
              {t('riven.comparisonTitle')}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded border border-purple-400/30 bg-void/70 p-2">
                <div className="text-[10px] text-purple-300 uppercase">{t('riven.rivenDps')}</div>
                <div className="font-mono text-sm font-bold text-slate-100">
                  {Math.round(compareResult.rivenDps).toLocaleString()}
                </div>
              </div>
              <div className="rounded border border-border-subtle bg-void/70 p-2">
                <div className="text-[10px] text-slate-400 uppercase">
                  {compareResult.bestNormalModName ?? t('riven.bestNormalDps')}
                </div>
                <div className="font-mono text-sm font-bold text-energy-bright">
                  {Math.round(compareResult.bestNormalDps).toLocaleString()}
                </div>
              </div>
              <div className="rounded border border-border-subtle bg-void/70 p-2">
                <div className="text-[10px] text-slate-400 uppercase">Delta</div>
                <div
                  className={`font-mono text-sm font-bold ${
                    compareResult.deltaDps >= 0 ? 'text-match' : 'text-mismatch'
                  }`}
                >
                  {compareResult.deltaPercent >= 0 ? '+' : ''}
                  {compareResult.deltaPercent.toFixed(1)}%
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
