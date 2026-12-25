import { useMemo, useState } from 'react';
import * as Slider from '@radix-ui/react-slider';
import * as Switch from '@radix-ui/react-switch';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  Coins,
  Crosshair,
  ExternalLink,
  Flame,
  Gem,
  RefreshCw,
  Shield,
  Skull,
  Swords,
  Zap,
} from 'lucide-react';
import type { Arcane, DamageMap, DamageType, Faction, Mod } from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../../store/useBuilderStore';
import { collectBuildMarketRequests } from '../pricing/service';
import { formatRelativeAge, isTauriRuntime, useBuildPriceSummary } from '../pricing/useMarketPrices';
import { ENEMY_PRESETS } from '../../lib/data/loader';
import { getLocalizedAbilityName, getLocalizedEnemyName, getLocalizedName, t } from '../../i18n';
import {
  formatLocalizedElementSource,
  getLocalizedDrName,
  getLocalizedDrScope,
  getLocalizedEnergyNote,
} from '../../i18n/labels';
import { ElementChip } from '../../components/ui/ElementChip';

const ALL_FACTIONS: readonly Faction[] = [
  'grineer',
  'kuva_grineer',
  'corpus',
  'corpus_amalgam',
  'infested',
  'infested_deimos',
  'corrupted',
  'sentient',
  'narmer',
  'murmur',
  'scaldra',
  'techrot',
  'zariman',
] as const;

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  if (n >= 100) return Math.round(n).toLocaleString();
  return n.toFixed(1);
}

function sortedDamageEntries(map: DamageMap | undefined): [DamageType, number][] {
  if (!map) return [];
  return (Object.entries(map) as [DamageType, number | undefined][])
    .filter((entry): entry is [DamageType, number] => (entry[1] ?? 0) > 0.001)
    .sort((a, b) => b[1] - a[1]);
}

export function StatPanel() {
  const calculation = useBuilderStore((s) => s.calculation);
  const catalog = useBuilderStore((s) => s.catalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const enemyTarget = useBuilderStore((s) => s.enemyTarget);
  const updateEnemyTarget = useBuilderStore((s) => s.updateEnemyTarget);
  const updateEnemyDebuffs = useBuilderStore((s) => s.updateEnemyDebuffs);
  const setEnemyTarget = useBuilderStore((s) => s.setEnemyTarget);

  const modsByName = new Map<string, Mod>();
  const arcaneNameMap = new Map<string, string>();
  if (catalog) {
    for (const m of catalog.mods) modsByName.set(m.name.toLowerCase(), m);
    for (const a of catalog.arcanes) {
      arcaneNameMap.set(a.name.toLowerCase(), getLocalizedName(a, localeStrings));
    }
  }
  const formatElementSource = (source: string) =>
    formatLocalizedElementSource(source, localeStrings, modsByName, arcaneNameMap);

  const weaponStats = calculation?.weaponStats;
  const warframeStats = calculation?.warframeStats;

  return (
    <aside className="flex flex-col gap-3 lg:sticky lg:top-[64px]">
      {/* Weapon Stats Card */}
      {weaponStats && (
        <section id="stat-sec-combat" className="scroll-mt-[68px] rounded-xl border border-border-subtle bg-surface p-3 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] text-orokin uppercase">
              <Crosshair className="h-3.5 w-3.5" />
              <span>{t('stats.title')}</span>
            </h2>
            <span
              className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                weaponStats.gunCoApplied.mode === 'multiplicative'
                  ? 'border-orokin/50 bg-orokin/15 text-orokin-light'
                  : weaponStats.gunCoApplied.mode === 'additive'
                    ? 'border-energy/40 bg-energy/15 text-energy-bright'
                    : 'border-border-subtle bg-void text-ink-muted'
              }`}
            >
              {t('stats.gunCo')}:{' '}
              {weaponStats.gunCoApplied.mode === 'multiplicative'
                ? t('stats.gunCoMultiplicative')
                : weaponStats.gunCoApplied.mode === 'additive'
                  ? t('stats.gunCoAdditive')
                  : t('stats.gunCoNone')}
            </span>
          </div>

          {/* Primary DPS Hero */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-orokin/35 bg-gradient-to-br from-orokin/15 to-surface-elevated p-2.5">
              <div className="text-[10px] font-semibold tracking-wider text-orokin uppercase">
                {t('stats.totalEffective')}
              </div>
              <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-ink">
                {formatNumber(weaponStats.dps.totalEffectiveDps)}
              </div>
              {weaponStats.dps.timeToKillSeconds !== undefined && (
                <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                  {t('stats.ttk')}: {weaponStats.dps.timeToKillSeconds.toFixed(2)}s
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border-subtle bg-surface-elevated p-2.5">
              <div className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                {t('stats.rawBurst')}
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-energy-bright">
                {formatNumber(weaponStats.dps.rawBurstDps)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                {t('stats.rawSustained')}: {formatNumber(weaponStats.dps.rawSustainedDps)}
              </div>
            </div>
          </div>

          {/* Key Weapon Metrics Grid */}
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <MetricRow
              label={t('stats.critChance')}
              value={`${(weaponStats.critChance * 100).toFixed(1)}%`}
              accent={weaponStats.critChance >= 1 ? 'text-orokin-light' : 'text-ink'}
            />
            <MetricRow
              label={t('stats.critMult')}
              value={`${weaponStats.critMultiplier.toFixed(2)}x`}
            />
            <MetricRow
              label={t('stats.statusChance')}
              value={`${(weaponStats.statusChancePerProjectile * 100).toFixed(1)}%`}
              accent="text-energy-bright"
            />
            <MetricRow
              label={t('stats.statusPerSec')}
              value={weaponStats.statusProcsPerSecond.toFixed(2)}
              accent="text-energy-bright"
            />
            <MetricRow
              label={t('stats.multishot')}
              value={weaponStats.multishot.toFixed(2)}
            />
            <MetricRow
              label={t('stats.fireRate')}
              value={weaponStats.fireRate.toFixed(2)}
            />
            {weaponStats.magazineSize !== undefined && (
              <MetricRow
                label={t('stats.magazine')}
                value={String(Math.round(weaponStats.magazineSize))}
              />
            )}
            {weaponStats.reloadTime !== undefined && (
              <MetricRow
                label={t('stats.reload')}
                value={`${weaponStats.reloadTime.toFixed(2)}s`}
              />
            )}
            {weaponStats.ammoEfficiency !== undefined && (
              <MetricRow
                label={t('stats.ammoEfficiency')}
                value={`${(weaponStats.ammoEfficiency * 100).toFixed(0)}%${
                  weaponStats.ammoEfficiencyCapped ? ` (${t('stats.ammoEfficiencyCap')})` : ''
                }`}
                accent={weaponStats.ammoEfficiencyCapped ? 'text-orokin-light' : 'text-ink'}
              />
            )}
          </div>

          {/* Damage Breakdown Chips */}
          <div className="space-y-2 border-t border-border-subtle pt-2.5">
            <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
              <span>{t('stats.damageBreakdown')} ({t('stats.direct')})</span>
              <span className="font-mono text-ink-secondary">
                {formatNumber(weaponStats.damageBreakdown.totalPerShot)} {t('formulas.perShotShort')}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sortedDamageEntries(weaponStats.damageBreakdown.direct).map(
                ([dmgType, val]) => {
                  const weight = weaponStats.statusWeighting[dmgType];
                  return (
                    <ElementChip
                      key={dmgType}
                      damageType={dmgType}
                      value={val}
                      percent={weight !== undefined ? weight * 100 : undefined}
                    />
                  );
                },
              )}
            </div>

            {weaponStats.damageBreakdown.radial &&
              sortedDamageEntries(weaponStats.damageBreakdown.radial).length > 0 && (
                <div className="space-y-1 pt-1">
                  <div className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
                    {t('stats.radial')}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {sortedDamageEntries(weaponStats.damageBreakdown.radial).map(
                      ([dmgType, val]) => (
                        <ElementChip key={`rad-${dmgType}`} damageType={dmgType} value={val} compact />
                      ),
                    )}
                  </div>
                </div>
              )}

            {/* Elemental Combining Order Trace */}
            {weaponStats.elementalOrder.length > 0 && (
              <div className="rounded-lg border border-border-subtle bg-void/60 p-2">
                <div className="mb-1 text-[9px] font-semibold tracking-wider text-ink-subtle uppercase">
                  {t('stats.elementalOrder')}
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[10px]">
                  {weaponStats.elementalOrder.map((step, i) => (
                    <span
                      key={`${step.source}-${i}`}
                      className="inline-flex items-center gap-1 rounded bg-surface-elevated px-1.5 py-0.5 text-ink-secondary"
                    >
                      <span className="text-ink-subtle">{i + 1}.</span>
                      <span>{formatElementSource(step.source)}</span>
                      <span className="font-mono text-energy-bright">
                        ({t(`dmg.${step.damageType}`)})
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Status Proc / DoT DPS Breakdown Card */}
      {weaponStats && weaponStats.dotSummary && (
        <section id="stat-sec-dot" className="scroll-mt-[68px] rounded-xl border border-border-subtle bg-surface p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] text-accent-orange uppercase">
              <Flame className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap">{t('stats.dotTitle')}</span>
            </h2>
            {weaponStats.dotSummary.slashBypassesArmor && (
              <span className="shrink-0 whitespace-nowrap rounded border border-accent-rose-strong/40 bg-accent-rose-strong/15 px-1.5 py-0.5 text-[9px] font-bold text-accent-rose uppercase">
                {t('dmg.slash')}: {t('stats.slashBypass')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-1.5 text-xs">
            <MetricRow
              label={t('stats.totalDotDps')}
              value={formatNumber(weaponStats.dotSummary.totalDotDps)}
              accent="text-accent-orange"
            />
            <MetricRow
              label={t('stats.factionDoubleDip')}
              value={`${weaponStats.dotSummary.factionDoubleDipMultiplier.toFixed(2)}x`}
              accent="text-orokin-light"
            />
          </div>

          {sortedDamageEntries(weaponStats.dotSummary.byType).length > 0 ? (
            <div className="space-y-1">
              {sortedDamageEntries(weaponStats.dotSummary.byType).map(([dmgType, dpsVal]) => {
                const procsPerSec = weaponStats.dotSummary?.procsPerSecondByType[dmgType] ?? 0;
                return (
                  <div
                    key={`dot-${dmgType}`}
                    className="flex items-center justify-between rounded-md border border-border-subtle bg-void/60 px-2 py-1 text-xs"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="capitalize text-ink-secondary">{t(`dmg.${dmgType}`)}</span>
                      {dmgType === 'slash' && (
                        <span className="rounded bg-accent-rose-strong/20 px-1 text-[9px] font-semibold text-accent-rose">
                          True
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                      <span className="text-ink-muted">
                        {procsPerSec.toFixed(2)} {t('stats.procsPerSec')}
                      </span>
                      <span className="font-semibold text-accent-orange">
                        {formatNumber(dpsVal)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-ink-subtle">{t('stats.noDotProcs')}</p>
          )}

          <div className="flex items-center justify-between rounded-lg border border-orokin/35 bg-orokin/10 px-2.5 py-1.5">
            <span className="text-[11px] font-semibold text-orokin">
              {t('stats.steadyStateTotal')}
            </span>
            <span className="font-mono text-sm font-bold tabular-nums text-orokin-light">
              {formatNumber(weaponStats.dps.totalEffectiveDps)}
            </span>
          </div>
        </section>
      )}

      {/* Melee Summary Card */}
      {weaponStats && weaponStats.meleeSummary && (
        <section id="stat-sec-melee" className="scroll-mt-[68px] rounded-xl border border-border-subtle bg-surface p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] text-energy-bright uppercase">
              <Swords className="h-3.5 w-3.5" />
              <span>{t('stats.meleeSummary')}</span>
            </h2>
            {weaponStats.meleeSummary.isTennokai && (
              <span className="rounded border border-orokin/50 bg-orokin/15 px-1.5 py-0.5 text-[9px] font-bold text-orokin-light uppercase">
                {t('stats.tennokaiActive')}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <MetricRow
              label={t('stats.comboMultiplier')}
              value={`${weaponStats.meleeSummary.comboMultiplier}x`}
              accent="text-energy-bright"
            />
            <MetricRow
              label={t('stats.followThrough')}
              value={`${Math.round(weaponStats.meleeSummary.followThrough * 100)}%`}
            />
            <MetricRow
              label={t('stats.bloodRush')}
              value={`+${Math.round(weaponStats.meleeSummary.bloodRushBonus * 100)}%`}
              accent="text-orokin-light"
            />
            <MetricRow
              label={t('stats.weepingWounds')}
              value={`+${Math.round(weaponStats.meleeSummary.weepingWoundsBonus * 100)}%`}
              accent="text-energy-bright"
            />
            <MetricRow
              label={t('stats.stanceMult')}
              value={`${weaponStats.meleeSummary.stanceMultiplier.toFixed(2)}x`}
            />
            {weaponStats.meleeSummary.heavyAttackMultiplier !== undefined && (
              <MetricRow
                label={t('stats.heavyMult')}
                value={`${weaponStats.meleeSummary.heavyAttackMultiplier.toFixed(1)}x`}
              />
            )}
          </div>
        </section>
      )}

      {/* Warframe Stats Card */}
      {warframeStats && (
        <section id="stat-sec-vitals" className="scroll-mt-[68px] rounded-xl border border-border-subtle bg-surface p-3 space-y-3">
          <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] text-orokin uppercase">
            <Shield className="h-3.5 w-3.5" />
            <span>{t('stats.vitals')}</span>
          </h2>

          {/* Survivability Hero */}
          {warframeStats.survivability && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-orokin/35 bg-gradient-to-br from-orokin/15 to-surface-elevated p-2.5">
                  <div className="text-[10px] font-semibold tracking-wider text-orokin uppercase">
                    {t('stats.totalEhp')}
                  </div>
                  <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-ink">
                    {formatNumber(warframeStats.survivability.totalEhp)}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                    {t('stats.totalDr')}: {warframeStats.survivability.totalDrPercent.toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-lg border border-energy/35 bg-surface-elevated p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-semibold tracking-wider text-energy uppercase">
                      {t('stats.shieldGate')}
                    </span>
                    {warframeStats.survivability.catalyzingShieldsActive && (
                      <span className="rounded border border-orokin/50 bg-orokin/20 px-1 py-0.2 text-[9px] font-bold text-orokin-light uppercase">
                        1.33s
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-energy-bright">
                    {warframeStats.survivability.shieldGateDurationSeconds.toFixed(2)}s
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                    {t('stats.armorDr')}: {warframeStats.survivability.armorDrPercent.toFixed(1)}%
                  </div>
                </div>
              </div>

              {warframeStats.survivability.catalyzingShieldsActive && (
                <div className="flex items-center justify-between rounded-md border border-orokin/40 bg-orokin/10 px-2 py-1 text-[10px] font-semibold text-orokin-light">
                  <span>{t('stats.catalyzingShields')}</span>
                  <span className="font-mono">1.33s</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <MetricRow
                  label={t('stats.healthEhp')}
                  value={formatNumber(warframeStats.survivability.healthEhp)}
                  accent="text-accent-rose"
                />
                <MetricRow
                  label={t('stats.shieldEhp')}
                  value={formatNumber(warframeStats.survivability.shieldEhp)}
                  accent="text-energy-bright"
                />
                <MetricRow
                  label={t('stats.shieldInnateDr')}
                  value={`${(warframeStats.survivability.shieldInnateDrPercent ?? (warframeStats.shield > 0 ? 50 : 0)).toFixed(0)}%`}
                  accent="text-accent-sky"
                />
                <MetricRow
                  label={t('stats.adaptationDr')}
                  value={`${warframeStats.survivability.adaptationAverageDrPercent.toFixed(1)}%`}
                  accent="text-accent-amber"
                />
                {warframeStats.survivability.shieldRechargePerSec !== undefined && (
                  <MetricRow
                    label={t('stats.shieldRecharge')}
                    value={`${warframeStats.survivability.shieldRechargePerSec.toFixed(1)}/s`}
                  />
                )}
                {warframeStats.survivability.shieldRechargeDelaySec !== undefined && (
                  <MetricRow
                    label={t('stats.shieldDelay')}
                    value={`${warframeStats.survivability.shieldRechargeDelaySec.toFixed(2)}s`}
                  />
                )}
              </div>

              {warframeStats.survivability.drBreakdown &&
                warframeStats.survivability.drBreakdown.length > 0 && (
                  <div className="rounded-lg border border-border-subtle bg-void/60 p-2">
                    <div className="mb-1 text-[9px] font-semibold tracking-wider text-ink-subtle uppercase">
                      {t('stats.drBreakdown')}
                    </div>
                    <div className="space-y-1">
                      {warframeStats.survivability.drBreakdown.map((entry, idx) => (
                        <div
                          key={`${entry.name}-${idx}`}
                          className="flex items-center justify-between gap-2 text-[10px]"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`shrink-0 rounded px-1 py-0.2 text-[8px] font-bold uppercase ${
                                entry.appliesTo === 'health'
                                  ? 'bg-accent-rose-strong/20 text-accent-rose'
                                  : entry.appliesTo === 'shield'
                                    ? 'bg-accent-sky-strong/20 text-accent-sky'
                                    : 'bg-orokin/20 text-orokin-light'
                              }`}
                            >
                              {getLocalizedDrScope(entry.appliesTo)}
                            </span>
                            <span className="truncate text-ink-secondary">{getLocalizedDrName(entry.name)}</span>
                          </div>
                          <span className="shrink-0 font-mono font-semibold tabular-nums text-ink">
                            {entry.drPercent.toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <MetricRow label={t('stats.health')} value={formatNumber(warframeStats.health)} accent="text-accent-rose" />
            <MetricRow label={t('stats.shield')} value={formatNumber(warframeStats.shield)} accent="text-energy-bright" />
            <MetricRow label={t('stats.armor')} value={formatNumber(warframeStats.armor)} accent="text-orokin-light" />
            <MetricRow label={t('stats.energy')} value={formatNumber(warframeStats.energy)} accent="text-accent-sky" />
            <MetricRow label={t('stats.sprint')} value={warframeStats.sprintSpeed.toFixed(2)} />
          </div>

          {/* Ability Modifiers */}
          <div className="border-t border-border-subtle pt-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
              <Zap className="h-3 w-3 text-energy" />
              <span>{t('stats.abilities')}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <MetricRow
                label={t('stats.strength')}
                value={`${Math.round(warframeStats.abilityStats.strength * 100)}%`}
                accent="text-orokin-light"
              />
              <MetricRow
                label={t('stats.duration')}
                value={`${Math.round(warframeStats.abilityStats.duration * 100)}%`}
              />
              <MetricRow
                label={t('stats.efficiency')}
                value={`${Math.round(warframeStats.abilityStats.efficiency * 100)}%`}
              />
              <MetricRow
                label={t('stats.range')}
                value={`${Math.round(warframeStats.abilityStats.range * 100)}%`}
              />
            </div>
          </div>

          {warframeStats.abilities.length > 0 && (
            <div className="space-y-1.5 border-t border-border-subtle pt-2.5">
              {warframeStats.abilities.map((ab) => (
                <div
                  key={ab.id}
                  className="rounded-lg border border-border-subtle bg-void/60 px-2.5 py-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink-secondary">
                      {getLocalizedAbilityName(ab, localeStrings)}
                    </span>
                    <span className="font-mono text-[10px] text-energy-bright">
                      {ab.energyCost.toFixed(1)}E
                    </span>
                  </div>
                  {Object.keys(ab.scaledValues).length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-ink-muted">
                      {Object.entries(ab.scaledValues).map(([k, v]) => (
                        <span key={k}>
                          {k}: <strong className="text-ink-secondary">{formatNumber(v)}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Shard & Utility Bonuses Card (only shown when non-zero) */}
      {warframeStats && <ShardUtilityBonusesCard warframeStats={warframeStats} />}

      {/* Warframe Energy Economy Card */}
      {warframeStats && warframeStats.energyEconomy && (
        <section id="stat-sec-energy" className="scroll-mt-[68px] rounded-xl border border-border-subtle bg-surface p-3 space-y-2.5">
          <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] text-accent-sky uppercase">
            <BatteryCharging className="h-3.5 w-3.5" />
            <span>{t('stats.energyEconomy')}</span>
          </h2>

          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <MetricRow
              label={t('stats.maxEnergy')}
              value={formatNumber(warframeStats.energyEconomy.maxEnergy)}
              accent="text-accent-sky"
            />
            <MetricRow
              label={t('stats.passiveRegen')}
              value={`${warframeStats.energyEconomy.passiveRegenPerSec.toFixed(2)}/s`}
              accent="text-energy-bright"
            />
            <MetricRow
              label={t('stats.orbGain')}
              value={warframeStats.energyEconomy.effectiveOrbGain.toFixed(0)}
              accent="text-orokin-light"
            />
            <MetricRow
              label={t('stats.equilibrium')}
              value={`${Math.round(warframeStats.energyEconomy.equilibriumConversion * 100)}%`}
            />
            <MetricRow
              label={t('stats.avgAbilityCost')}
              value={`${warframeStats.energyEconomy.averageAbilityCost.toFixed(1)}E`}
            />
            <MetricRow
              label={t('stats.channeledDrain')}
              value={`${warframeStats.energyEconomy.sustainableDrainPerSec.toFixed(2)}/s`}
            />
            <MetricRow
              label={t('stats.castsFromFull')}
              value={String(warframeStats.energyEconomy.castsFromFullEnergy)}
              accent="text-accent-sky"
            />
          </div>

          {warframeStats.energyEconomy.notes.length > 0 && (
            <ul className="space-y-1 rounded-lg border border-border-subtle bg-void/60 p-2 text-[10px] text-ink-muted">
              {warframeStats.energyEconomy.notes.map((note, idx) => (
                <li key={idx} className="leading-snug">
                  • {getLocalizedEnergyNote(note)}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Build Price (Warframe.Market) Card */}
      <BuildPriceSection />

      {/* Interactive Enemy Target Panel */}
      <section id="stat-sec-enemy" className="scroll-mt-[68px] rounded-xl border border-border-subtle bg-surface p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] text-accent-rose uppercase">
            <Skull className="h-3.5 w-3.5" />
            <span>{t('enemy.title')}</span>
          </h2>

          <label className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary">
            <Switch.Root
              checked={enemyTarget.isSteelPath}
              onCheckedChange={(checked) => updateEnemyTarget({ isSteelPath: checked })}
              className="relative h-4 w-7 rounded-full border border-border-bright bg-void transition data-[state=checked]:border-accent-rose-strong data-[state=checked]:bg-accent-rose-strong/30"
            >
              <Switch.Thumb className="block h-3 w-3 translate-x-0.5 rounded-full bg-ink-subtle transition data-[state=checked]:translate-x-3.5 data-[state=checked]:bg-accent-rose-strong" />
            </Switch.Root>
            <span>{t('enemy.steelPath')}</span>
          </label>
        </div>

        {/* Preset Selector */}
        <select
          value={enemyTarget.id ?? ''}
          onChange={(e) => {
            const preset = ENEMY_PRESETS.find((p) => p.id === e.target.value);
            if (!preset) return;
            setEnemyTarget({
              ...enemyTarget,
              id: preset.id,
              name: preset.name,
              faction: preset.faction,
              baseHealth: preset.baseHealth,
              baseShield: preset.baseShield,
              baseArmor: preset.baseArmor,
            });
          }}
          aria-label={t('enemy.title')}
          className="h-8 w-full rounded-lg border border-border-subtle bg-void px-2 text-xs text-ink focus:border-energy focus:outline-none"
        >
          {ENEMY_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {getLocalizedEnemyName(preset)} ({t(`faction.${preset.faction}`)})
            </option>
          ))}
        </select>

        {/* Faction + Level */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="space-y-1">
            <span className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
              {t('enemy.faction')}
            </span>
            <select
              value={enemyTarget.faction}
              onChange={(e) => updateEnemyTarget({ faction: e.target.value as Faction })}
              className="h-8 w-full rounded-md border border-border-subtle bg-void px-2 text-xs text-ink focus:border-energy focus:outline-none"
            >
              {ALL_FACTIONS.map((f) => (
                <option key={f} value={f}>
                  {t(`faction.${f}`)}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
              {t('enemy.level')}
            </span>
            <input
              type="number"
              min={1}
              max={9999}
              value={enemyTarget.level}
              onChange={(e) =>
                updateEnemyTarget({
                  level: Math.max(1, Math.min(9999, Number(e.target.value) || 1)),
                })
              }
              className="h-8 w-full rounded-md border border-border-subtle bg-void px-2 font-mono tabular-nums text-ink focus:border-energy focus:outline-none"
            />
          </label>
        </div>

        {/* Enemy Armor / DR Readout */}
        {weaponStats && (
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border-subtle bg-void/60 p-2 font-mono text-[11px] tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">{t('enemy.effectiveArmor')}</span>
              <span className="font-semibold text-accent-amber">
                {Math.round(weaponStats.enemySummary.effectiveArmor)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">{t('stats.armorDr')}</span>
              <span className="font-semibold text-accent-rose">
                {weaponStats.enemySummary.armorDrPercent.toFixed(1)}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">{t('enemy.factionMult')}</span>
              <span className="font-semibold text-ink-secondary">
                {weaponStats.enemySummary.factionDamageMultiplier.toFixed(2)}x
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">{t('enemy.viralMult')}</span>
              <span className="font-semibold text-dmg-viral">
                {weaponStats.enemySummary.viralMultiplier.toFixed(2)}x
              </span>
            </div>
          </div>
        )}

        {/* Status Debuffs / Armor Strip */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="space-y-1">
            <span className="text-[10px] text-dmg-viral">{t('enemy.viral')} (0–10)</span>
            <input
              type="number"
              min={0}
              max={10}
              value={enemyTarget.debuffs.viralStacks}
              onChange={(e) =>
                updateEnemyDebuffs({
                  viralStacks: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                })
              }
              className="h-7 w-full rounded-md border border-border-subtle bg-void px-2 font-mono tabular-nums text-ink focus:border-dmg-viral focus:outline-none"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] text-dmg-corrosive">{t('enemy.corrosive')} (0–14)</span>
            <input
              type="number"
              min={0}
              max={14}
              value={enemyTarget.debuffs.corrosiveStacks}
              onChange={(e) =>
                updateEnemyDebuffs({
                  corrosiveStacks: Math.max(0, Math.min(14, Number(e.target.value) || 0)),
                })
              }
              className="h-7 w-full rounded-md border border-border-subtle bg-void px-2 font-mono tabular-nums text-ink focus:border-dmg-corrosive focus:outline-none"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
          <label className="flex items-center gap-1.5 text-dmg-heat">
            <Switch.Root
              checked={enemyTarget.debuffs.heatProcActive}
              onCheckedChange={(checked) => updateEnemyDebuffs({ heatProcActive: checked })}
              className="relative h-4 w-7 rounded-full border border-border-bright bg-void transition data-[state=checked]:border-dmg-heat data-[state=checked]:bg-dmg-heat/25"
            >
              <Switch.Thumb className="block h-3 w-3 translate-x-0.5 rounded-full bg-ink-subtle transition data-[state=checked]:translate-x-3.5 data-[state=checked]:bg-dmg-heat" />
            </Switch.Root>
            <span>{t('enemy.heat')}</span>
          </label>

          <div className="flex flex-1 items-center gap-2">
            <span className="shrink-0 text-[10px] text-ink-muted">{t('enemy.armorStrip')}</span>
            <Slider.Root
              className="relative flex h-4 flex-1 touch-none items-center select-none"
              value={[enemyTarget.debuffs.armorStripPercent]}
              min={0}
              max={100}
              step={5}
              onValueChange={(vals) => {
                const v = vals[0];
                if (v !== undefined) updateEnemyDebuffs({ armorStripPercent: v });
              }}
            >
              <Slider.Track className="relative h-1.5 grow rounded-full bg-surface-hover">
                <Slider.Range className="absolute h-full rounded-full bg-amber-400" />
              </Slider.Track>
              <Slider.Thumb className="block h-3 w-3 rounded-full border border-amber-200 bg-void" />
            </Slider.Root>
            <span className="w-8 text-right font-mono text-[10px] tabular-nums text-accent-amber">
              {enemyTarget.debuffs.armorStripPercent}%
            </span>
          </div>
        </div>
      </section>
    </aside>
  );
}

function MetricRow({
  label,
  value,
  accent = 'text-ink',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-void/60 px-2 py-1.5">
      <span className="min-w-0 truncate text-[11px] text-ink-muted">{label}</span>
      <span className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${accent}`}>
        {value}
      </span>
    </div>
  );
}

function ShardUtilityBonusesCard({
  warframeStats,
}: {
  warframeStats: NonNullable<NonNullable<ReturnType<typeof useBuilderStore.getState>['calculation']>['warframeStats']>;
}) {
  const rows: Array<{ label: string; value: string; accent: string }> = [];

  const fmtPct = (v: number) => `+${Number((v * 100).toFixed(1))}%`;
  const fmtFlat = (v: number, suffix = '') => `+${Number(v.toFixed(1))}${suffix}`;

  if ((warframeStats.castingSpeed ?? 0) > 0) {
    rows.push({ label: t('wf.castingSpeed'), value: fmtPct(warframeStats.castingSpeed!), accent: 'text-accent-amber' });
  }
  if ((warframeStats.parkourVelocity ?? 0) > 0) {
    rows.push({ label: t('wf.parkourVelocity'), value: fmtPct(warframeStats.parkourVelocity!), accent: 'text-accent-amber' });
  }
  if ((warframeStats.healthRegenPerSec ?? 0) > 0) {
    rows.push({ label: t('wf.healthRegen'), value: fmtFlat(warframeStats.healthRegenPerSec!, '/s'), accent: 'text-accent-sky' });
  }
  if ((warframeStats.startingEnergyPercent ?? 0) > 0) {
    rows.push({ label: t('wf.startingEnergy'), value: fmtPct(warframeStats.startingEnergyPercent!), accent: 'text-accent-amber' });
  }
  if ((warframeStats.healthOrbEffectiveness ?? 0) > 0) {
    rows.push({ label: t('wf.healthOrbEff'), value: fmtPct(warframeStats.healthOrbEffectiveness!), accent: 'text-accent-rose' });
  }
  if ((warframeStats.energyOrbEffectiveness ?? 0) > 0) {
    rows.push({ label: t('wf.energyOrbEff'), value: fmtPct(warframeStats.energyOrbEffectiveness!), accent: 'text-accent-sky' });
  }
  if ((warframeStats.blastShieldRegen ?? 0) > 0) {
    rows.push({ label: t('wf.blastShieldRegen'), value: fmtFlat(warframeStats.blastShieldRegen!, ` ${t('unit.shd')}`), accent: 'text-accent-orange' });
  }
  if ((warframeStats.toxinHealthRegen ?? 0) > 0) {
    rows.push({ label: t('wf.toxinHealthRegen'), value: fmtFlat(warframeStats.toxinHealthRegen!, ` ${t('unit.hp')}`), accent: 'text-accent-emerald' });
  }
  if ((warframeStats.corrosiveMaxStacksBonus ?? 0) > 0) {
    rows.push({ label: t('wf.corrosiveMaxBonus'), value: `+${Math.round(warframeStats.corrosiveMaxStacksBonus!)} ${t('unit.stacks')}`, accent: 'text-accent-emerald' });
  }
  if ((warframeStats.abilityDmgOnRadiation ?? 0) > 0) {
    rows.push({ label: t('wf.abilityDmgRad'), value: fmtPct(warframeStats.abilityDmgOnRadiation!), accent: 'text-accent-orange' });
  }
  if ((warframeStats.abilityDmgOnCorrosive ?? 0) > 0) {
    rows.push({ label: t('wf.abilityDmgCorr'), value: fmtPct(warframeStats.abilityDmgOnCorrosive!), accent: 'text-accent-emerald' });
  }
  if ((warframeStats.abilityDmgOnElectricity ?? 0) > 0) {
    rows.push({ label: t('wf.abilityDmgElec'), value: fmtPct(warframeStats.abilityDmgOnElectricity!), accent: 'text-accent-violet' });
  }

  if (rows.length === 0) return null;

  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-3 space-y-2">
      <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] text-orokin uppercase">
        <Gem className="h-3.5 w-3.5 text-energy" />
        <span>{t('wf.shardUtilityTitle')}</span>
      </h2>
      <div className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
        {rows.map((row) => (
          <MetricRow
            key={row.label}
            label={row.label}
            value={row.value}
            accent={row.accent}
          />
        ))}
      </div>
    </section>
  );
}

function BuildPriceSection() {
  const [expanded, setExpanded] = useState(true);
  const catalog = useBuilderStore((s) => s.catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const marketSlugMap = useBuilderStore((s) => s.marketSlugMap);
  const marketSnapshotGeneratedAt = useBuilderStore((s) => s.marketSnapshotGeneratedAt);
  const marketIsRefreshing = useBuilderStore((s) => s.marketIsRefreshing);
  const marketError = useBuilderStore((s) => s.marketError);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const toggleMarketOwned = useBuilderStore((s) => s.toggleMarketOwned);
  const refreshMarketPrices = useBuilderStore((s) => s.refreshMarketPrices);

  const activeItem = useMemo(
    () => resolveItemForBuild(catalog, modularCatalog, activeBuild),
    [catalog, modularCatalog, activeBuild],
  );

  const summary = useBuildPriceSummary(activeBuild, activeItem);

  if (!activeBuild) return null;

  const desktopRuntime = isTauriRuntime();
  const parsedSnapshotAt = marketSnapshotGeneratedAt ? Date.parse(marketSnapshotGeneratedAt) : null;
  const effectiveTimestamp =
    summary.oldestFetchedAt ??
    (parsedSnapshotAt !== null && Number.isFinite(parsedSnapshotAt) ? parsedSnapshotAt : null);
  const ageLabel = formatRelativeAge(effectiveTimestamp);

  const handleRefresh = () => {
    if (!catalog || !marketSlugMap) return;
    const modsById: Record<string, Mod> = {};
    for (const mod of catalog.mods) modsById[mod.id] = mod;
    const arcanesById: Record<string, Arcane> = {};
    for (const arcane of catalog.arcanes) arcanesById[arcane.id] = arcane;
    const requests = collectBuildMarketRequests(
      activeBuild,
      activeItem,
      modsById,
      arcanesById,
      marketSlugMap,
    );
    void refreshMarketPrices(requests, { force: true });
  };

  return (
    <section id="stat-sec-price" className="scroll-mt-[68px] rounded-xl border border-border-subtle bg-surface p-3 space-y-2.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] text-orokin uppercase">
          <Coins className="h-3.5 w-3.5 shrink-0" />
          <span>{t('price.title')}</span>
        </h2>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="rounded border border-orokin/40 bg-orokin/10 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-orokin-light">
            {t('price.platSuffix', { price: summary.fullValue.toLocaleString() })}
          </span>
          {summary.unpricedCount > 0 && (
            <span className="rounded border border-border-subtle bg-void px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
              {t('price.unpricedCount', { count: summary.unpricedCount })}
            </span>
          )}
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-ink-muted" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="space-y-2.5 pt-0.5">
          {/* Summary totals */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-orokin/35 bg-gradient-to-br from-orokin/15 to-surface-elevated p-2">
              <div className="text-[10px] font-semibold tracking-wider text-orokin uppercase">
                {t('price.fullValue')}
              </div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-orokin-light">
                {t('price.platSuffix', { price: summary.fullValue.toLocaleString() })}
              </div>
            </div>

            <div className="rounded-lg border border-border-subtle bg-surface-elevated p-2">
              <div className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                {t('price.remainingCost')}
              </div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-energy-bright">
                {t('price.platSuffix', { price: summary.remainingCost.toLocaleString() })}
              </div>
            </div>
          </div>

          {/* Timestamp + source hint + Desktop live Refresh button */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-ink-muted">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="font-mono">{t('price.asOf', { age: ageLabel })}</span>
              {summary.unpricedCount > 0 && (
                <span className="rounded border border-border-subtle bg-void px-1.5 py-0.5 font-mono text-[9px] text-ink-muted">
                  {t('price.unpricedCount', { count: summary.unpricedCount })}
                </span>
              )}
              <span className="hidden text-ink-subtle xl:inline">
                {desktopRuntime ? t('price.desktopLiveHint') : t('price.snapshotHint')}
              </span>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={marketIsRefreshing}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-energy/45 bg-energy/15 px-2 text-[10px] font-semibold text-energy-bright transition hover:bg-energy/25 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${marketIsRefreshing ? 'animate-spin' : ''}`}
              />
              <span>
                {marketIsRefreshing
                  ? t('price.refreshing')
                  : effectiveTimestamp === null
                    ? t('price.fetch')
                    : t('price.refresh')}
              </span>
            </button>
          </div>

          {marketError && (
            <div className="rounded-md border border-mismatch/40 bg-mismatch/10 px-2 py-1 text-[10px] text-mismatch">
              {t('price.error', { message: marketError })}
            </div>
          )}

          {/* Itemized list */}
          {summary.items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border-subtle bg-void/40 px-2.5 py-3 text-center text-[11px] text-ink-subtle">
              {t('price.emptyBuild')}
            </p>
          ) : (
            <ul className="max-h-72 space-y-1 overflow-y-auto pr-0.5">
              {summary.items.map((line) => {
                const displayName = (() => {
                  if (line.role === 'riven') return t('riven.badge');
                  if (catalog) {
                    if (line.role === 'arcane') {
                      const arc = catalog.arcanes.find((a) => a.id === line.itemId);
                      if (arc) return getLocalizedName(arc, localeStrings);
                    } else if (line.role === 'frame') {
                      const wf = catalog.warframes.find((w) => w.id === line.itemId);
                      if (wf) return getLocalizedName(wf, localeStrings);
                    } else if (line.role === 'weapon') {
                      const wep = catalog.weapons.find((w) => w.id === line.itemId);
                      if (wep) return getLocalizedName(wep, localeStrings);
                    } else {
                      const mod = catalog.mods.find((m) => m.id === line.itemId);
                      if (mod) return getLocalizedName(mod, localeStrings);
                    }
                  }
                  return line.name;
                })();
                return (
                <li
                  key={line.key}
                  className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-void/60 px-2 py-1.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {line.status === 'untradeable' ? (
                      <span className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <input
                        type="checkbox"
                        checked={line.owned}
                        onChange={() => void toggleMarketOwned(line.key)}
                        aria-label={t('price.ownedLabel', { name: displayName })}
                        className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-border-bright bg-void accent-orokin"
                      />
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span
                          className={`truncate text-[11px] font-medium ${
                            line.owned && line.status === 'priced'
                              ? 'text-ink-subtle line-through'
                              : 'text-ink-secondary'
                          }`}
                        >
                          {displayName}
                        </span>
                        {line.wfmUrl && (
                          <a
                            href={line.wfmUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t('price.viewOnWfm', { name: displayName })}
                            className="shrink-0 text-ink-subtle transition hover:text-energy-bright"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-[9px] text-ink-subtle uppercase">
                        <span>{t(`price.role.${line.role}`)}</span>
                        {line.targetRank !== undefined && (
                          <span className="font-mono text-ink-muted">
                            {t('grid.rankShort', { rank: line.targetRank })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {line.status === 'priced' && line.price !== null ? (
                      <>
                        {line.isFallbackRank && line.usedRank !== undefined && (
                          <Tooltip.Root>
                            <Tooltip.Trigger asChild>
                              <span className="rounded border border-accent-amber-strong/35 bg-accent-amber-strong/10 px-1 py-0.5 font-mono text-[9px] font-semibold text-accent-amber">
                                {t('price.fallbackShort', { rank: line.usedRank })}
                              </span>
                            </Tooltip.Trigger>
                            <Tooltip.Portal>
                              <Tooltip.Content
                                side="top"
                                sideOffset={4}
                                className="z-50 max-w-[200px] rounded border border-border-bright bg-surface-elevated px-2 py-1 text-[10px] text-ink-secondary shadow-xl"
                              >
                                {t('price.fallbackRankTooltip', { rank: line.usedRank })}
                                <Tooltip.Arrow className="fill-border-bright" />
                              </Tooltip.Content>
                            </Tooltip.Portal>
                          </Tooltip.Root>
                        )}
                        <span
                          className={`font-mono text-[11px] font-semibold tabular-nums ${
                            line.owned
                              ? 'text-ink-subtle line-through'
                              : 'text-orokin-light'
                          }`}
                        >
                          {t('price.platSuffix', { price: line.price.toLocaleString() })}
                        </span>
                      </>
                    ) : line.status === 'untradeable' ? (
                      <span className="inline-flex items-center gap-1 rounded border border-border-subtle bg-surface-elevated px-1.5 py-0.5 text-[9px] font-medium text-ink-subtle">
                        <span>{t('price.untradeable')}</span>
                        <span className="font-mono">{t('price.platSuffix', { price: 0 })}</span>
                      </span>
                    ) : (
                      <span className="rounded border border-border-subtle bg-surface-elevated px-1.5 py-0.5 text-[9px] font-medium text-ink-muted">
                        {t('price.noData')}
                      </span>
                    )}
                  </div>
                </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
