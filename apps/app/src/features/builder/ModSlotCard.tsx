import { useDraggable, useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import * as Slider from '@radix-ui/react-slider';
import * as Tooltip from '@radix-ui/react-tooltip';
import { BarChart3, GripVertical, Lock, Minus, Plus, Sparkles, X } from 'lucide-react';
import {
  getModMaxStacks,
  type BuildModSlot,
  type CapacitySlotDrain,
  type Mod,
  type ModRarity,
  type Polarity,
  type Riven,
} from '@wf-builder/data';
import type { PriceStatus } from '@wf-builder/engine';
import { getLocalizedModDescription, getLocalizedName, t } from '../../i18n';
import { getLocalizedRarity, getLocalizedStatLabel } from '../../i18n/labels';
import { ModDescription } from '../../components/ui/ModDescription';
import { PolarityIcon, getPolarityColorClass } from '../../components/ui/PolarityIcon';

const RARITY_BORDER_MAP: Record<ModRarity, string> = {
  common: 'border-rarity-common/60',
  uncommon: 'border-rarity-uncommon/60',
  rare: 'border-rarity-rare/70',
  legendary: 'border-rarity-legendary/75',
  galvanized: 'border-rarity-galvanized/75',
  archon: 'border-rarity-archon/75',
  amalgam: 'border-rarity-amalgam/75',
  riven: 'border-rarity-riven/80',
};

const RARITY_ACCENT_MAP: Record<ModRarity, string> = {
  common: 'bg-rarity-common',
  uncommon: 'bg-rarity-uncommon',
  rare: 'bg-rarity-rare',
  legendary: 'bg-rarity-legendary',
  galvanized: 'bg-rarity-galvanized',
  archon: 'bg-rarity-archon',
  amalgam: 'bg-rarity-amalgam',
  riven: 'bg-rarity-riven',
};

export interface SlotPriceBadge {
  price: number | null;
  status: PriceStatus;
  isFallbackRank: boolean;
  usedRank?: number;
  wfmUrl: string | null;
}

interface ModSlotCardProps {
  slot: BuildModSlot;
  mod?: Mod;
  riven?: Riven;
  slotPolarity: Polarity;
  drainInfo?: CapacitySlotDrain;
  localeStrings: Record<string, string>;
  polarityEditMode: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onCyclePolarity: () => void;
  onRemove: () => void;
  onRankChange: (rank: number) => void;
  onActiveStacksChange?: (stacks: number) => void;
  includeConditionalMods?: boolean;
  onCompareRiven?: () => void;
  label: string;
  orderNumber?: number;
  priceBadge?: SlotPriceBadge;
}

function PricePill({ badge }: { badge: SlotPriceBadge }) {
  if (badge.status === 'untradeable') {
    return (
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <span
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 rounded border border-border-subtle bg-void/80 px-1 py-0.5 font-mono text-[9px] font-semibold leading-none text-ink-subtle"
          >
            {t('price.untradeableShort')}
          </span>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="top"
            sideOffset={4}
            className="z-50 rounded border border-border-bright bg-surface-elevated px-2 py-1 text-[10px] text-ink-secondary shadow-xl"
          >
            {t('price.untradeable')}
            <Tooltip.Arrow className="fill-border-bright" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    );
  }

  if (badge.status === 'priced' && badge.price !== null) {
    const label = t('price.platSuffix', { price: badge.price.toLocaleString() });
    if (badge.isFallbackRank && badge.usedRank !== undefined) {
      return (
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <span
              onClick={(e) => e.stopPropagation()}
              className="inline-flex shrink-0 items-center gap-0.5 rounded border border-accent-amber-strong/35 bg-accent-amber-strong/10 px-1 py-0.5 font-mono text-[9px] font-semibold leading-none tabular-nums text-accent-amber"
            >
              <span>~{label}</span>
              <span className="text-[8px] text-accent-amber">
                {t('price.fallbackShort', { rank: badge.usedRank })}
              </span>
            </span>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={4}
              className="z-50 max-w-[200px] rounded border border-border-bright bg-surface-elevated px-2 py-1 text-[10px] text-ink-secondary shadow-xl"
            >
              {t('price.fallbackRankTooltip', { rank: badge.usedRank })}
              <Tooltip.Arrow className="fill-border-bright" />
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
      );
    }

    return (
      <span
        onClick={(e) => e.stopPropagation()}
        className="shrink-0 rounded border border-orokin/35 bg-orokin/10 px-1 py-0.5 font-mono text-[9px] font-semibold leading-none tabular-nums text-orokin-light"
      >
        {label}
      </span>
    );
  }

  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <span
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 rounded border border-border-subtle bg-void/70 px-1 py-0.5 font-mono text-[9px] font-semibold leading-none text-ink-subtle"
        >
          —
        </span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={4}
          className="z-50 rounded border border-border-bright bg-surface-elevated px-2 py-1 text-[10px] text-ink-secondary shadow-xl"
        >
          {t('price.noData')}
          <Tooltip.Arrow className="fill-border-bright" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function ModSlotCard({
  slot,
  mod,
  riven,
  slotPolarity,
  drainInfo,
  localeStrings,
  polarityEditMode,
  isSelected,
  onSelect,
  onCyclePolarity,
  onRemove,
  onRankChange,
  onActiveStacksChange,
  includeConditionalMods = true,
  onCompareRiven,
  label,
  orderNumber,
  priceBadge,
}: ModSlotCardProps) {
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `slot-${slot.slotIndex}`,
    data: { kind: 'slot', slotIndex: slot.slotIndex },
  });

  const hasCard = Boolean(mod || riven);

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    transform,
    isDragging,
  } = useDraggable({
    id: `drag-slot-${slot.slotIndex}`,
    data: {
      kind: 'slot-mod',
      slotIndex: slot.slotIndex,
      modId: mod?.id,
      rivenId: riven?.id,
    },
    disabled: !hasCard || polarityEditMode,
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform), zIndex: 40 }
    : undefined;

  const currentRank = slot.modRank ?? mod?.maxRank ?? riven?.rank ?? 0;
  const maxStacks = mod ? getModMaxStacks(mod) : 0;
  const activeStacks =
    maxStacks > 1 ? Math.max(0, Math.min(maxStacks, slot.activeStacks ?? maxStacks)) : 0;
  const drainValue = drainInfo?.effectiveDrain;
  const matchKind = drainInfo?.polarityMatch ?? 'neutral';

  const drainColorClass =
    matchKind === 'match'
      ? 'text-match bg-match/15 border-match/30'
      : matchKind === 'mismatch'
        ? 'text-mismatch bg-mismatch/15 border-mismatch/30'
        : matchKind === 'omni'
          ? 'text-orokin-light bg-orokin/15 border-orokin/40'
          : 'text-ink-secondary bg-void border-border-subtle';

  const borderClass = isOver
    ? 'border-energy ring-2 ring-energy/40'
    : polarityEditMode
      ? 'border-energy/40 hover:border-energy'
      : isSelected
        ? 'border-orokin/80 ring-1 ring-orokin/40'
        : riven
          ? 'border-rarity-riven/80'
          : mod
            ? RARITY_BORDER_MAP[mod.rarity]
            : 'border-dashed border-border-bright/80 hover:border-ink-subtle';

  return (
    <div
      ref={setDropRef}
      className={`relative flex min-h-[128px] flex-col rounded-lg border bg-surface-elevated/90 transition ${borderClass} ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      {/* Top accent bar for equipped mod/riven rarity */}
      {riven ? (
        <div className="absolute inset-x-0 top-0 h-0.5 rounded-t-lg bg-rarity-riven" />
      ) : mod ? (
        <div
          className={`absolute inset-x-0 top-0 h-0.5 rounded-t-lg ${RARITY_ACCENT_MAP[mod.rarity]}`}
        />
      ) : null}

      {/* Draggable inner surface */}
      <div
        ref={setDragRef}
        style={style}
        onClick={polarityEditMode ? onCyclePolarity : onSelect}
        className="flex flex-1 flex-col justify-between p-2"
      >
        {/* Header: order / label + polarity + drain */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex min-w-0 items-center gap-1">
            {orderNumber !== undefined && (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-void font-mono text-[10px] font-bold text-ink-muted">
                {orderNumber}
              </span>
            )}
            <span className="truncate text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
              {label}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {/* Slot Polarity button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCyclePolarity();
              }}
              title={`${t(`polarity.${slotPolarity}`)} — ${t('toolbar.formaModeHint')}`}
              className={`flex h-5 w-5 items-center justify-center rounded border transition ${
                polarityEditMode
                  ? 'border-energy/70 bg-energy/20 hover:bg-energy/30'
                  : 'border-border-subtle bg-void hover:border-border-bright'
              } ${getPolarityColorClass(slotPolarity)}`}
            >
              <PolarityIcon polarity={slotPolarity} className="h-3 w-3" />
            </button>

            {/* Effective Drain Badge */}
            {hasCard && drainValue !== undefined && (
              <span
                className={`rounded border px-1 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${drainColorClass}`}
              >
                {slot.kind === 'aura' || slot.kind === 'stance'
                  ? `+${Math.abs(drainValue)}`
                  : drainValue}
              </span>
            )}
          </div>
        </div>

        {/* Body */}
        {riven ? (
          <div className="mt-1.5 flex flex-1 flex-col justify-between gap-1.5">
            <div className="flex items-start justify-between gap-1">
              <div
                {...attributes}
                {...listeners}
                className="flex min-w-0 flex-1 cursor-grab items-start gap-1 active:cursor-grabbing"
              >
                <GripVertical className="mt-0.5 h-3 w-3 shrink-0 text-accent-riven-strong" />
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex min-w-0 items-center gap-1">
                      <Sparkles className="h-2.5 w-2.5 shrink-0 text-accent-riven" />
                      <span className="truncate text-xs font-semibold leading-tight text-accent-riven">
                        {riven.name}
                      </span>
                    </div>
                    <PricePill
                      badge={
                        priceBadge ?? {
                          price: null,
                          status: 'untradeable',
                          isFallbackRank: false,
                          wfmUrl: null,
                        }
                      }
                    />
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-1.5 font-mono text-[9px] text-ink-secondary">
                    {riven.stats.map((st, idx) => (
                      <span
                        key={`${st.stat}-${idx}`}
                        className={`inline-flex items-center gap-0.5 ${
                          st.isSpliced
                            ? 'text-accent-amber'
                            : st.isNegative
                              ? 'text-mismatch'
                              : 'text-accent-riven'
                        }`}
                      >
                        {(st.locked || st.isSpliced) && (
                          <Lock className="h-2 w-2 shrink-0 opacity-80" aria-hidden="true" />
                        )}
                        {st.isSpliced && (
                          <Sparkles className="h-2 w-2 shrink-0 text-accent-amber" aria-hidden="true" />
                        )}
                        {st.value > 0 ? '+' : ''}
                        {Math.abs(st.value) < 5
                          ? `${(st.value * 100).toFixed(0)}%`
                          : st.value.toFixed(1)}{' '}
                        {getLocalizedStatLabel(st.stat)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                aria-label={t('grid.clear')}
                className="rounded p-0.5 text-ink-subtle transition hover:bg-mismatch/20 hover:text-mismatch"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            {onCompareRiven && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCompareRiven();
                }}
                className="inline-flex h-6 w-full items-center justify-center gap-1 rounded border border-accent-riven-strong/45 bg-accent-riven-strong/15 px-1.5 text-[10px] font-semibold text-accent-riven transition hover:bg-accent-riven-strong/25"
              >
                <BarChart3 className="h-3 w-3" />
                <span>{t('riven.compareVsNormal')}</span>
              </button>
            )}
          </div>
        ) : mod ? (
          <div className="mt-1.5 flex flex-1 flex-col justify-between gap-1.5">
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <div className="flex flex-1 flex-col justify-start">
                  <div className="flex items-start justify-between gap-1">
                    <div
                      {...attributes}
                      {...listeners}
                      className="flex min-w-0 flex-1 cursor-grab items-start gap-1 active:cursor-grabbing"
                    >
                      <GripVertical className="mt-0.5 h-3 w-3 shrink-0 text-ink-subtle" />
                      <div className="min-w-0">
                        <div className="line-clamp-2 text-xs font-semibold leading-tight text-ink">
                          {getLocalizedName(mod, localeStrings)}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-1">
                          <div className="flex min-w-0 items-center gap-1 text-[9px] font-medium tracking-wider text-ink-muted uppercase">
                            <PolarityIcon
                              polarity={mod.polarity}
                              className={`h-2.5 w-2.5 shrink-0 ${getPolarityColorClass(mod.polarity)}`}
                            />
                            <span className="truncate">{getLocalizedRarity(mod.rarity)}</span>
                          </div>
                          {priceBadge && (
                            <PricePill
                              badge={
                                mod.rarity === 'riven'
                                  ? {
                                      price: null,
                                      status: 'untradeable',
                                      isFallbackRank: false,
                                      wfmUrl: null,
                                    }
                                  : priceBadge
                              }
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove();
                      }}
                      aria-label={t('grid.clear')}
                      className="rounded p-0.5 text-ink-subtle transition hover:bg-mismatch/20 hover:text-mismatch"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>

                  {mod.rawDescription && (
                    <ModDescription
                      text={getLocalizedModDescription(mod, localeStrings)}
                      clamped
                      className="mt-0.5 text-[10px] leading-snug text-ink-secondary"
                    />
                  )}
                </div>
              </Tooltip.Trigger>
              {!isDragging && mod.rawDescription && (
                <Tooltip.Portal>
                  <Tooltip.Content
                    side="top"
                    sideOffset={6}
                    collisionPadding={8}
                    className="z-50 max-w-xs rounded-lg border border-border-bright bg-surface-elevated p-2.5 text-xs text-ink-secondary shadow-2xl"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold leading-tight text-ink">
                          {getLocalizedName(mod, localeStrings)}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-medium tracking-wider text-ink-muted uppercase">
                          <span className="inline-flex items-center gap-1">
                            <PolarityIcon
                              polarity={mod.polarity}
                              className={`h-2.5 w-2.5 ${getPolarityColorClass(mod.polarity)}`}
                            />
                            <span>{t(`polarity.${mod.polarity}`)}</span>
                          </span>
                          <span className="text-ink-faint">·</span>
                          <span>{getLocalizedRarity(mod.rarity)}</span>
                        </div>
                      </div>
                      {drainValue !== undefined && (
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${drainColorClass}`}
                        >
                          {slot.kind === 'aura' || slot.kind === 'stance'
                            ? `+${Math.abs(drainValue)}`
                            : drainValue}
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 border-t border-border-subtle pt-1.5">
                      <ModDescription
                        text={getLocalizedModDescription(mod, localeStrings)}
                        className="text-[11px] leading-relaxed text-ink-secondary"
                      />
                    </div>
                    <Tooltip.Arrow className="fill-border-bright" />
                  </Tooltip.Content>
                </Tooltip.Portal>
              )}
            </Tooltip.Root>

            {/* Per-slot Rank Slider */}
            {mod.maxRank > 0 && (
              <div
                className="flex items-center gap-1.5 pt-0.5"
                onClick={(e) => e.stopPropagation()}
              >
                <Slider.Root
                  className="relative flex h-3.5 flex-1 touch-none items-center select-none"
                  value={[Math.min(currentRank, mod.maxRank)]}
                  min={0}
                  max={mod.maxRank}
                  step={1}
                  onValueChange={(vals) => {
                    const v = vals[0];
                    if (v !== undefined) onRankChange(v);
                  }}
                >
                  <Slider.Track className="relative h-1 grow rounded-full bg-void">
                    <Slider.Range className="absolute h-full rounded-full bg-orokin" />
                  </Slider.Track>
                  <Slider.Thumb className="block h-2.5 w-2.5 rounded-full border border-orokin-light bg-void" />
                </Slider.Root>
                <span className="w-7 text-right font-mono text-[10px] tabular-nums text-orokin-light">
                  {currentRank}/{mod.maxRank}
                </span>
              </div>
            )}

            {/* Per-mod active stack stepper */}
            {maxStacks > 1 && onActiveStacksChange && (
              <div
                onClick={(e) => e.stopPropagation()}
                title={
                  includeConditionalMods
                    ? t('grid.stacksLabel', { current: activeStacks, max: maxStacks })
                    : t('grid.stacksDisabledHint')
                }
                aria-label={
                  includeConditionalMods
                    ? t('grid.stacksLabel', { current: activeStacks, max: maxStacks })
                    : t('grid.stacksDisabledHint')
                }
                className={`flex items-center justify-between gap-1 rounded border border-border-subtle bg-void/80 px-1 py-0.5 text-[10px] transition ${
                  includeConditionalMods ? '' : 'opacity-45'
                }`}
              >
                <span className="truncate pl-0.5 text-[9px] font-semibold tracking-wider text-ink-muted uppercase">
                  {t('grid.stacksShort')}
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={activeStacks <= 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onActiveStacksChange(Math.max(0, activeStacks - 1));
                    }}
                    aria-label={t('grid.decreaseStacks')}
                    className="flex h-4 w-4 items-center justify-center rounded border border-border-subtle bg-surface text-ink-secondary transition hover:border-energy/60 hover:text-energy-bright disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus className="h-2.5 w-2.5" />
                  </button>
                  <span
                    data-testid={`slot-${slot.slotIndex}-stacks`}
                    className="min-w-[2.2rem] text-center font-mono text-[10px] font-semibold tabular-nums text-energy-bright"
                  >
                    {activeStacks}/{maxStacks}
                  </span>
                  <button
                    type="button"
                    disabled={activeStacks >= maxStacks}
                    onClick={(e) => {
                      e.stopPropagation();
                      onActiveStacksChange(Math.min(maxStacks, activeStacks + 1));
                    }}
                    aria-label={t('grid.increaseStacks')}
                    className="flex h-4 w-4 items-center justify-center rounded border border-border-subtle bg-surface text-ink-secondary transition hover:border-energy/60 hover:text-energy-bright disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center py-2 text-center text-[11px] text-ink-subtle">
            {polarityEditMode ? t(`polarity.${slotPolarity}`) : t('grid.emptySlot')}
          </div>
        )}
      </div>
    </div>
  );
}
