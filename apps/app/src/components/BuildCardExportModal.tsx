import { useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toBlob, toPng } from 'html-to-image';
import { Check, Download, Image as ImageIcon, Loader2, X } from 'lucide-react';
import type { DamageMap, DamageType, Mod } from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../store/useBuilderStore';
import { getLocalizedName, t } from '../i18n';
import { getPlatformAdapter } from '../platform/adapter';
import { ElementChip } from './ElementChip';
import { PolarityIcon, getPolarityColorClass } from './PolarityIcon';

interface BuildCardExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  if (n >= 100) return Math.round(n).toLocaleString();
  return n.toFixed(1);
}

function sortedElements(map: DamageMap | undefined): [DamageType, number][] {
  if (!map) return [];
  return (Object.entries(map) as [DamageType, number | undefined][])
    .filter((entry): entry is [DamageType, number] => (entry[1] ?? 0) > 0.001)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function BuildCardExportModal({ open, onOpenChange }: BuildCardExportModalProps) {
  const catalog = useBuilderStore((s) => s.catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const calculation = useBuilderStore((s) => s.calculation);
  const enemyTarget = useBuilderStore((s) => s.enemyTarget);
  const rivens = useBuilderStore((s) => s.rivens);

  const cardRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const item = useMemo(
    () => resolveItemForBuild(catalog, modularCatalog, activeBuild),
    [catalog, modularCatalog, activeBuild],
  );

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

  const handleExportPng = async () => {
    if (!cardRef.current || !activeBuild) return;
    setExporting(true);
    setExported(false);
    setErrorMsg(null);

    const slug =
      activeBuild.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'warframe-build';
    const filename = `${slug}-card.png`;

    try {
      const options = {
        pixelRatio: 2,
        cacheBust: true,
        skipFonts: true,
        backgroundColor: '#090b10',
      };

      let bytes: Uint8Array | null = null;
      try {
        const blob = await toBlob(cardRef.current, options);
        if (blob) {
          bytes = new Uint8Array(await blob.arrayBuffer());
        }
      } catch {
        // Fallback to toPng (e.g. environments where toBlob fails)
        const dataUrl = await toPng(cardRef.current, options);
        bytes = dataUrlToBytes(dataUrl);
      }

      if (!bytes || bytes.byteLength === 0) {
        throw new Error('Failed to render PNG image buffer.');
      }

      await getPlatformAdapter().exportBinaryFile(
        filename,
        bytes,
        'image/png',
        'PNG Image',
        ['png'],
      );
      setExported(true);
      setTimeout(() => setExported(false), 2500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('exportCard.error'),
      );
    } finally {
      setExporting(false);
    }
  };

  if (!activeBuild || !item) return null;

  const auraSlot = activeBuild.slots.find((s) => s.slotIndex === 9);
  const exilusSlot = activeBuild.slots.find((s) => s.slotIndex === 8);
  const mainSlots = activeBuild.slots
    .filter((s) => s.kind === 'main')
    .sort((a, b) => a.slotIndex - b.slotIndex);

  const renderSlotChip = (slotIndex: number, fallbackLabel: string) => {
    const slot = activeBuild.slots.find((s) => s.slotIndex === slotIndex);
    const mod = slot?.modId ? modsById.get(slot.modId) : undefined;
    const riven = slot?.rivenId ? rivensById.get(slot.rivenId) : undefined;
    const drain = calculation?.capacity.slotDrains.find((d) => d.slotIndex === slotIndex);
    const polarity = slot?.polarityOverride ?? mod?.polarity ?? riven?.polarity ?? 'none';

    return (
      <div
        key={slotIndex}
        className={`flex min-h-[54px] flex-col justify-between rounded-lg border px-2 py-1.5 ${
          riven
            ? 'border-purple-400/50 bg-purple-950/35'
            : mod
              ? 'border-orokin/35 bg-[#121620]'
              : 'border-dashed border-slate-700/80 bg-[#0c0f16]'
        }`}
      >
        <div className="flex items-start justify-between gap-1">
          <span
            className={`line-clamp-2 text-[10px] leading-tight font-semibold ${
              riven ? 'text-purple-200' : mod ? 'text-slate-100' : 'text-slate-600'
            }`}
          >
            {riven
              ? riven.name
              : mod
                ? getLocalizedName(mod, localeStrings)
                : fallbackLabel}
          </span>
          {(mod || riven) && (
            <div className="flex shrink-0 items-center gap-0.5">
              <PolarityIcon
                polarity={polarity}
                className={`h-2.5 w-2.5 ${getPolarityColorClass(polarity)}`}
              />
              {drain && (
                <span className="font-mono text-[9px] font-bold tabular-nums text-orokin-light">
                  {drain.effectiveDrain}
                </span>
              )}
            </div>
          )}
        </div>
        {(mod || riven) && (
          <div className="mt-1 flex items-center justify-between text-[9px] font-mono text-slate-400">
            <span>{riven ? 'RIVEN' : mod?.rarity.toUpperCase()}</span>
            <span>R{slot?.modRank ?? (riven ? riven.rank : mod?.maxRank ?? 0)}</span>
          </div>
        )}
      </div>
    );
  };

  const weaponStats = calculation?.weaponStats;
  const warframeStats = calculation?.warframeStats;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[95vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-orokin/40 bg-surface p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-base font-semibold text-orokin">
                <ImageIcon className="h-4 w-4" />
                <span>{t('exportCard.title')}</span>
              </Dialog.Title>
              <Dialog.Description className="text-xs text-slate-400">
                {t('exportCard.subtitle')}
              </Dialog.Description>
            </div>
            <Dialog.Close className="rounded-md p-1 text-slate-400 hover:bg-surface-hover hover:text-slate-100">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border-subtle bg-void/70 p-3">
            {/* Renderable Orokin Summary Card */}
            <div
              ref={cardRef}
              className="mx-auto w-full min-w-[600px] max-w-[720px] rounded-xl border border-orokin/60 bg-[#090b10] p-5 text-slate-100 shadow-xl"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-4 border-b border-orokin/25 pb-3.5">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold tracking-[0.22em] text-orokin uppercase">
                    {t('app.title')} • {t(`category.${item.category}`)}
                  </div>
                  <h3 className="mt-1 truncate text-xl font-bold tracking-tight text-slate-50">
                    {getLocalizedName(item, localeStrings)}
                  </h3>
                  <div className="mt-0.5 truncate text-sm font-medium text-orokin-light/90">
                    {activeBuild.name}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                  <div className="rounded-md border border-orokin/40 bg-orokin/10 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-orokin-light">
                    {calculation?.capacity.used ?? 0} / {calculation?.capacity.max ?? 0} CAP
                  </div>
                  <div className="font-mono text-[10px] text-slate-400">
                    {t('toolbar.formaEst', {
                      count: calculation?.capacity.formaRequiredEstimate ?? 0,
                    })}
                  </div>
                </div>
              </div>

              {/* Aura/Stance + Exilus */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                {auraSlot &&
                  renderSlotChip(
                    auraSlot.slotIndex,
                    auraSlot.kind === 'stance' ? t('grid.stance') : t('grid.aura'),
                  )}
                {exilusSlot && renderSlotChip(exilusSlot.slotIndex, t('grid.exilus'))}
              </div>

              {/* 2x4 Mod Grid */}
              <div className="mt-2 grid grid-cols-4 gap-2">
                {mainSlots.map((slot) =>
                  renderSlotChip(
                    slot.slotIndex,
                    t('grid.mainSlot', { index: slot.slotIndex + 1 }),
                  ),
                )}
              </div>

              {/* Arcanes */}
              {activeBuild.arcanes.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {activeBuild.arcanes.map((slot) => {
                    const arcane = slot.arcaneId ? arcanesById.get(slot.arcaneId) : undefined;
                    return (
                      <div
                        key={slot.slotIndex}
                        className="rounded-md border border-energy/35 bg-[#0e1420] px-2.5 py-1 text-[10px]"
                      >
                        <span className="font-semibold text-energy-bright">
                          {arcane ? getLocalizedName(arcane, localeStrings) : t('grid.emptyArcane')}
                        </span>
                        {arcane && (
                          <span className="ml-1.5 font-mono text-slate-400">R{slot.rank}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Key Stats Footer */}
              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-orokin/25 pt-3.5 sm:grid-cols-[1fr_auto]">
                {weaponStats ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-baseline gap-4">
                      <div>
                        <div className="text-[9px] font-semibold tracking-wider text-orokin uppercase">
                          {t('stats.totalEffective')}
                        </div>
                        <div className="font-mono text-lg font-bold tabular-nums text-slate-50">
                          {formatNumber(weaponStats.dps.totalEffectiveDps)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                          {t('stats.rawBurst')}
                        </div>
                        <div className="font-mono text-sm font-bold tabular-nums text-energy-bright">
                          {formatNumber(weaponStats.dps.rawBurstDps)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                          CC / CD
                        </div>
                        <div className="font-mono text-sm font-bold tabular-nums text-slate-200">
                          {(weaponStats.critChance * 100).toFixed(1)}% /{' '}
                          {weaponStats.critMultiplier.toFixed(2)}x
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                          SC
                        </div>
                        <div className="font-mono text-sm font-bold tabular-nums text-energy-bright">
                          {(weaponStats.statusChancePerProjectile * 100).toFixed(1)}%
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {sortedElements(weaponStats.damageBreakdown.direct).map(([dmg, val]) => (
                        <ElementChip key={dmg} damageType={dmg} value={val} compact />
                      ))}
                    </div>
                  </div>
                ) : warframeStats ? (
                  <div className="flex flex-wrap items-baseline gap-5">
                    {warframeStats.survivability && (
                      <>
                        <div>
                          <div className="text-[9px] font-semibold tracking-wider text-orokin uppercase">
                            {t('stats.totalEhp')}
                          </div>
                          <div className="font-mono text-lg font-bold tabular-nums text-slate-50">
                            {formatNumber(warframeStats.survivability.totalEhp)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] font-semibold tracking-wider text-energy uppercase">
                            {t('stats.shieldGate')}
                          </div>
                          <div className="font-mono text-sm font-bold tabular-nums text-energy-bright">
                            {warframeStats.survivability.shieldGateDurationSeconds.toFixed(2)}s
                            {warframeStats.survivability.catalyzingShieldsActive ? ' (CS)' : ''}
                          </div>
                        </div>
                      </>
                    )}
                    <div className="flex items-center gap-3 font-mono text-xs text-slate-300">
                      <span>STR {Math.round(warframeStats.abilityStats.strength * 100)}%</span>
                      <span>DUR {Math.round(warframeStats.abilityStats.duration * 100)}%</span>
                      <span>EFF {Math.round(warframeStats.abilityStats.efficiency * 100)}%</span>
                      <span>RNG {Math.round(warframeStats.abilityStats.range * 100)}%</span>
                    </div>
                  </div>
                ) : null}

                {/* Target */}
                <div className="flex flex-col justify-end text-right font-mono text-[10px] text-slate-400">
                  <span className="font-semibold text-rose-300">{enemyTarget.name}</span>
                  <span>
                    Lv.{enemyTarget.level} {enemyTarget.isSteelPath ? 'SP' : ''} •{' '}
                    {t(`faction.${enemyTarget.faction}`)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="mt-2 rounded-md border border-mismatch/40 bg-mismatch/15 px-3 py-1.5 text-xs text-mismatch">
              {errorMsg}
            </div>
          )}

          <div className="mt-3 flex items-center justify-end gap-2">
            <Dialog.Close className="rounded-lg border border-border-subtle bg-surface-elevated px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-border-bright hover:text-slate-100">
              {t('modular.cancel')}
            </Dialog.Close>
            <button
              type="button"
              onClick={() => void handleExportPng()}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-orokin/60 bg-orokin/20 px-4 py-1.5 text-xs font-semibold text-orokin-light transition hover:bg-orokin/30 disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : exported ? (
                <Check className="h-3.5 w-3.5 text-match" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>
                {exporting
                  ? t('exportCard.exporting')
                  : exported
                    ? t('exportCard.exported')
                    : t('exportCard.downloadPng')}
              </span>
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
