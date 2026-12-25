import { Activity, Crosshair, Shield, Skull } from 'lucide-react';
import { useBuilderStore } from '../../store/useBuilderStore';
import { getLocalizedEnemyName, t } from '../../i18n';

function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  if (n >= 100) return Math.round(n).toLocaleString();
  return n.toFixed(1);
}

export function BuilderTelemetryStrip() {
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const calculation = useBuilderStore((s) => s.calculation);
  const enemyTarget = useBuilderStore((s) => s.enemyTarget);

  if (!activeBuild || !calculation) return null;

  const weaponStats = calculation.weaponStats;
  const warframeStats = calculation.warframeStats;
  const cap = calculation.capacity;

  const gunCoLabel = weaponStats
    ? weaponStats.gunCoApplied.mode === 'multiplicative'
      ? t('hud.gunCoMult')
      : weaponStats.gunCoApplied.mode === 'additive'
        ? t('hud.gunCoAdd')
        : t('hud.gunCoNone')
    : '';

  return (
    <section
      data-tour="telemetry-strip"
      aria-label={t('hud.liveTelemetry')}
      className="flex min-h-[40px] w-full items-center justify-between gap-1.5 overflow-x-auto rounded-lg border border-border-subtle bg-surface px-2 py-1.5 shadow-xs xl:gap-2 xl:px-2.5"
    >
      {/* Left KPI cells */}
      <div className="flex shrink-0 items-center gap-1 xl:gap-2">
        <div
          title={t('hud.liveTelemetry')}
          className="flex items-center gap-1.5 pr-0.5 text-[10px] font-bold tracking-[0.14em] text-energy uppercase xl:pr-1"
        >
          <Activity className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden xl:inline">{t('hud.liveTelemetry')}</span>
        </div>

        <div className="h-5 w-px bg-border-subtle" />

        {weaponStats && (
          <>
            <KpiChip
              label={t('hud.effDps')}
              value={fmtCompact(weaponStats.dps.totalEffectiveDps)}
              tone="orokin"
            />
            <KpiChip
              label={t('hud.burstDps')}
              value={fmtCompact(weaponStats.dps.rawBurstDps)}
              tone="energy"
            />
            <KpiChip
              label={t('hud.crit')}
              value={`${(weaponStats.critChance * 100).toFixed(0)}% · ${weaponStats.critMultiplier.toFixed(1)}x`}
            />
            <KpiChip
              label={t('hud.statusSec')}
              value={weaponStats.statusProcsPerSecond.toFixed(1)}
              tone="energy"
            />
            <div className="hidden h-5 w-px bg-border-subtle lg:block" />
            <div className="hidden items-center gap-1 rounded-md border border-border-subtle bg-void px-1.5 py-0.5 font-mono text-[9.5px] text-ink-secondary lg:flex xl:gap-1.5 xl:px-2 xl:text-[10px]">
              <Skull className="h-3 w-3 shrink-0 text-mismatch" />
              <span className="max-w-[82px] truncate font-semibold text-ink xl:max-w-[164px]">
                {getLocalizedEnemyName(enemyTarget)}
              </span>
              <span className="shrink-0 text-ink-muted">
                {t('enemy.levelShort', { level: enemyTarget.level })}
                {enemyTarget.isSteelPath ? ` ${t('enemy.steelPathShort')}` : ''}
              </span>
            </div>
          </>
        )}

        {warframeStats && (
          <>
            <KpiChip
              label={t('hud.totalEhp')}
              value={fmtCompact(warframeStats.survivability?.totalEhp ?? 0)}
              tone="orokin"
            />
            <KpiChip
              label={t('hud.shieldGate')}
              value={`${(warframeStats.survivability?.shieldGateDurationSeconds ?? 0).toFixed(2)}s`}
              tone="energy"
            />
            <KpiChip
              label={t('hud.armorDr')}
              value={`${(warframeStats.survivability?.armorDrPercent ?? 0).toFixed(1)}%`}
            />
            <div className="hidden h-5 w-px bg-border-subtle sm:block" />
            <KpiChip
              label={t('hud.strength')}
              value={`${Math.round(warframeStats.abilityStats.strength * 100)}%`}
              tone="orokin"
            />
            <KpiChip
              label={t('hud.duration')}
              value={`${Math.round(warframeStats.abilityStats.duration * 100)}%`}
            />
            <KpiChip
              label={t('hud.efficiency')}
              value={`${Math.round(warframeStats.abilityStats.efficiency * 100)}%`}
            />
            <KpiChip
              label={t('hud.range')}
              value={`${Math.round(warframeStats.abilityStats.range * 100)}%`}
            />
          </>
        )}
      </div>

      {/* Right Mode + Capacity Badges */}
      <div className="flex shrink-0 items-center gap-1 xl:gap-1.5">
        {weaponStats && (
          <span className="hidden items-center gap-1 rounded-md border border-border-subtle bg-void px-1.5 py-1 font-mono text-[9.5px] font-semibold whitespace-nowrap text-ink-secondary uppercase lg:inline-flex xl:px-2 xl:text-[10px]">
            <Crosshair className="h-3 w-3 shrink-0 text-energy" />
            <span>
              <span className="hidden xl:inline">{t('hud.gunCo')}: </span>
              <span
                className={
                  weaponStats.gunCoApplied.mode === 'multiplicative'
                    ? 'text-orokin-light'
                    : weaponStats.gunCoApplied.mode === 'additive'
                      ? 'text-energy-bright'
                      : 'text-ink-muted'
                }
              >
                {gunCoLabel}
              </span>
            </span>
          </span>
        )}
        {warframeStats && (
          <span className="hidden items-center gap-1 rounded-md border border-border-subtle bg-void px-1.5 py-1 font-mono text-[9.5px] font-semibold whitespace-nowrap text-ink-secondary uppercase lg:inline-flex xl:px-2 xl:text-[10px]">
            <Shield className="h-3 w-3 shrink-0 text-orokin" />
            <span>
              {t('hud.dr')}:{' '}
              <span className="text-orokin-light">
                {(warframeStats.survivability?.totalDrPercent ?? 0).toFixed(0)}%
              </span>
            </span>
          </span>
        )}
        <div
          className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-1 font-mono text-[10px] font-bold whitespace-nowrap tabular-nums xl:px-2 xl:text-[10.5px] ${
            cap.isOverCapacity
              ? 'border-mismatch/50 bg-mismatch/12 text-mismatch'
              : cap.remaining <= 4
                ? 'border-warn/50 bg-warn/12 text-warn'
                : 'border-match/45 bg-match/10 text-match'
          }`}
        >
          <span className="text-[9px] font-semibold uppercase opacity-80 xl:text-[9.5px]">
            {t('hud.capacity')}
          </span>
          <span>
            {cap.used}/{cap.max}
          </span>
        </div>
      </div>
    </section>
  );
}

function KpiChip({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  tone?: 'neutral' | 'orokin' | 'energy';
}) {
  const valClass =
    tone === 'orokin'
      ? 'text-orokin-light'
      : tone === 'energy'
        ? 'text-energy-bright'
        : 'text-ink';

  return (
    <div className="inline-flex shrink-0 items-baseline gap-1 rounded-md border border-border-subtle bg-void px-1.5 py-0.5 leading-none xl:gap-1.5 xl:px-2">
      <span className="text-[8.5px] font-semibold tracking-wider text-ink-muted uppercase xl:text-[9px]">
        {label}
      </span>
      <span className={`font-mono text-[10.5px] font-bold whitespace-nowrap tabular-nums xl:text-[11px] ${valClass}`}>
        {value}
      </span>
    </div>
  );
}
