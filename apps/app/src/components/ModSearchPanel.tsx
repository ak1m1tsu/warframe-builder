import { useEffect, useMemo, useRef, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Search, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import type { Mod, ModRarity, Polarity, Riven } from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../store/useBuilderStore';
import { getLocalizedName, t } from '../i18n';
import { PolarityIcon, getPolarityColorClass } from './PolarityIcon';

const RARITY_LIST_BORDER: Record<ModRarity, string> = {
  common: 'border-l-rarity-common',
  uncommon: 'border-l-rarity-uncommon',
  rare: 'border-l-rarity-rare',
  legendary: 'border-l-rarity-legendary',
  galvanized: 'border-l-rarity-galvanized',
  archon: 'border-l-rarity-archon',
  amalgam: 'border-l-rarity-amalgam',
  riven: 'border-l-rarity-riven',
};

const POLARITY_FILTERS: readonly ('all' | Polarity)[] = [
  'all',
  'madurai',
  'vazarin',
  'naramon',
  'zenurik',
  'unairu',
  'umbra',
] as const;

interface DraggableModRowProps {
  mod: Mod;
  localeStrings: Record<string, string>;
  isEquipped: boolean;
  onAssign: () => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
}

function DraggableModRow({
  mod,
  localeStrings,
  isEquipped,
  onAssign,
  onHoverStart,
  onHoverEnd,
}: DraggableModRowProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `catalog-mod-${mod.id}`,
    data: { kind: 'catalog-mod', modId: mod.id },
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform), zIndex: 50 }
    : undefined;

  const maxDrain = mod.baseDrain + mod.maxRank;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      onClick={onAssign}
      className={`group cursor-pointer rounded-lg border border-border-subtle border-l-2 bg-surface-elevated/80 px-2.5 py-2 transition hover:border-border-bright hover:bg-surface-hover ${
        RARITY_LIST_BORDER[mod.rarity]
      } ${isDragging ? 'opacity-50' : ''} ${isEquipped ? 'ring-1 ring-orokin/40' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-slate-100">
              {getLocalizedName(mod, localeStrings)}
            </span>
            {isEquipped && (
              <span className="shrink-0 rounded bg-orokin/20 px-1 py-0.5 text-[9px] font-semibold text-orokin-light uppercase">
                {t('search.equipped')}
              </span>
            )}
          </div>
          {mod.rawDescription && (
            <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-400">
              {mod.rawDescription}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <PolarityIcon
            polarity={mod.polarity}
            className={`h-3.5 w-3.5 ${getPolarityColorClass(mod.polarity)}`}
          />
          <span className="rounded bg-void px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-slate-200">
            {mod.isAura || mod.isStance ? `+${Math.abs(maxDrain)}` : maxDrain}
          </span>
        </div>
      </div>

      <div className="mt-1 flex items-center gap-1.5 text-[9px] font-medium tracking-wider text-slate-500 uppercase">
        <span>{mod.rarity}</span>
        {mod.isExilus && <span className="text-energy">• Exilus</span>}
        {mod.isAura && <span className="text-energy-bright">• Aura</span>}
        {mod.isStance && <span className="text-energy-bright">• Stance</span>}
        {mod.isUmbra && <span className="text-purple-300">• Umbra</span>}
      </div>
    </div>
  );
}

const RIFLE_COMPATIBLE_SUBCATEGORIES = new Set([
  'rifle',
  'assault rifle',
  'bow',
  'launcher',
  'crossbow',
  'speargun',
  'sniper rifle',
]);

function isModCompatible(mod: Mod, itemCategory: string, subCategory: string): boolean {
  const cat = mod.category.toLowerCase();
  const targetCat = itemCategory.toLowerCase();
  const targetSub = subCategory.toLowerCase();
  const compatTypes = mod.compatibleWeaponTypes.map((wt) => wt.toLowerCase());

  if (cat === targetCat) return true;
  if (targetCat === 'exalted' && cat === 'melee') return true;

  // Direct category or subCategory match
  if (compatTypes.some((wt) => wt === targetCat || wt === targetSub)) {
    return true;
  }

  if (targetCat === 'primary') {
    // Primary Rifle mods apply to Bows, Launchers, Crossbows, Spearguns, Sniper Rifles
    if (RIFLE_COMPATIBLE_SUBCATEGORIES.has(targetSub)) {
      if (cat === 'rifle' || cat === 'primary' || compatTypes.includes('rifle')) {
        return true;
      }
      if (targetSub === 'rifle' && (cat === 'assault rifle' || compatTypes.includes('assault rifle'))) {
        return true;
      }
      if (targetSub === 'sniper rifle' && (cat === 'sniper' || compatTypes.includes('sniper'))) {
        return true;
      }
      if (targetSub === 'crossbow' && (cat === 'bow' || compatTypes.includes('bow'))) {
        return true;
      }
    }
    if (targetSub === 'shotgun' && (cat === 'shotgun' || cat === 'primary' || compatTypes.includes('shotgun'))) {
      return true;
    }
  }

  if (targetCat === 'secondary') {
    if (cat === 'pistol' || cat === 'secondary' || compatTypes.includes('pistol')) {
      return true;
    }
  }

  if (targetCat === 'melee') {
    if (cat === 'melee' || compatTypes.includes('melee')) {
      return true;
    }
  }

  return false;
}

function DraggableRivenRow({
  riven,
  isEquipped,
  onAssign,
}: {
  riven: Riven;
  isEquipped: boolean;
  onAssign: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `catalog-riven-${riven.id}`,
    data: { kind: 'catalog-riven', rivenId: riven.id },
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform), zIndex: 50 }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onAssign}
      className={`cursor-pointer rounded-lg border border-purple-500/40 border-l-2 border-l-rarity-riven bg-purple-950/25 px-2.5 py-2 transition hover:border-purple-400/70 hover:bg-purple-900/30 ${
        isDragging ? 'opacity-50' : ''
      } ${isEquipped ? 'ring-1 ring-purple-400/60' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Sparkles className="h-3 w-3 shrink-0 text-purple-300" />
          <span className="truncate text-xs font-semibold text-purple-100">
            {riven.name}
          </span>
          <span className="shrink-0 rounded bg-purple-500/25 px-1 py-0.5 text-[9px] font-bold text-purple-200 uppercase">
            {t('riven.badge')}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <PolarityIcon
            polarity={riven.polarity}
            className={`h-3.5 w-3.5 ${getPolarityColorClass(riven.polarity)}`}
          />
          <span className="rounded bg-void px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-purple-200">
            {10 + riven.rank}
          </span>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2 font-mono text-[9px] text-purple-200/85">
        {riven.stats.map((s, idx) => (
          <span key={`${s.stat}-${idx}`} className={s.isNegative ? 'text-mismatch' : ''}>
            {s.value > 0 ? '+' : ''}
            {Math.abs(s.value) < 5 ? `${(s.value * 100).toFixed(0)}%` : s.value.toFixed(1)}{' '}
            {s.stat}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ModSearchPanel() {
  const catalog = useBuilderStore((s) => s.catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const rivens = useBuilderStore((s) => s.rivens);
  const selectedSlotIndex = useBuilderStore((s) => s.selectedSlotIndex);
  const hoveredCandidate = useBuilderStore((s) => s.hoveredCandidate);
  const deltaPreview = useBuilderStore((s) => s.deltaPreview);
  const assignModToSlot = useBuilderStore((s) => s.assignModToSlot);
  const assignRivenToSlot = useBuilderStore((s) => s.assignRivenToSlot);
  const setHoveredCandidate = useBuilderStore((s) => s.setHoveredCandidate);

  const [query, setQuery] = useState('');
  const [polarityFilter, setPolarityFilter] = useState<'all' | Polarity>('all');
  const [kindFilter, setKindFilter] = useState<'all' | 'exilus' | 'aura_stance' | 'umbra'>('all');
  const searchRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut `/` focuses search input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const item = useMemo(
    () => resolveItemForBuild(catalog, modularCatalog, activeBuild),
    [catalog, modularCatalog, activeBuild],
  );

  const equippedIds = useMemo(
    () => new Set((activeBuild?.slots ?? []).map((s) => s.modId).filter(Boolean)),
    [activeBuild],
  );

  const equippedRivenIds = useMemo(
    () => new Set((activeBuild?.slots ?? []).map((s) => s.rivenId).filter(Boolean)),
    [activeBuild],
  );

  const compatibleRivens = useMemo(() => {
    if (!item || item.category === 'warframe') return [];
    const family = (item.rivenFamily ?? item.name).toLowerCase();
    const q = query.trim().toLowerCase();
    return rivens.filter((r) => {
      const rFam = r.weaponFamily.toLowerCase();
      if (rFam !== family && !family.includes(rFam) && !rFam.includes(family)) return false;
      if (polarityFilter !== 'all' && r.polarity !== polarityFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !rFam.includes(q)) return false;
      return true;
    });
  }, [item, rivens, query, polarityFilter]);

  const filteredMods = useMemo(() => {
    if (!catalog || !item) return [];
    const q = query.trim().toLowerCase();
    return catalog.mods
      .filter((mod) => {
        if (!isModCompatible(mod, item.category, item.subCategory)) return false;
        if (polarityFilter !== 'all' && mod.polarity !== polarityFilter) return false;
        if (kindFilter === 'exilus' && !mod.isExilus) return false;
        if (kindFilter === 'aura_stance' && !mod.isAura && !mod.isStance) return false;
        if (kindFilter === 'umbra' && !mod.isUmbra) return false;
        if (!q) return true;
        const localized = getLocalizedName(mod, localeStrings).toLowerCase();
        return (
          localized.includes(q) ||
          mod.name.toLowerCase().includes(q) ||
          mod.rawDescription.toLowerCase().includes(q)
        );
      })
      .slice(0, 80);
  }, [catalog, item, query, polarityFilter, kindFilter, localeStrings]);

  const hoveredMod = useMemo(
    () =>
      hoveredCandidate && catalog
        ? catalog.mods.find((m) => m.id === hoveredCandidate.modId)
        : undefined,
    [hoveredCandidate, catalog],
  );

  const isWarframe = item?.category === 'warframe';

  return (
    <aside className="flex h-full max-h-[calc(100vh-120px)] flex-col rounded-xl border border-border-subtle bg-surface p-3 lg:sticky lg:top-[68px]">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xs font-bold tracking-[0.12em] text-orokin uppercase">
          {t('search.title')}
        </h2>
        <span className="font-mono text-[10px] tabular-nums text-slate-500">
          {filteredMods.length}
        </span>
      </div>

      {/* Live Hover / Swap Delta Preview Badge — fixed-height slot prevents layout shift */}
      <div className="mb-2.5 h-[72px] shrink-0 overflow-hidden rounded-lg border border-border-subtle bg-void/60 p-2">
        {hoveredMod && deltaPreview ? (
          <div className="flex h-full flex-col justify-between">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="truncate font-semibold text-energy-bright">
                {getLocalizedName(hoveredMod, localeStrings)}
              </span>
              <span className="shrink-0 uppercase tracking-wider text-slate-400">
                {t('search.deltaPreview')}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px] tabular-nums">
              {isWarframe ? (
                <DeltaChip label={t('search.ehp')} value={deltaPreview.ehpDelta} suffix="" />
              ) : (
                <>
                  <DeltaChip
                    label={t('search.dps')}
                    value={deltaPreview.dpsDeltaPercent}
                    suffix="%"
                  />
                  <DeltaChip
                    label={t('search.statusPerSec')}
                    value={deltaPreview.statusPerSecDelta}
                    suffix=""
                  />
                </>
              )}
              <DeltaChip
                label={t('search.cap')}
                value={deltaPreview.capacityDelta}
                suffix=""
                invertColor
              />
            </div>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-center">
            <span className="text-[10px] text-slate-600">
              Hover a mod to preview stat changes
            </span>
          </div>
        )}
      </div>

      {/* Search Input */}
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
        <input
          ref={searchRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('search.placeholder')}
          className="h-8 w-full rounded-lg border border-border-subtle bg-void pr-2.5 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-energy focus:outline-none"
        />
      </div>

      {/* Kind filter chips */}
      <div className="mb-2 flex flex-wrap gap-1">
        {(
          [
            ['all', t('search.all')],
            ['exilus', t('grid.exilus')],
            ['aura_stance', `${t('grid.aura')}/${t('grid.stance')}`],
            ['umbra', t('polarity.umbra')],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setKindFilter(key)}
            className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition ${
              kindFilter === key
                ? 'border-orokin/60 bg-orokin/15 text-orokin-light'
                : 'border-border-subtle bg-void text-slate-400 hover:border-border-bright hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Polarity filter chips */}
      <div className="mb-2.5 flex flex-wrap gap-1">
        {POLARITY_FILTERS.map((pol) => (
          <button
            key={pol}
            type="button"
            onClick={() => setPolarityFilter(pol)}
            title={pol === 'all' ? t('search.all') : t(`polarity.${pol}`)}
            className={`flex h-6 items-center justify-center rounded border px-1.5 text-[10px] transition ${
              polarityFilter === pol
                ? 'border-energy bg-energy/20 text-energy-bright'
                : 'border-border-subtle bg-void text-slate-400 hover:border-border-bright'
            }`}
          >
            {pol === 'all' ? (
              t('search.all')
            ) : (
              <PolarityIcon polarity={pol} className="h-3 w-3" />
            )}
          </button>
        ))}
      </div>

      {/* Mod list */}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
        {compatibleRivens.length > 0 && (
          <div className="mb-1 space-y-1.5 border-b border-purple-500/25 pb-2">
            <div className="flex items-center justify-between text-[10px] font-bold tracking-wider text-purple-300 uppercase">
              <span className="flex items-center gap-1">
                <Sparkles className="h-3 w-3" />
                {t('riven.compatibleSection')}
              </span>
              <span className="font-mono text-purple-400">{compatibleRivens.length}</span>
            </div>
            {compatibleRivens.map((riven) => (
              <DraggableRivenRow
                key={riven.id}
                riven={riven}
                isEquipped={equippedRivenIds.has(riven.id)}
                onAssign={() =>
                  assignRivenToSlot(
                    riven.id,
                    selectedSlotIndex !== null && selectedSlotIndex <= 7
                      ? selectedSlotIndex
                      : undefined,
                  )
                }
              />
            ))}
          </div>
        )}

        {filteredMods.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            {t('search.noResults')}
          </div>
        ) : (
          filteredMods.map((mod) => (
            <DraggableModRow
              key={mod.id}
              mod={mod}
              localeStrings={localeStrings}
              isEquipped={equippedIds.has(mod.id)}
              onAssign={() => assignModToSlot(mod.id, selectedSlotIndex ?? undefined)}
              onHoverStart={() =>
                setHoveredCandidate({
                  modId: mod.id,
                  targetSlotIndex: selectedSlotIndex ?? undefined,
                })
              }
              onHoverEnd={() => setHoveredCandidate(null)}
            />
          ))
        )}
      </div>
    </aside>
  );
}

function DeltaChip({
  label,
  value,
  suffix,
  invertColor = false,
}: {
  label: string;
  value: number;
  suffix: string;
  invertColor?: boolean;
}) {
  const isPositive = value > 0.001;
  const isNegative = value < -0.001;
  const isGood = invertColor ? isNegative : isPositive;
  const isBad = invertColor ? isPositive : isNegative;

  const color = isGood
    ? 'text-match bg-match/15 border-match/30'
    : isBad
      ? 'text-mismatch bg-mismatch/15 border-mismatch/30'
      : 'text-slate-300 bg-void border-border-subtle';

  const formatted =
    Math.abs(value) >= 100
      ? `${value > 0 ? '+' : ''}${Math.round(value)}${suffix}`
      : `${value > 0 ? '+' : ''}${value.toFixed(1)}${suffix}`;

  return (
    <div className={`flex flex-col rounded border px-1.5 py-1 ${color}`}>
      <span className="text-[9px] font-medium uppercase opacity-75">{label}</span>
      <span className="flex items-center gap-0.5 font-bold">
        {isGood && <TrendingUp className="h-2.5 w-2.5" />}
        {isBad && <TrendingDown className="h-2.5 w-2.5" />}
        {formatted}
      </span>
    </div>
  );
}
