import { useMemo, useState } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  ArrowRight,
  Check,
  Coins,
  Flame,
  Image as ImageIcon,
  Info,
  Layers,
  Plus,
  Save,
  Share2,
  Shield,
  Swords,
  Trash2,
} from 'lucide-react';
import { evaluateLoadout } from '@wf-builder/engine';
import {
  BUFF_REGISTRY,
  DEFAULT_CRITICAL_SURGE_METERS,
  DEFAULT_FURIOUS_JAVELIN_ENEMIES,
  DEFAULT_THERMAL_TRANSFER_ELEMENT,
  getBuffDef,
  isAugmentBuff,
  normalizeBaseItemName,
  normalizeBuffId,
  resolveBuffScaledValue,
  type BuffGroup,
  type Build,
  type Item,
  type Loadout,
  type Mod,
  type SharedBuffDef,
  type ThermalTransferElement,
} from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../../store/useBuilderStore';
import { useLoadoutPriceSummary } from '../pricing/useMarketPrices';
import { findItemById, generateBuildId } from '../../lib/data/loader';
import { getLocalizedName, t, useLocale } from '../../i18n';
import {
  getLocalizedBuffGroup,
  getLocalizedBuffLabel,
  getLocalizedBuffNote,
} from '../../i18n/labels';
import { loadoutToShareUrl } from '../../lib/share/codec';
import { LoadoutExportModal } from '../export/LoadoutExportModal';
import { getActiveExternalBuffPills } from '../export/exportCardShared';

const BUFF_GROUP_ACCENT: Record<BuffGroup, string> = {
  multipliers: 'text-orokin-light border-orokin/45 bg-orokin/15',
  combining_elemental: 'text-energy-bright border-energy/45 bg-energy/15',
  standalone_elemental: 'text-dmg-viral border-dmg-viral/45 bg-dmg-viral/15',
  fire_rate_crit: 'text-accent-amber border-accent-amber-strong/45 bg-accent-amber-strong/15',
};

function isBuffActiveInLoadout(
  def: SharedBuffDef,
  activeAbilityBuffs: readonly string[],
  autoEnabled: boolean,
): boolean {
  let explicitOn = false;
  let explicitOff = false;
  for (const raw of activeAbilityBuffs) {
    if (raw.startsWith('!')) {
      if (normalizeBuffId(raw.slice(1)) === def.id) {
        explicitOff = true;
      }
    } else if (normalizeBuffId(raw) === def.id) {
      explicitOn = true;
    }
  }
  if (explicitOff) return false;
  if (explicitOn) return true;
  return autoEnabled;
}

function createEmptyLoadout(name?: string): Loadout {
  return {
    id: generateBuildId(),
    schemaVersion: 1,
    name: name ?? t('loadout.newLoadout'),
    updatedAt: Date.now(),
    activeAbilityBuffs: ['roar', 'nourish'],
  };
}

function formatDps(n: number | undefined): string {
  if (!n || !Number.isFinite(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString();
}

export function LoadoutsPage() {
  const { locale } = useLocale();
  const catalog = useBuilderStore((s) => s.catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const phase2Catalog = useBuilderStore((s) => s.phase2Catalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const savedBuilds = useBuilderStore((s) => s.savedBuilds);
  const rivens = useBuilderStore((s) => s.rivens);
  const loadouts = useBuilderStore((s) => s.loadouts);
  const activeLoadoutId = useBuilderStore((s) => s.activeLoadoutId);
  const enemyTarget = useBuilderStore((s) => s.enemyTarget);

  const saveLoadout = useBuilderStore((s) => s.saveLoadout);
  const deleteLoadout = useBuilderStore((s) => s.deleteLoadout);
  const setActiveLoadoutId = useBuilderStore((s) => s.setActiveLoadoutId);
  const loadBuildById = useBuilderStore((s) => s.loadBuildById);

  const initialLoadout = useMemo(() => {
    if (activeLoadoutId) {
      const found = loadouts.find((l) => l.id === activeLoadoutId);
      if (found) return found;
    }
    return loadouts[0] ?? createEmptyLoadout();
  }, [activeLoadoutId, loadouts]);

  const [draft, setDraft] = useState<Loadout>(initialLoadout);
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const buildsById = useMemo(() => {
    const map: Record<string, Build> = {};
    for (const b of savedBuilds) map[b.id] = b;
    return map;
  }, [savedBuilds]);

  const itemsById = useMemo(() => {
    const map: Record<string, Item> = {};
    if (catalog) {
      for (const wf of catalog.warframes) map[wf.id] = wf;
      for (const wp of catalog.weapons) map[wp.id] = wp;
    }
    for (const b of savedBuilds) {
      if (b.modularParts) {
        const assembled = resolveItemForBuild(catalog, modularCatalog, b);
        if (assembled) map[b.itemId] = assembled;
      }
    }
    return map;
  }, [catalog, modularCatalog, savedBuilds]);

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

  const warframeBuilds = savedBuilds.filter((b) => b.itemCategory === 'warframe');
  const primaryBuilds = savedBuilds.filter((b) => b.itemCategory === 'primary');
  const secondaryBuilds = savedBuilds.filter((b) => b.itemCategory === 'secondary');
  const meleeBuilds = savedBuilds.filter((b) => b.itemCategory === 'melee');
  const exaltedBuilds = savedBuilds.filter((b) => b.itemCategory === 'exalted');

  const warframeItem = useMemo(() => {
    if (!catalog || !draft.warframeBuildId) return undefined;
    const wfBuild = buildsById[draft.warframeBuildId];
    return wfBuild ? findItemById(catalog, wfBuild.itemId) : undefined;
  }, [catalog, draft.warframeBuildId, buildsById]);

  const linkedExaltedItems = useMemo(() => {
    if (!catalog || !warframeItem || warframeItem.category !== 'warframe') return [];
    return (warframeItem.exaltedWeaponIds ?? [])
      .map((id) => catalog.weapons.find((w) => w.id === id))
      .filter((w): w is NonNullable<typeof w> => Boolean(w));
  }, [catalog, warframeItem]);

  const loadoutEval = useMemo(() => {
    if (!catalog) return null;
    try {
      const modsRecord = Object.fromEntries(catalog.mods.map((m) => [m.id, m]));
      const arcanesRecord = Object.fromEntries(catalog.arcanes.map((a) => [a.id, a]));
      const rivensRecord = Object.fromEntries(rivens.map((r) => [r.id, r]));

      return evaluateLoadout({
        loadout: draft,
        buildsById,
        itemsById,
        modsById: modsRecord,
        arcanesById: arcanesRecord,
        rivensById: rivensRecord,
        enemy: enemyTarget,
        damage30: catalog.damage30,
        phase2Catalog: phase2Catalog ?? undefined,
      });
    } catch {
      return null;
    }
  }, [catalog, draft, buildsById, itemsById, rivens, enemyTarget, phase2Catalog]);

  const equippedWarframeAugmentNames = useMemo(() => {
    const names = new Set<string>();
    const wfBuild = draft.warframeBuildId ? buildsById[draft.warframeBuildId] : undefined;
    if (!wfBuild) return names;
    for (const slot of wfBuild.slots) {
      if (!slot.modId) continue;
      const mod = modsById.get(slot.modId);
      if (mod) names.add(mod.name.trim().toLowerCase());
    }
    return names;
  }, [draft.warframeBuildId, buildsById, modsById]);

  const isBuffAutoEnabled = (def: SharedBuffDef): boolean =>
    Boolean(
      def.augmentModName &&
        equippedWarframeAugmentNames.has(def.augmentModName.trim().toLowerCase()),
    );

  const warframeStrength =
    loadoutEval?.warframe?.warframeStats?.abilityStats.strength ?? 1;

  const { warframeAugmentBuffs, squadExternalBuffs } = useMemo(() => {
    const wfBaseName = warframeItem ? normalizeBaseItemName(warframeItem.name) : '';
    const wfSection: SharedBuffDef[] = [];
    const squadSection: SharedBuffDef[] = [];
    for (const def of BUFF_REGISTRY) {
      const matchesWarframe =
        Boolean(wfBaseName) && normalizeBaseItemName(def.sourceWarframe) === wfBaseName;
      if (matchesWarframe || isAugmentBuff(def)) {
        wfSection.push(def);
      } else {
        squadSection.push(def);
      }
    }
    return { warframeAugmentBuffs: wfSection, squadExternalBuffs: squadSection };
  }, [warframeItem]);

  const toggleBuff = (def: SharedBuffDef) => {
    const autoEnabled = isBuffAutoEnabled(def);
    setDraft((prev) => {
      const filtered = prev.activeAbilityBuffs.filter((entry) => {
        const clean = entry.startsWith('!') ? entry.slice(1) : entry;
        return normalizeBuffId(clean) !== def.id;
      });
      const currentlyActive = isBuffActiveInLoadout(
        def,
        prev.activeAbilityBuffs,
        autoEnabled,
      );
      if (currentlyActive) {
        if (autoEnabled) {
          filtered.push(`!${def.id}`);
        }
      } else if (!autoEnabled) {
        filtered.push(def.id);
      }
      return { ...prev, activeAbilityBuffs: filtered };
    });
  };

  const updateExtraBuffParams = (
    patch: Partial<NonNullable<NonNullable<Loadout['extraExternalBuffs']>['params']>>,
  ) => {
    setDraft((prev) => ({
      ...prev,
      extraExternalBuffs: {
        ...(prev.extraExternalBuffs ?? {}),
        params: {
          ...(prev.extraExternalBuffs?.params ?? {}),
          ...patch,
        },
      },
    }));
  };

  const isThermalActive = (() => {
    const def = getBuffDef('thermal-transfer');
    return def
      ? isBuffActiveInLoadout(def, draft.activeAbilityBuffs, isBuffAutoEnabled(def))
      : false;
  })();
  const isFuriousActive = (() => {
    const def = getBuffDef('furious-javelin');
    return def
      ? isBuffActiveInLoadout(def, draft.activeAbilityBuffs, isBuffAutoEnabled(def))
      : false;
  })();
  const isCriticalSurgeActive = (() => {
    const def = getBuffDef('critical-surge');
    return def
      ? isBuffActiveInLoadout(def, draft.activeAbilityBuffs, isBuffAutoEnabled(def))
      : false;
  })();

  const handleSave = async () => {
    const saved = await saveLoadout(draft);
    setDraft(saved);
  };

  const handleShare = async () => {
    const url = loadoutToShareUrl(draft, savedBuilds, rivens);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback: still set hash
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${url.split('#')[1] ?? ''}`);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const derivedBuffPills = useMemo(
    () => getActiveExternalBuffPills(loadoutEval?.derivedWeaponBuffs, 'decimal'),
    [loadoutEval?.derivedWeaponBuffs, locale],
  );

  const priceSummary = useLoadoutPriceSummary(draft, buildsById, itemsById);

  const combinedDps =
    (loadoutEval?.primary?.weaponStats?.dps.totalEffectiveDps ?? 0) +
    (loadoutEval?.secondary?.weaponStats?.dps.totalEffectiveDps ?? 0) +
    (loadoutEval?.melee?.weaponStats?.dps.totalEffectiveDps ?? 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
      {/* Left: Saved Loadouts List */}
      <section className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-surface p-3.5">
        <div className="flex items-center justify-between">
          <h1 className="flex items-center gap-1.5 text-sm font-bold text-orokin">
            <Layers className="h-4 w-4" />
            <span>{t('loadout.pageTitle')}</span>
          </h1>
          <button
            type="button"
            onClick={() => {
              const fresh = createEmptyLoadout();
              setDraft(fresh);
              setActiveLoadoutId(null);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-orokin/45 bg-orokin/15 px-2.5 text-xs font-semibold text-orokin-light hover:bg-orokin/25"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('loadout.newLoadout')}</span>
          </button>
        </div>

        <div className="flex max-h-[68vh] flex-col gap-2 overflow-y-auto pr-1">
          {loadouts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border-bright/60 bg-void/40 px-3 py-8 text-center text-xs text-ink-subtle">
              {t('loadout.noLoadouts')}
            </div>
          ) : (
            loadouts.map((l) => (
              <div
                key={l.id}
                onClick={() => {
                  setDraft(structuredClone(l));
                  setActiveLoadoutId(l.id);
                }}
                className={`cursor-pointer rounded-lg border p-2.5 transition ${
                  draft.id === l.id
                    ? 'border-orokin bg-orokin/15'
                    : 'border-border-subtle bg-surface-elevated hover:border-border-bright'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-ink">
                    {l.name}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteLoadout(l.id);
                    }}
                    aria-label={t('loadout.delete')}
                    className="rounded p-1 text-ink-subtle hover:bg-mismatch/20 hover:text-mismatch"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
                <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-ink-muted">
                  {l.activeAbilityBuffs
                    .filter((b) => !b.startsWith('!'))
                    .map((b) => (
                      <span
                        key={b}
                        className="rounded bg-void px-1.5 py-0.5 capitalize text-orokin-light"
                      >
                        {(() => {
                          const bd = getBuffDef(b);
                          return bd ? getLocalizedBuffLabel(bd.id, bd.label) : b;
                        })()}
                      </span>
                    ))}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Right: Loadout Editor & Buff Flow */}
      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              aria-label={t('loadout.loadoutName')}
              className="h-9 w-full max-w-sm rounded-lg border border-border-subtle bg-void px-3 text-sm font-bold text-ink focus:border-orokin focus:outline-none"
            />
            <p className="mt-1 text-xs text-ink-muted">{t('loadout.pageSubtitle')}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 text-xs font-semibold text-ink-secondary transition hover:border-orokin/50 hover:text-orokin-light"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>{t('topbar.exportPng')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-energy/45 bg-energy/15 px-3 text-xs font-semibold text-energy-bright hover:bg-energy/25"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-match" /> : <Share2 className="h-3.5 w-3.5" />}
              <span>{copied ? t('loadout.copied') : t('loadout.share')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-orokin/50 bg-orokin/20 px-3 text-xs font-semibold text-orokin-light hover:bg-orokin/30"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{t('loadout.save')}</span>
            </button>
          </div>
        </div>

        {/* Slot Pickers */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SlotPicker
            label={t('loadout.warframeSlot')}
            icon={<Shield className="h-3.5 w-3.5 text-orokin" />}
            value={draft.warframeBuildId ?? ''}
            builds={warframeBuilds}
            onChange={(val) =>
              setDraft((prev) => ({ ...prev, warframeBuildId: val || undefined }))
            }
            onOpen={() => draft.warframeBuildId && loadBuildById(draft.warframeBuildId)}
            statBadge={
              loadoutEval?.warframe?.warframeStats
                ? `${Math.round(loadoutEval.warframe.warframeStats.abilityStats.strength * 100)}% STR`
                : undefined
            }
          />
          <SlotPicker
            label={t('loadout.primarySlot')}
            icon={<Swords className="h-3.5 w-3.5 text-energy" />}
            value={draft.primaryBuildId ?? ''}
            builds={primaryBuilds}
            onChange={(val) =>
              setDraft((prev) => ({ ...prev, primaryBuildId: val || undefined }))
            }
            onOpen={() => draft.primaryBuildId && loadBuildById(draft.primaryBuildId)}
            statBadge={
              loadoutEval?.primary?.weaponStats
                ? `${formatDps(loadoutEval.primary.weaponStats.dps.totalEffectiveDps)} DPS`
                : undefined
            }
          />
          <SlotPicker
            label={t('loadout.secondarySlot')}
            icon={<Swords className="h-3.5 w-3.5 text-accent-sky" />}
            value={draft.secondaryBuildId ?? ''}
            builds={secondaryBuilds}
            onChange={(val) =>
              setDraft((prev) => ({ ...prev, secondaryBuildId: val || undefined }))
            }
            onOpen={() => draft.secondaryBuildId && loadBuildById(draft.secondaryBuildId)}
            statBadge={
              loadoutEval?.secondary?.weaponStats
                ? `${formatDps(loadoutEval.secondary.weaponStats.dps.totalEffectiveDps)} DPS`
                : undefined
            }
          />
          <SlotPicker
            label={t('loadout.meleeSlot')}
            icon={<Swords className="h-3.5 w-3.5 text-accent-rose" />}
            value={draft.meleeBuildId ?? ''}
            builds={meleeBuilds}
            onChange={(val) =>
              setDraft((prev) => ({ ...prev, meleeBuildId: val || undefined }))
            }
            onOpen={() => draft.meleeBuildId && loadBuildById(draft.meleeBuildId)}
            statBadge={
              loadoutEval?.melee?.weaponStats
                ? `${formatDps(loadoutEval.melee.weaponStats.dps.totalEffectiveDps)} DPS`
                : undefined
            }
          />
        </div>

        {/* Auto-Linked Exalted Weapons */}
        {linkedExaltedItems.length > 0 && (
          <div className="space-y-2 rounded-lg border border-orokin/25 bg-orokin/5 p-3">
            <div className="text-[10px] font-bold tracking-wider text-orokin uppercase">
              {t('wf.linkedExalted')}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {linkedExaltedItems.map((exItem) => (
                <SlotPicker
                  key={exItem.id}
                  label={getLocalizedName(exItem, localeStrings)}
                  icon={<Swords className="h-3.5 w-3.5 text-orokin-light" />}
                  value={draft.exaltedBuildIds?.[exItem.id] ?? ''}
                  builds={exaltedBuilds.filter((b) => b.itemId === exItem.id)}
                  onChange={(val) =>
                    setDraft((prev) => ({
                      ...prev,
                      exaltedBuildIds: {
                        ...(prev.exaltedBuildIds ?? {}),
                        [exItem.id]: val,
                      },
                    }))
                  }
                  onOpen={() => {
                    const id = draft.exaltedBuildIds?.[exItem.id];
                    if (id) loadBuildById(id);
                  }}
                  statBadge={
                    loadoutEval?.exalted?.[exItem.id]?.weaponStats
                      ? `${formatDps(loadoutEval.exalted[exItem.id]?.weaponStats?.dps.totalEffectiveDps)} DPS`
                      : undefined
                  }
                />
              ))}
            </div>
          </div>
        )}

        {/* Active Warframe / Augment & Squad Buff Toggles */}
        <div className="space-y-3 border-t border-border-subtle pt-3">
          <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-ink-muted uppercase">
            <Flame className="h-3.5 w-3.5 text-accent-amber-strong" />
            <span>{t('loadout.activeBuffs')}</span>
          </div>

          {/* Group 1: Warframe / Augment Buffs */}
          <div className="space-y-1.5 rounded-lg border border-border-subtle bg-void/40 p-2.5">
            <div className="text-[10px] font-semibold tracking-wider text-orokin uppercase">
              {t('loadout.warframeAugmentBuffs')}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {warframeAugmentBuffs.map((def) => {
                const autoEnabled = isBuffAutoEnabled(def);
                const active = isBuffActiveInLoadout(
                  def,
                  draft.activeAbilityBuffs,
                  autoEnabled,
                );
                return (
                  <button
                    key={def.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleBuff(def)}
                    title={getLocalizedBuffNote(def.id, def.notes)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? BUFF_GROUP_ACCENT[def.group]
                        : 'border-border-subtle bg-void text-ink-muted hover:border-border-bright hover:text-ink-secondary'
                    }`}
                  >
                    <span>{getLocalizedBuffLabel(def.id, def.label)}</span>
                    {autoEnabled && (
                      <span className="rounded bg-match/20 px-1 py-0.2 text-[9px] font-bold tracking-wider text-match uppercase">
                        {t('loadout.autoBadge')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Group 2: Squad / External Buffs */}
          <div className="space-y-2 rounded-lg border border-border-subtle bg-void/40 p-2.5">
            <div className="text-[10px] font-semibold tracking-wider text-ink-secondary uppercase">
              {t('loadout.squadExternalBuffs')}
            </div>
            {(['multipliers', 'combining_elemental', 'standalone_elemental', 'fire_rate_crit'] as const).map(
              (group) => {
                const defs = squadExternalBuffs.filter((d) => d.group === group);
                if (defs.length === 0) return null;
                return (
                  <div key={group} className="space-y-1">
                    <div className="text-[9.5px] font-medium tracking-wider text-ink-subtle uppercase">
                      {getLocalizedBuffGroup(group)}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {defs.map((def) => {
                        const active = isBuffActiveInLoadout(
                          def,
                          draft.activeAbilityBuffs,
                          false,
                        );
                        return (
                          <button
                            key={def.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleBuff(def)}
                            title={getLocalizedBuffNote(def.id, def.notes)}
                            className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                              active
                                ? BUFF_GROUP_ACCENT[def.group]
                                : 'border-border-subtle bg-void text-ink-muted hover:border-border-bright hover:text-ink-secondary'
                            }`}
                          >
                            {getLocalizedBuffLabel(def.id, def.label)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              },
            )}
          </div>

          {/* Inline variable buff parameter controls */}
          {(isThermalActive || isFuriousActive || isCriticalSurgeActive) && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-energy/25 bg-energy/5 px-3 py-2 text-xs">
              {isThermalActive && (
                <label className="flex items-center gap-1.5 text-ink-secondary">
                  <span className="font-semibold text-energy-bright">{getLocalizedBuffLabel('thermal-transfer', 'Thermal Transfer')}:</span>
                  <select
                    aria-label={t('buffs.thermalElementAria')}
                    value={
                      draft.extraExternalBuffs?.params?.thermalTransferElement ??
                      DEFAULT_THERMAL_TRANSFER_ELEMENT
                    }
                    onChange={(e) =>
                      updateExtraBuffParams({
                        thermalTransferElement: e.target.value as ThermalTransferElement,
                      })
                    }
                    className="h-7 rounded border border-border-subtle bg-void px-2 text-xs text-ink focus:border-orokin focus:outline-none"
                  >
                    {(['cold', 'heat', 'blast'] as const).map((el) => (
                      <option key={el} value={el}>
                        {t(`dmg.${el}`)}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {isFuriousActive && (
                <label className="flex items-center gap-1.5 text-ink-secondary">
                  <span className="font-semibold text-orokin-light">{getLocalizedBuffLabel('furious-javelin', 'Furious Javelin')}:</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    aria-label={t('buffs.furiousEnemiesAria')}
                    value={
                      draft.extraExternalBuffs?.params?.furiousJavelinEnemies ??
                      DEFAULT_FURIOUS_JAVELIN_ENEMIES
                    }
                    onChange={(e) =>
                      updateExtraBuffParams({
                        furiousJavelinEnemies: Math.max(
                          0,
                          Math.min(100, Math.round(Number(e.target.value) || 0)),
                        ),
                      })
                    }
                    className="h-7 w-14 rounded border border-border-subtle bg-void px-1.5 text-center font-mono text-xs text-ink focus:border-orokin focus:outline-none"
                  />
                  <span className="text-[11px] text-ink-muted">{t('buffs.enemiesHit')}</span>
                </label>
              )}

              {isCriticalSurgeActive && (
                <label className="flex items-center gap-1.5 text-ink-secondary">
                  <span className="font-semibold text-accent-amber">{getLocalizedBuffLabel('critical-surge', 'Critical Surge')}:</span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    step={1}
                    aria-label={t('buffs.criticalSurgeMetersAria')}
                    value={
                      draft.extraExternalBuffs?.params?.criticalSurgeMeters ??
                      DEFAULT_CRITICAL_SURGE_METERS
                    }
                    onChange={(e) =>
                      updateExtraBuffParams({
                        criticalSurgeMeters: Math.max(
                          0,
                          Math.min(200, Number(e.target.value) || 0),
                        ),
                      })
                    }
                    className="h-7 w-14 rounded border border-border-subtle bg-void px-1.5 text-center font-mono text-xs text-ink focus:border-orokin focus:outline-none"
                  />
                  <span className="font-mono text-[11px] text-ink-muted">
                    m (
                    {Math.round(
                      resolveBuffScaledValue(getBuffDef('critical-surge')!, {
                        abilityStrength: warframeStrength,
                        params: draft.extraExternalBuffs?.params,
                      }) * 100,
                    )}
                    % / 250% cap)
                  </span>
                </label>
              )}
            </div>
          )}
        </div>

        {/* Live Buff Flow & Combined Effective DPS */}
        <div className="grid grid-cols-1 gap-3 border-t border-border-subtle pt-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border-subtle bg-void/60 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-energy-bright uppercase">
              <ArrowRight className="h-3.5 w-3.5" />
              <span>{t('loadout.buffFlow')}</span>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-ink-secondary">
              {derivedBuffPills.map((pill) => (
                <span key={pill.key}>
                  {pill.label} {pill.valueText}
                </span>
              ))}
              {derivedBuffPills.length === 0 ? (
                <span className="text-ink-subtle">{t('loadout.noBuffFlow')}</span>
              ) : null}
            </div>
          </div>

          <div className="rounded-lg border border-orokin/35 bg-gradient-to-br from-orokin/15 to-surface-elevated p-3">
            <div className="text-[10px] font-bold tracking-wider text-orokin uppercase">
              {t('loadout.combinedDps')}
            </div>
            <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-orokin-light">
              {formatDps(combinedDps)}
            </div>
          </div>
        </div>

        {/* Loadout Price (Warframe.Market) Summary */}
        <div className="space-y-2.5 rounded-lg border border-border-subtle bg-void/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-orokin uppercase">
              <Coins className="h-3.5 w-3.5" />
              <span>{t('price.loadoutTitle')}</span>
              {priceSummary.hasFallbackRank && (
                <Tooltip.Root>
                  <Tooltip.Trigger asChild>
                    <span className="inline-flex cursor-help items-center text-accent-amber">
                      <Info className="h-3 w-3" />
                    </span>
                  </Tooltip.Trigger>
                  <Tooltip.Portal>
                    <Tooltip.Content
                      side="top"
                      sideOffset={4}
                      className="z-50 max-w-[220px] rounded border border-border-bright bg-surface-elevated px-2 py-1 text-[10px] font-normal normal-case tracking-normal text-ink-secondary shadow-xl"
                    >
                      {t('price.fallbackNote')}
                      <Tooltip.Arrow className="fill-border-bright" />
                    </Tooltip.Content>
                  </Tooltip.Portal>
                </Tooltip.Root>
              )}
            </div>

            {priceSummary.unpricedCount > 0 && (
              <span className="rounded border border-border-subtle bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                {t('price.unpricedCount', { count: priceSummary.unpricedCount })}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md border border-orokin/35 bg-orokin/10 p-2">
              <div className="text-[10px] font-semibold tracking-wider text-orokin uppercase">
                {t('price.loadoutFullValue')}
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-orokin-light">
                {t('price.platSuffix', { price: priceSummary.fullValue.toLocaleString() })}
              </div>
            </div>
            <div className="rounded-md border border-border-subtle bg-surface-elevated p-2">
              <div className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                {t('price.remainingCost')}
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-energy-bright">
                {t('price.platSuffix', { price: priceSummary.remainingCost.toLocaleString() })}
              </div>
            </div>
          </div>

          {priceSummary.dedupedCount > 0 && (
            <p className="text-[11px] text-ink-muted">
              {t('price.dedupedNote', { count: priceSummary.dedupedCount })}
            </p>
          )}

          {priceSummary.buildBreakdown.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {priceSummary.buildBreakdown.map((entry) => (
                <div
                  key={entry.buildId}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface-elevated px-2 py-1 text-[11px]"
                >
                  <span className="text-[9px] font-semibold tracking-wider text-ink-subtle uppercase">
                    {t(`category.${entry.itemCategory}`)}
                  </span>
                  <span className="font-medium text-ink-secondary">
                    {(() => {
                      const b = buildsById[entry.buildId];
                      const it = b ? itemsById[b.itemId] : undefined;
                      return it ? getLocalizedName(it, localeStrings) : entry.itemName;
                    })()}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-orokin-light">
                    {t('price.platSuffix', { price: entry.fullValue.toLocaleString() })}
                  </span>
                  {entry.unpricedCount > 0 && (
                    <span className="font-mono text-[9px] text-ink-muted">
                      {t('price.unpricedCount', { count: entry.unpricedCount })}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <LoadoutExportModal
        open={exportOpen}
        onOpenChange={setExportOpen}
        loadout={draft}
        buildsById={buildsById}
        itemsById={itemsById}
        modsById={modsById}
        rivensById={rivensById}
        arcanesById={arcanesById}
        loadoutEval={loadoutEval}
        combinedDps={combinedDps}
        enemyTarget={enemyTarget}
        localeStrings={localeStrings}
        phase2Catalog={phase2Catalog}
      />
    </div>
  );
}

function SlotPicker({
  label,
  icon,
  value,
  builds,
  onChange,
  onOpen,
  statBadge,
}: {
  label: string;
  icon: React.ReactNode;
  value: string;
  builds: Build[];
  onChange: (val: string) => void;
  onOpen: () => void;
  statBadge?: string;
}) {
  return (
    <div className="space-y-1.5 rounded-lg border border-border-subtle bg-void/60 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-secondary">
          {icon}
          <span>{label}</span>
        </span>
        {statBadge && (
          <span className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-bold text-orokin-light">
            {statBadge}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 min-w-0 flex-1 rounded border border-border-subtle bg-surface-elevated px-2 text-xs text-ink focus:border-orokin focus:outline-none"
        >
          <option value="">{t('loadout.none')}</option>
          {builds.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {value && (
          <button
            type="button"
            onClick={onOpen}
            className="h-8 rounded border border-border-subtle bg-surface-elevated px-2 text-[11px] font-medium text-energy-bright hover:border-energy/50"
          >
            {t('loadout.openBuild')}
          </button>
        )}
      </div>
    </div>
  );
}
