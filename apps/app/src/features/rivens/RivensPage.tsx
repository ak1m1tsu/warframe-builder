import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Dices,
  Loader2,
  Lock,
  Merge,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Unlock,
  Wand2,
} from 'lucide-react';
import {
  UNIFORM_RIVEN_DISPOSITION,
  applyRivenSplice,
  canToggleManualLock,
  computeRivenBounds,
  findAvailableSplices,
  generateRivenName,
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
import { useBuilderStore } from '../../store/useBuilderStore';
import { createEmptyBuild, generateBuildId } from '../../lib/data/loader';
import { getLocalizedName, t } from '../../i18n';
import { getLocalizedSpliceLabel, getLocalizedStatLabel } from '../../i18n/labels';
import { sendWorkerRequest } from '../../workers/workerClient';
import { PolarityIcon, getPolarityColorClass } from '../../components/ui/PolarityIcon';

const RIVEN_POLARITIES: readonly Polarity[] = [
  'madurai',
  'vazarin',
  'naramon',
  'zenurik',
  'unairu',
] as const;

const STAT_OPTIONS: readonly { key: StatKey; label: string; scope?: 'all' | 'ranged' | 'melee' }[] = [
  { key: 'damage', label: 'Damage' },
  { key: 'multishot', label: 'Multishot', scope: 'ranged' },
  { key: 'critChance', label: 'Critical Chance' },
  { key: 'critMultiplier', label: 'Critical Damage' },
  { key: 'statusChance', label: 'Status Chance' },
  { key: 'statusDuration', label: 'Status Duration' },
  { key: 'statusDamage', label: 'Status Damage (Spliced)' },
  { key: 'weakpointDamage', label: 'Weakpoint Damage (Spliced)', scope: 'ranged' },
  { key: 'weakpointCritChance', label: 'Weakpoint Crit Chance (Spliced)', scope: 'ranged' },
  { key: 'ammoEfficiency', label: 'Ammo Efficiency (Spliced, 75% cap)', scope: 'ranged' },
  { key: 'magazineReloadWhileHolstered', label: 'Mag Reload While Holstered (Spliced)', scope: 'ranged' },
  { key: 'fireRate', label: 'Fire Rate', scope: 'ranged' },
  { key: 'attackSpeed', label: 'Attack Speed', scope: 'melee' },
  { key: 'heavyAttackDamage', label: 'Heavy Attack Damage (Spliced)', scope: 'melee' },
  { key: 'heavyWindUp', label: 'Heavy Attack Windup Speed (Spliced)', scope: 'melee' },
  { key: 'parryAngle', label: 'Parry Angle (Spliced)', scope: 'melee' },
  { key: 'slamDamage', label: 'Slam Damage (Spliced)', scope: 'melee' },
  { key: 'heat', label: 'Heat' },
  { key: 'cold', label: 'Cold' },
  { key: 'electricity', label: 'Electricity' },
  { key: 'toxin', label: 'Toxin' },
  { key: 'blast', label: 'Blast (Spliced)' },
  { key: 'corrosive', label: 'Corrosive (Spliced)' },
  { key: 'gas', label: 'Gas (Spliced)' },
  { key: 'magnetic', label: 'Magnetic (Spliced)' },
  { key: 'radiation', label: 'Radiation (Spliced)' },
  { key: 'viral', label: 'Viral (Spliced)' },
  { key: 'impact', label: 'Impact' },
  { key: 'puncture', label: 'Puncture' },
  { key: 'slash', label: 'Slash' },
  { key: 'reloadSpeed', label: 'Reload Speed', scope: 'ranged' },
  { key: 'magazineCapacity', label: 'Magazine Capacity', scope: 'ranged' },
  { key: 'ammoMaximum', label: 'Ammo Maximum', scope: 'ranged' },
  { key: 'projectileSpeed', label: 'Projectile Speed', scope: 'ranged' },
  { key: 'punchThrough', label: 'Punch Through', scope: 'ranged' },
  { key: 'zoom', label: 'Zoom', scope: 'ranged' },
  { key: 'weaponRecoil', label: 'Weapon Recoil', scope: 'ranged' },
  { key: 'meleeRange', label: 'Range', scope: 'melee' },
  { key: 'initialCombo', label: 'Initial Combo', scope: 'melee' },
  { key: 'comboDuration', label: 'Combo Duration', scope: 'melee' },
  { key: 'heavyAttackEfficiency', label: 'Heavy Attack Efficiency', scope: 'melee' },
  { key: 'additionalComboCount', label: 'Additional Combo Count', scope: 'melee' },
  { key: 'factionGrineer', label: 'Damage vs Grineer' },
  { key: 'factionCorpus', label: 'Damage vs Corpus' },
  { key: 'factionInfested', label: 'Damage vs Infested' },
  { key: 'factionCorrupted', label: 'Damage vs Orokin / Corrupted (Spliced)' },
  { key: 'factionTechrot', label: 'Damage vs Techrot (Spliced)' },
  { key: 'factionScaldra', label: 'Damage vs Scaldra (Spliced)' },
];

const STAT_LABEL_MAP = new Map<StatKey, string>(STAT_OPTIONS.map((o) => [o.key, o.label]));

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
  const stats: RivenStatEntry[] = [
    { stat: 'damage', value: 1.9, isNegative: false },
    { stat: 'critChance', value: 1.75, isNegative: false },
  ];
  return {
    id: generateBuildId(),
    name: generateRivenName(weaponFamily, stats),
    weaponFamily,
    polarity: 'madurai',
    rank: 8,
    drain: 18,
    masteryReq: 8,
    rerolls: 0,
    stats,
  };
}

function formatStatVal(value: number): string {
  const sign = value > 0 ? '+' : '';
  return Math.abs(value) < 5
    ? `${sign}${(value * 100).toFixed(0)}%`
    : `${sign}${value.toFixed(1)}`;
}

export function RivensPage() {
  const catalog = useBuilderStore((s) => s.catalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const phase2Catalog = useBuilderStore((s) => s.phase2Catalog);
  const rivens = useBuilderStore((s) => s.rivens);
  const enemyTarget = useBuilderStore((s) => s.enemyTarget);
  const saveRiven = useBuilderStore((s) => s.saveRiven);
  const deleteRiven = useBuilderStore((s) => s.deleteRiven);

  const weaponFamilies = useMemo(() => {
    const map = new Map<
      string,
      { family: string; legacyDisposition?: number; rivenClass: RivenWeaponClass; weaponId: string }
    >();
    for (const w of catalog?.weapons ?? []) {
      if (w.category === 'exalted') continue;
      const fam = w.rivenFamily ?? w.name;
      if (!map.has(fam)) {
        map.set(fam, {
          family: fam,
          legacyDisposition: w.disposition,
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
  const [autoNameEnabled, setAutoNameEnabled] = useState(true);
  const [selectedSpliceIdx, setSelectedSpliceIdx] = useState(0);
  const [replacementStat, setReplacementStat] = useState<StatKey>('critMultiplier');
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareResult, setCompareResult] = useState<RivenComparisonResult | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);

  const familyMeta = useMemo(
    () =>
      weaponFamilies.find((f) => f.family === draft.weaponFamily) ?? {
        family: draft.weaponFamily,
        legacyDisposition: undefined,
        rivenClass: 'rifle' as RivenWeaponClass,
        weaponId: catalog?.weapons[0]?.id ?? '',
      },
    [weaponFamilies, draft.weaponFamily, catalog],
  );

  const isMeleeClass = familyMeta.rivenClass === 'melee' || familyMeta.rivenClass === 'zaw';

  const visibleStatOptions = useMemo(
    () =>
      STAT_OPTIONS.filter(
        (o) => !o.scope || o.scope === 'all' || (isMeleeClass ? o.scope === 'melee' : o.scope === 'ranged'),
      ),
    [isMeleeClass],
  );

  const positives = draft.stats.filter((s) => !s.isNegative);
  const negative = draft.stats.find((s) => s.isNegative);
  const hasSplicedTrait = draft.stats.some((s) => s.isSpliced);
  const comboKey = `${positives.length}+${negative ? 1 : 0}` as '2+0' | '2+1' | '3+0' | '3+1';

  // Uniform 1.2 disposition (Update 44.1.3)
  const validation = useMemo(() => {
    try {
      return validateRiven(
        draft,
        familyMeta.rivenClass,
        UNIFORM_RIVEN_DISPOSITION,
        phase2Catalog?.rivenBaseStats,
      );
    } catch {
      return { valid: false, combo: comboKey, violations: [] };
    }
  }, [draft, familyMeta.rivenClass, phase2Catalog, comboKey]);

  const boundsByStat = useMemo(() => {
    try {
      const list = computeRivenBounds(
        familyMeta.rivenClass,
        UNIFORM_RIVEN_DISPOSITION,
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
  }, [familyMeta.rivenClass, comboKey, phase2Catalog]);

  const availableSplices = useMemo(
    () => findAvailableSplices(draft, familyMeta.rivenClass),
    [draft, familyMeta.rivenClass],
  );

  const activeSplice =
    availableSplices[selectedSpliceIdx] ?? availableSplices[0] ?? null;

  const updateDraftWithAutoName = (updater: (prev: Riven) => Riven) => {
    setDraft((prev) => {
      const next = updater(prev);
      if (!autoNameEnabled) return next;
      return {
        ...next,
        name: generateRivenName(next.weaponFamily, next.stats),
      };
    });
  };

  const updateStatAt = (targetIdx: number, patch: Partial<RivenStatEntry>) => {
    updateDraftWithAutoName((prev) => ({
      ...prev,
      stats: prev.stats.map((s, idx) => (idx === targetIdx ? { ...s, ...patch } : s)),
    }));
  };

  const toggleManualLock = (targetIdx: number) => {
    if (!canToggleManualLock(draft, targetIdx)) return;
    setDraft((prev) => ({
      ...prev,
      stats: prev.stats.map((s, idx) =>
        idx === targetIdx ? { ...s, locked: !s.locked } : s,
      ),
    }));
  };

  const addPositiveStat = () => {
    if (positives.length >= 3) return;
    const used = new Set(draft.stats.map((s) => s.stat));
    const nextKey = visibleStatOptions.find((o) => !used.has(o.key))?.key ?? 'critMultiplier';
    const nextBound = boundsByStat.get(`${nextKey}:pos`);
    const defaultVal = nextBound
      ? Number(((nextBound.min + nextBound.max) / 2).toFixed(2))
      : 0.9;
    updateDraftWithAutoName((prev) => {
      const posList = prev.stats.filter((s) => !s.isNegative);
      const negList = prev.stats.filter((s) => s.isNegative);
      return {
        ...prev,
        stats: [...posList, { stat: nextKey, value: defaultVal, isNegative: false }, ...negList],
      };
    });
  };

  const removePositiveStat = (idxInAll: number) => {
    if (positives.length <= 2) return;
    updateDraftWithAutoName((prev) => ({
      ...prev,
      stats: prev.stats.filter((_, i) => i !== idxInAll),
    }));
  };

  const toggleNegativeStat = () => {
    updateDraftWithAutoName((prev) => {
      const hasNeg = prev.stats.some((s) => s.isNegative);
      if (hasNeg) {
        return { ...prev, stats: prev.stats.filter((s) => !s.isNegative) };
      }
      const negKey: StatKey = isMeleeClass ? 'impact' : 'zoom';
      const negBound = boundsByStat.get(`${negKey}:neg`);
      const defaultNegVal = negBound
        ? Number(((negBound.min + negBound.max) / 2).toFixed(2))
        : -0.45;
      return {
        ...prev,
        stats: [...prev.stats, { stat: negKey, value: defaultNegVal, isNegative: true }],
      };
    });
  };

  const handleRollReplacement = () => {
    const used = new Set(draft.stats.map((s) => s.stat));
    const pool = visibleStatOptions.filter((o) => !used.has(o.key));
    if (pool.length === 0) return;
    const picked = pool[Math.floor(Math.random() * pool.length)]!;
    setReplacementStat(picked.key);
  };

  const handleApplySplice = () => {
    if (!activeSplice) return;
    const bound = boundsByStat.get(
      `${replacementStat}:${activeSplice.replacesNegative ? 'neg' : 'pos'}`,
    );
    const val = bound
      ? Number(((bound.min + bound.max) / 2).toFixed(2))
      : activeSplice.replacesNegative
        ? -0.45
        : 0.9;
    updateDraftWithAutoName((prev) =>
      applyRivenSplice(
        prev,
        activeSplice.indexA,
        activeSplice.indexB,
        activeSplice.recipe,
        replacementStat,
        val,
      ),
    );
    setSelectedSpliceIdx(0);
  };

  const handleAutoNameClick = () => {
    setAutoNameEnabled(true);
    setDraft((prev) => ({
      ...prev,
      name: generateRivenName(prev.weaponFamily, prev.stats),
    }));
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
      setCompareError(err instanceof Error ? err.message : t('riven.compareError'));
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
            <h1 className="flex items-center gap-1.5 text-sm font-bold tracking-wide text-accent-riven">
              <Sparkles className="h-4 w-4 text-accent-riven" />
              <span>{t('riven.pageTitle')}</span>
            </h1>
            <p className="text-[11px] text-ink-muted">
              {t('riven.savedCount', { count: rivens.length })} · {t('riven.uniformDispNote')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraft(createDraftRiven(weaponFamilies[0]?.family ?? 'Braton'));
              setAutoNameEnabled(true);
              setCompareResult(null);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-accent-riven-strong/50 bg-accent-riven-strong/15 px-2.5 text-xs font-semibold text-accent-riven hover:bg-accent-riven-strong/25"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('riven.newRiven')}</span>
          </button>
        </div>

        <div className="flex max-h-[68vh] flex-col gap-2 overflow-y-auto pr-1">
          {rivens.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border-bright/60 bg-void/40 px-3 py-8 text-center text-xs text-ink-subtle">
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
                    setAutoNameEnabled(false);
                    setCompareResult(null);
                  }}
                  className={`cursor-pointer rounded-lg border p-2.5 transition ${
                    selected
                      ? 'border-accent-riven-strong bg-accent-riven-strong/15'
                      : 'border-border-subtle bg-surface-elevated hover:border-accent-riven-strong/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-accent-riven">
                        {r.name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-ink-muted">
                        <span>
                          {(() => {
                            const wf = weaponFamilies.find((f) => f.family === r.weaponFamily);
                            const wep = wf && catalog ? catalog.weapons.find((w) => w.id === wf.weaponId) : undefined;
                            return wep ? getLocalizedName(wep, localeStrings) : r.weaponFamily;
                          })()}
                        </span>
                        <span>•</span>
                        <span>{t('grid.rankShort', { rank: r.rank })}</span>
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
                        className="rounded p-1 text-ink-subtle hover:bg-mismatch/20 hover:text-mismatch"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[10px] text-ink-secondary">
                    {r.stats.map((s, idx) => (
                      <span
                        key={`${s.stat}-${idx}`}
                        className={`inline-flex items-center gap-0.5 ${
                          s.isSpliced
                            ? 'text-accent-amber'
                            : s.isNegative
                              ? 'text-mismatch'
                              : 'text-accent-riven'
                        }`}
                      >
                        {(s.locked || s.isSpliced) && (
                          <Lock className="h-2.5 w-2.5 shrink-0 opacity-80" />
                        )}
                        {formatStatVal(s.value)} {getLocalizedStatLabel(s.stat)}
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
            <h2 className="text-base font-bold text-ink">{t('riven.editRiven')}</h2>
            <p className="text-xs text-ink-muted">{t('riven.pageSubtitle')}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-accent-riven-strong/40 bg-accent-riven-strong/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-accent-riven">
              {t('riven.dispShort', { value: UNIFORM_RIVEN_DISPOSITION.toFixed(1) })}
            </span>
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
        </div>

        {/* Metadata row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                {t('riven.name')}
              </span>
              <button
                type="button"
                onClick={handleAutoNameClick}
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                  autoNameEnabled
                    ? 'bg-accent-riven-strong/20 text-accent-riven'
                    : 'text-ink-muted hover:bg-accent-riven-strong/15 hover:text-accent-riven'
                }`}
              >
                <Wand2 className="h-2.5 w-2.5" />
                <span>{t('riven.autoName')}</span>
              </button>
            </div>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => {
                setAutoNameEnabled(false);
                setDraft((prev) => ({ ...prev, name: e.target.value }));
              }}
              className="h-8 w-full rounded-lg border border-border-subtle bg-void px-2.5 text-xs text-ink focus:border-accent-riven-strong focus:outline-none"
            />
          </div>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
              {t('riven.weaponFamily')}
            </span>
            <select
              value={draft.weaponFamily}
              onChange={(e) =>
                updateDraftWithAutoName((prev) => ({
                  ...prev,
                  weaponFamily: e.target.value,
                }))
              }
              className="h-8 w-full rounded-lg border border-border-subtle bg-void px-2 text-xs text-ink focus:border-accent-riven-strong focus:outline-none"
            >
              {weaponFamilies.map((f) => {
                const wep = catalog ? catalog.weapons.find((w) => w.id === f.weaponId) : undefined;
                const displayName = wep ? getLocalizedName(wep, localeStrings) : f.family;
                return (
                  <option key={f.family} value={f.family}>
                    {displayName}
                    {f.legacyDisposition !== undefined
                      ? ` ${t('riven.oldDisp', { value: f.legacyDisposition.toFixed(2) })}`
                      : ''}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
              {t('riven.polarity')}
            </span>
            <select
              value={draft.polarity}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, polarity: e.target.value as Polarity }))
              }
              className="h-8 w-full rounded-lg border border-border-subtle bg-void px-2 text-xs capitalize text-ink focus:border-accent-riven-strong focus:outline-none"
            >
              {RIVEN_POLARITIES.map((p) => (
                <option key={p} value={p}>
                  {t(`polarity.${p}`)}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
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
              className="h-8 w-full rounded-lg border border-border-subtle bg-void px-2 font-mono text-xs tabular-nums text-ink focus:border-accent-riven-strong focus:outline-none"
            />
          </label>
        </div>

        {/* Positive Stats (2-3) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-accent-riven">
              {t('riven.positiveStats')}
            </span>
            {positives.length < 3 && (
              <button
                type="button"
                onClick={addPositiveStat}
                className="inline-flex h-7 items-center gap-1 rounded border border-accent-riven-strong/40 bg-accent-riven-strong/15 px-2 text-[11px] font-medium text-accent-riven hover:bg-accent-riven-strong/25"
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
              const lockable = canToggleManualLock(draft, idx);
              return (
                <div
                  key={`pos-${idx}`}
                  className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 ${
                    entry.isSpliced
                      ? 'border-accent-amber-strong/45 bg-accent-amber-strong/10'
                      : 'border-border-subtle bg-void/60'
                  }`}
                >
                  <select
                    value={entry.stat}
                    disabled={Boolean(entry.isSpliced)}
                    onChange={(e) => updateStatAt(idx, { stat: e.target.value as StatKey })}
                    className="h-8 min-w-[160px] flex-1 rounded border border-border-subtle bg-surface-elevated px-2 text-xs text-ink focus:border-accent-riven-strong focus:outline-none disabled:opacity-80"
                  >
                    {visibleStatOptions.map((o) => (
                      <option key={o.key} value={o.key}>
                        {getLocalizedStatLabel(o.key, o.label)}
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
                    className="h-8 w-24 rounded border border-border-subtle bg-surface-elevated px-2 font-mono text-xs tabular-nums text-ink focus:border-accent-riven-strong focus:outline-none"
                  />

                  <span
                    className={`rounded border px-2 py-1 font-mono text-[10px] ${
                      violation
                        ? 'border-mismatch/40 bg-mismatch/15 text-mismatch'
                        : 'border-match/40 bg-match/10 text-match'
                    }`}
                  >
                    {entry.isSpliced && entry.splicedFrom
                      ? `${t('riven.spliced')} (${getLocalizedStatLabel(entry.splicedFrom[0])} + ${getLocalizedStatLabel(entry.splicedFrom[1])})`
                      : bound
                        ? `[${bound.min.toFixed(2)}, ${bound.max.toFixed(2)}]`
                        : violation
                          ? t('riven.invalid')
                          : t('riven.ok')}
                  </span>

                  {entry.isSpliced ? (
                    <span className="inline-flex h-7 items-center gap-1 rounded border border-accent-amber-strong/40 bg-accent-amber-strong/15 px-2 text-[10px] font-semibold text-accent-amber">
                      <Lock className="h-3 w-3" />
                      <span>{t('riven.locked')}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleManualLock(idx)}
                      disabled={!lockable}
                      title={t('riven.lock')}
                      className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[10px] font-medium transition ${
                        entry.locked
                          ? 'border-accent-riven-strong/60 bg-accent-riven-strong/20 text-accent-riven'
                          : 'border-border-subtle bg-void text-ink-muted hover:border-accent-riven-strong/40 hover:text-accent-riven disabled:opacity-40'
                      }`}
                    >
                      {entry.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    </button>
                  )}

                  {positives.length > 2 && !entry.isSpliced && (
                    <button
                      type="button"
                      onClick={() => removePositiveStat(idx)}
                      aria-label={t('grid.clear')}
                      className="rounded p-1 text-ink-subtle hover:bg-mismatch/20 hover:text-mismatch"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {entry.isSpliced && (
                    <button
                      type="button"
                      onClick={() =>
                        updateStatAt(idx, {
                          isSpliced: undefined,
                          splicedFrom: undefined,
                          locked: false,
                        })
                      }
                      aria-label={t('riven.unsplice')}
                      className="rounded p-1 text-accent-amber/70 hover:bg-mismatch/20 hover:text-mismatch"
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
            <span className="text-xs font-semibold text-accent-rose">
              {t('riven.negativeStat')}
            </span>
            <button
              type="button"
              onClick={toggleNegativeStat}
              className="inline-flex h-7 items-center gap-1 rounded border border-border-subtle bg-void px-2 text-[11px] font-medium text-ink-secondary hover:border-accent-rose-strong/50 hover:text-accent-rose"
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
            const lockable = canToggleManualLock(draft, negIdx);
            return (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-accent-rose-strong/30 bg-accent-rose-strong/10 p-2">
                <select
                  value={negative.stat}
                  onChange={(e) => updateStatAt(negIdx, { stat: e.target.value as StatKey })}
                  className="h-8 min-w-[160px] flex-1 rounded border border-border-subtle bg-surface-elevated px-2 text-xs text-ink focus:border-accent-rose-strong focus:outline-none"
                >
                  {visibleStatOptions.map((o) => (
                    <option key={o.key} value={o.key}>
                      {getLocalizedStatLabel(o.key, o.label)}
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
                  className="h-8 w-24 rounded border border-border-subtle bg-surface-elevated px-2 font-mono text-xs tabular-nums text-accent-rose focus:border-accent-rose-strong focus:outline-none"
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
                      ? t('riven.invalid')
                      : t('riven.ok')}
                </span>
                <button
                  type="button"
                  onClick={() => toggleManualLock(negIdx)}
                  disabled={!lockable}
                  title={t('riven.lock')}
                  className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[10px] font-medium transition ${
                    negative.locked
                      ? 'border-accent-rose-strong/60 bg-accent-rose-strong/20 text-accent-rose'
                      : 'border-border-subtle bg-void text-ink-muted hover:border-accent-rose-strong/40 hover:text-accent-rose disabled:opacity-40'
                  }`}
                >
                  {negative.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                </button>
              </div>
            );
          })()}
        </div>

        {/* Riven Splicing Panel */}
        <div className="space-y-2 rounded-lg border border-accent-amber-strong/30 bg-accent-amber-strong/10 p-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-accent-amber">
              <Merge className="h-3.5 w-3.5" />
              <span>{t('riven.splicingTitle')}</span>
            </h3>
            {hasSplicedTrait && (
              <span className="text-[10px] font-semibold text-accent-amber">
                {t('riven.splicingActive')}
              </span>
            )}
          </div>

          {hasSplicedTrait ? null : availableSplices.length === 0 ? (
            <p className="text-[11px] text-ink-muted">{t('riven.splicingEmpty')}</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={Math.min(selectedSpliceIdx, availableSplices.length - 1)}
                onChange={(e) => setSelectedSpliceIdx(Number(e.target.value) || 0)}
                className="h-8 min-w-[210px] flex-1 rounded border border-accent-amber-strong/35 bg-void px-2 text-xs text-accent-amber focus:border-accent-amber-strong focus:outline-none"
              >
                {availableSplices.map((opt, idx) => (
                  <option key={`${opt.recipe.id}-${idx}`} value={idx}>
                    {getLocalizedStatLabel(opt.recipe.inputs[0], STAT_LABEL_MAP.get(opt.recipe.inputs[0]))} +{' '}
                    {getLocalizedStatLabel(opt.recipe.inputs[1], STAT_LABEL_MAP.get(opt.recipe.inputs[1]))} →{' '}
                    {getLocalizedSpliceLabel(opt.recipe.id, opt.recipe.label)} ({formatStatVal(opt.resultValue)})
                    {opt.replacesNegative ? ` ${t('riven.usesCurse')}` : ''}
                  </option>
                ))}
              </select>

              <select
                value={replacementStat}
                onChange={(e) => setReplacementStat(e.target.value as StatKey)}
                aria-label={t('riven.replacementStat')}
                className="h-8 min-w-[150px] rounded border border-border-subtle bg-void px-2 text-xs text-ink focus:border-accent-amber-strong focus:outline-none"
              >
                {visibleStatOptions.map((o) => (
                  <option key={o.key} value={o.key}>
                    {getLocalizedStatLabel(o.key, o.label)}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleRollReplacement}
                className="inline-flex h-8 items-center gap-1 rounded border border-border-subtle bg-surface-elevated px-2.5 text-[11px] font-medium text-ink-secondary hover:border-accent-amber-strong/50 hover:text-accent-amber"
              >
                <Dices className="h-3.5 w-3.5" />
                <span>{t('riven.rollReplacement')}</span>
              </button>

              <button
                type="button"
                onClick={handleApplySplice}
                className="inline-flex h-8 items-center gap-1 rounded border border-accent-amber-strong/60 bg-accent-amber-strong/20 px-3 text-xs font-semibold text-accent-amber hover:bg-accent-amber-strong/30"
              >
                <Merge className="h-3.5 w-3.5" />
                <span>{t('riven.spliceAction')}</span>
              </button>
            </div>
          )}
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-accent-riven-strong/60 bg-accent-riven-strong/25 px-4 text-xs font-semibold text-accent-riven hover:bg-accent-riven-strong/35"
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
          <div className="space-y-2 rounded-lg border border-accent-riven-strong/40 bg-accent-riven-strong/10 p-3">
            <div className="text-xs font-bold text-accent-riven">
              {t('riven.comparisonTitle')}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded border border-accent-riven-strong/30 bg-void/70 p-2">
                <div className="text-[10px] text-accent-riven uppercase">{t('riven.rivenDps')}</div>
                <div className="font-mono text-sm font-bold text-ink">
                  {Math.round(compareResult.rivenDps).toLocaleString()}
                </div>
              </div>
              <div className="rounded border border-border-subtle bg-void/70 p-2">
                <div className="text-[10px] text-ink-muted uppercase">
                  {(() => {
                    const bestMod = compareResult.bestNormalModId && catalog
                      ? catalog.mods.find((m) => m.id === compareResult.bestNormalModId)
                      : undefined;
                    if (bestMod) return getLocalizedName(bestMod, localeStrings);
                    return compareResult.bestNormalModName ?? t('riven.bestNormalDps');
                  })()}
                </div>
                <div className="font-mono text-sm font-bold text-energy-bright">
                  {Math.round(compareResult.bestNormalDps).toLocaleString()}
                </div>
              </div>
              <div className="rounded border border-border-subtle bg-void/70 p-2">
                <div className="text-[10px] text-ink-muted uppercase">{t('riven.delta')}</div>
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
