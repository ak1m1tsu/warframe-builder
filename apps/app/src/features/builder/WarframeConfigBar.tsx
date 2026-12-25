import { useMemo } from 'react';
import * as Switch from '@radix-ui/react-switch';
import { ArrowUpRight, Gem, Sparkles, Swords, X } from 'lucide-react';
import type { ArchonShardColor, ArchonShardSlot } from '@wf-builder/data';
import { useBuilderStore } from '../../store/useBuilderStore';
import { findItemById } from '../../lib/data/loader';
import { getLocalizedAbilityName, getLocalizedName, t } from '../../i18n';
import { getLocalizedShardColor, getLocalizedSourceWarframe } from '../../i18n/labels';
import {
  ARCHON_SHARD_PALETTE,
  ArchonShardIcon,
  formatShardOptionLabel,
  formatShardShortLabel,
} from '../../components/ui/archonShardVisuals';

const SHARD_COLORS: readonly ArchonShardColor[] = [
  'crimson',
  'amber',
  'azure',
  'topaz',
  'emerald',
  'violet',
] as const;

export function WarframeConfigBar() {
  const catalog = useBuilderStore((s) => s.catalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const phase2Catalog = useBuilderStore((s) => s.phase2Catalog);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const calculation = useBuilderStore((s) => s.calculation);

  const setHelminth = useBuilderStore((s) => s.setHelminth);
  const setArchonShard = useBuilderStore((s) => s.setArchonShard);
  const removeArchonShard = useBuilderStore((s) => s.removeArchonShard);
  const selectItem = useBuilderStore((s) => s.selectItem);

  const item = useMemo(
    () => (catalog && activeBuild ? findItemById(catalog, activeBuild.itemId) : undefined),
    [catalog, activeBuild],
  );

  const linkedExaltedWeapons = useMemo(() => {
    if (!catalog || !item || item.category !== 'warframe') return [];
    const ids = item.exaltedWeaponIds ?? [];
    return ids
      .map((id) => catalog.weapons.find((w) => w.id === id))
      .filter((w): w is NonNullable<typeof w> => Boolean(w));
  }, [catalog, item]);

  if (!activeBuild || !item || item.category !== 'warframe') return null;

  const helminthAbilities = phase2Catalog?.helminthAbilities ?? [];
  const shardBonuses = phase2Catalog?.archonShards ?? [];
  const currentHelminth = activeBuild.helminth;
  const currentShards = activeBuild.archonShards ?? [];
  const abilityStrength = calculation?.warframeStats?.abilityStats.strength ?? 1;
  const warframeEnergy = calculation?.warframeStats?.energy ?? 0;
  const cavShardCount = currentShards.filter(
    (s) => s.color === 'crimson' || s.color === 'azure' || s.color === 'violet',
  ).length;
  const shardBonusesById = new Map(shardBonuses.map((b) => [b.id, b]));

  const getShardAt = (idx: 0 | 1 | 2 | 3 | 4): ArchonShardSlot | undefined =>
    currentShards.find((s) => s.slotIndex === idx);

  const getBonusesForColor = (color: ArchonShardColor) =>
    shardBonuses.filter((b) => b.color === color);

  return (
    <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.12em] text-orokin uppercase">
          <Sparkles className="h-3.5 w-3.5" />
          <span>{t('wf.configTitle')}</span>
        </h2>

        {/* Linked Exalted Weapons Pills */}
        {linkedExaltedWeapons.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
              {t('wf.linkedExalted')}:
            </span>
            {linkedExaltedWeapons.map((exalted) => (
              <button
                key={exalted.id}
                type="button"
                onClick={() => selectItem(exalted.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-orokin/45 bg-orokin/10 px-2.5 py-0.5 text-[11px] font-medium text-orokin-light transition hover:bg-orokin/25"
              >
                <Swords className="h-3 w-3" />
                <span>{getLocalizedName(exalted, localeStrings)}</span>
                <span className="rounded bg-void/80 px-1 py-0.2 font-mono text-[10px] text-energy-bright">
                  {Math.round(abilityStrength * 100)}% STR
                </span>
                <ArrowUpRight className="h-3 w-3 opacity-80" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Helminth Subsume Picker */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-void/60 p-2">
        <span className="text-[10px] font-semibold tracking-wider text-accent-riven uppercase">
          {t('wf.helminth')}
        </span>

        <select
          value={currentHelminth?.replacedSlot ?? 1}
          onChange={(e) => {
            const slot = Number(e.target.value) as 1 | 2 | 3 | 4;
            if (currentHelminth) {
              setHelminth({ replacedSlot: slot, abilityId: currentHelminth.abilityId });
            }
          }}
          aria-label={t('wf.replaceSlot')}
          className="h-7 rounded-md border border-border-subtle bg-surface-elevated px-2 text-xs text-ink focus:border-accent-riven-strong focus:outline-none"
        >
          {([1, 2, 3, 4] as const).map((slotNum) => (
            <option key={slotNum} value={slotNum}>
              {t('wf.abilitySlot', { slot: slotNum })}
            </option>
          ))}
        </select>

        <select
          value={currentHelminth?.abilityId ?? ''}
          onChange={(e) => {
            const abilityId = e.target.value;
            if (!abilityId) {
              setHelminth(undefined);
              return;
            }
            setHelminth({
              replacedSlot: currentHelminth?.replacedSlot ?? 1,
              abilityId,
            });
          }}
          aria-label={t('wf.helminth')}
          className="h-7 min-w-[180px] flex-1 rounded-md border border-border-subtle bg-surface-elevated px-2 text-xs text-ink focus:border-accent-riven-strong focus:outline-none"
        >
          <option value="">{t('wf.helminthNone')}</option>
          {helminthAbilities.map((ab) => (
            <option key={ab.id} value={ab.id}>
              {getLocalizedAbilityName(ab, localeStrings)} ({getLocalizedSourceWarframe(ab.sourceWarframe)})
              {ab.diminished ? ` — ${t('wf.diminished')}` : ''}
            </option>
          ))}
        </select>

        {currentHelminth && (
          <button
            type="button"
            onClick={() => setHelminth(undefined)}
            aria-label={t('grid.clear')}
            className="rounded p-1 text-ink-subtle hover:bg-mismatch/20 hover:text-mismatch"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* 5 Archon Shard Slots (all 6 colors + Tauforged toggle + bonus selector) */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
          <Gem className="h-3 w-3 text-energy" />
          <span>{t('wf.archonShards')} (5)</span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {([0, 1, 2, 3, 4] as const).map((slotIndex) => {
            const shard = getShardAt(slotIndex);
            const activeColor = shard?.color ?? 'crimson';
            const palette = shard ? ARCHON_SHARD_PALETTE[shard.color] : undefined;
            const colorBonuses = getBonusesForColor(activeColor);
            const activeBonusDef = shard ? shardBonusesById.get(shard.bonusId) : undefined;
            const shortBadge = shard
              ? formatShardShortLabel(shard, activeBonusDef, {
                  cavShardCount,
                  warframeEnergy,
                })
              : null;

            return (
              <div
                key={slotIndex}
                className={`flex min-w-0 flex-col gap-1.5 rounded-lg border p-2 transition ${
                  shard && palette
                    ? `${shard.tauforged ? palette.tauBorderClass : palette.borderClass} ${palette.bgClass}`
                    : 'border-dashed border-border-bright/70 bg-void/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-ink-secondary">
                    <ArchonShardIcon
                      color={shard?.color}
                      tauforged={shard?.tauforged}
                      size={18}
                      className="shrink-0"
                    />
                    <span>#{slotIndex + 1}</span>
                    {shard?.tauforged && (
                      <span className="rounded border border-accent-amber-strong/60 bg-accent-amber-strong/20 px-1 text-[8px] font-bold tracking-wider text-accent-amber uppercase">
                        {t('wf.tauforged')}
                      </span>
                    )}
                  </span>

                  {shard ? (
                    <div className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1 text-[10px] font-medium text-ink-secondary">
                        <Switch.Root
                          checked={shard.tauforged}
                          onCheckedChange={(checked) =>
                            setArchonShard({ ...shard, tauforged: checked })
                          }
                          aria-label={t('wf.shardTauAria', { index: slotIndex + 1 })}
                          className="relative h-3.5 w-6 rounded-full border border-border-bright bg-void transition data-[state=checked]:border-orokin data-[state=checked]:bg-orokin/35"
                        >
                          <Switch.Thumb className="block h-2.5 w-2.5 translate-x-0.5 rounded-full bg-ink-subtle transition data-[state=checked]:translate-x-3 data-[state=checked]:bg-orokin-light" />
                        </Switch.Root>
                        <span className={shard.tauforged ? 'text-orokin-light' : 'text-ink-muted'}>
                          {t('wf.tauforged')}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeArchonShard(slotIndex)}
                        aria-label={t('grid.clear')}
                        className="rounded p-0.5 text-ink-subtle hover:bg-mismatch/20 hover:text-mismatch"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[10px] text-ink-subtle">{t('wf.shardEmpty')}</span>
                  )}
                </div>

                {/* Color Selector */}
                <select
                  value={shard?.color ?? ''}
                  onChange={(e) => {
                    const color = e.target.value as ArchonShardColor | '';
                    if (!color) {
                      removeArchonShard(slotIndex);
                      return;
                    }
                    const firstBonus = getBonusesForColor(color)[0];
                    setArchonShard({
                      slotIndex,
                      color,
                      tauforged: shard?.tauforged ?? false,
                      bonusId: firstBonus?.id ?? `${color}_default`,
                    });
                  }}
                  aria-label={t('wf.shardColorAria', { index: slotIndex + 1 })}
                  className="h-7 w-full rounded border border-border-subtle bg-void px-1.5 text-[11px] text-ink focus:border-energy focus:outline-none"
                >
                  <option value="">{t('wf.shardEmpty')}</option>
                  {SHARD_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {getLocalizedShardColor(c)}
                    </option>
                  ))}
                </select>

                {/* Bonus Selector */}
                {shard && (
                  <>
                    <select
                      value={shard.bonusId}
                      onChange={(e) => setArchonShard({ ...shard, bonusId: e.target.value })}
                      aria-label={t('wf.shardBonusAria', { index: slotIndex + 1 })}
                      title={activeBonusDef?.notes ?? activeBonusDef?.label}
                      className="h-7 w-full rounded border border-border-subtle bg-void px-1.5 text-[10px] text-ink-secondary focus:border-energy focus:outline-none"
                    >
                      {colorBonuses.length > 0 ? (
                        colorBonuses.map((bonus) => (
                          <option key={bonus.id} value={bonus.id}>
                            {formatShardOptionLabel(bonus, shard.tauforged)}
                          </option>
                        ))
                      ) : (
                        <option value={shard.bonusId}>{shard.bonusId}</option>
                      )}
                    </select>

                    {shortBadge && palette && (
                      <div className="flex items-center justify-between gap-1 text-[9.5px]">
                        <span
                          className={`truncate font-mono font-semibold ${palette.textClass}`}
                          title={activeBonusDef?.notes ?? activeBonusDef?.label}
                        >
                          {shortBadge}
                        </span>
                        {activeBonusDef?.maxStacks && (
                          <span className="shrink-0 rounded border border-accent-amber-strong/35 bg-accent-amber-strong/10 px-1 font-mono text-[8.5px] text-accent-amber">
                            {t('wf.maxStacks')}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
