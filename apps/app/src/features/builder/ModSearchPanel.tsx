import { useEffect, useMemo, useRef, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Search, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import {
  isAugmentMod,
  normalizeBaseItemName,
  type Mod,
  type ModRarity,
  type Polarity,
  type Riven,
} from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../../store/useBuilderStore';
import { getLocalizedModDescription, getLocalizedName, t } from '../../i18n';
import { getLocalizedRarity, getLocalizedStatLabel } from '../../i18n/labels';
import { PolarityIcon, getPolarityColorClass } from '../../components/ui/PolarityIcon';
import { ModDescription, stripModDescription } from '../../components/ui/ModDescription';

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

const MAX_VISIBLE_MODS = 120;

interface DraggableModRowProps {
  mod: Mod;
  localeStrings: Record<string, string>;
  isEquipped: boolean;
  onAssign: () => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
}

function isDisplayAugmentMod(mod: Mod): boolean {
  if (mod.isStance || mod.isAura) return false;
  return isAugmentMod(mod);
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
  const isAugment = isDisplayAugmentMod(mod);

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      onClick={onAssign}
      className={`group flex cursor-pointer flex-col rounded-lg border border-border-subtle border-l-2 bg-surface-elevated/80 px-2.5 py-2 transition hover:border-border-bright hover:bg-surface-hover ${
        RARITY_LIST_BORDER[mod.rarity]
      } ${isDragging ? 'opacity-50' : ''} ${isEquipped ? 'ring-1 ring-orokin/40' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="truncate text-xs font-semibold text-ink">
            {getLocalizedName(mod, localeStrings)}
          </span>
          {isAugment && (
            <span className="shrink-0 rounded border border-energy/40 bg-energy/15 px-1 py-0.5 text-[9px] font-semibold text-energy-bright uppercase">
              {t('search.augment')}
            </span>
          )}
          {isEquipped && (
            <span className="shrink-0 rounded bg-orokin/20 px-1 py-0.5 text-[9px] font-semibold text-orokin-light uppercase">
              {t('search.equipped')}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <PolarityIcon
            polarity={mod.polarity}
            className={`h-3.5 w-3.5 ${getPolarityColorClass(mod.polarity)}`}
          />
          <span className="rounded bg-void px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-ink-secondary">
            {mod.isAura || mod.isStance ? `+${Math.abs(maxDrain)}` : maxDrain}
          </span>
        </div>
      </div>

      <ModDescription
        text={getLocalizedModDescription(mod, localeStrings)}
        clamped
        className="mt-1 text-[10px] leading-snug text-ink-muted"
      />

      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1.5 text-[9px] font-medium tracking-wider text-ink-subtle uppercase">
        <span>{getLocalizedRarity(mod.rarity)}</span>
        {mod.isExilus && <span className="text-energy">• {t('grid.exilus')}</span>}
        {mod.isAura && <span className="text-energy-bright">• {t('grid.aura')}</span>}
        {mod.isStance && <span className="text-energy-bright">• {t('grid.stance')}</span>}
        {mod.isUmbra && <span className="text-accent-riven">• {t('polarity.umbra')}</span>}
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

function normalizeMeleeSubCategory(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, ' ');
  if (normalized === 'staves') return 'staff';
  if (normalized.endsWith('s') && normalized.length > 3) {
    return normalized.slice(0, -1);
  }
  return normalized;
}

export function isModCompatible(
  mod: Mod,
  itemCategory: string,
  subCategory: string,
  item?: { id: string; name: string },
): boolean {
  const cat = mod.category.trim().toLowerCase().replace(/\s+/g, ' ');
  const targetCat = itemCategory.toLowerCase();
  const targetSub = subCategory.toLowerCase();
  const compatTypes = mod.compatibleWeaponTypes.map((wt) => wt.toLowerCase());

  if (mod.exclusiveWarframeIds && mod.exclusiveWarframeIds.length > 0) {
    return Boolean(
      item && targetCat === 'warframe' && mod.exclusiveWarframeIds.includes(item.id),
    );
  }
  if (mod.exclusiveWeaponIds && mod.exclusiveWeaponIds.length > 0) {
    return Boolean(
      item && targetCat !== 'warframe' && mod.exclusiveWeaponIds.includes(item.id),
    );
  }

  if (mod.isAura || cat === 'aura') {
    return targetCat === 'warframe';
  }

  if (mod.isStance) {
    if (targetCat !== 'melee' && targetCat !== 'exalted') return false;
    if (targetCat === 'exalted' && targetSub === 'exalted weapon') return true;
    const normalizedTargetSub = normalizeMeleeSubCategory(targetSub);
    if (!normalizedTargetSub) return false;
    if (normalizeMeleeSubCategory(cat) === normalizedTargetSub) return true;
    return compatTypes.some((wt) => normalizeMeleeSubCategory(wt) === normalizedTargetSub);
  }

  // Fallback name-based variant matching for item-exclusive/augment mods when IDs are not populated
  if (item && isAugmentMod(mod)) {
    const itemNameNorm = item.name.trim().toLowerCase().replace(/\s+/g, ' ');
    const itemBaseNorm = normalizeBaseItemName(item.name);
    const catBaseNorm = normalizeBaseItemName(cat);
    if (catBaseNorm === cat) {
      if (itemBaseNorm === cat) return true;
    } else if (itemNameNorm === cat) {
      return true;
    }
  }

  if (cat === targetCat) return true;
  if (targetCat === 'exalted' && (cat === 'melee' || compatTypes.includes('melee'))) return true;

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
      className={`flex cursor-pointer flex-col rounded-lg border border-accent-riven-strong/40 border-l-2 border-l-rarity-riven bg-accent-riven-strong/10 px-2.5 py-2 transition hover:border-accent-riven-strong/70 hover:bg-accent-riven-strong/20 ${
        isDragging ? 'opacity-50' : ''
      } ${isEquipped ? 'ring-1 ring-accent-riven-strong/60' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Sparkles className="h-3 w-3 shrink-0 text-accent-riven" />
          <span className="truncate text-xs font-semibold text-accent-riven">
            {riven.name}
          </span>
          <span className="shrink-0 rounded bg-accent-riven-strong/25 px-1 py-0.5 text-[9px] font-bold text-accent-riven uppercase">
            {t('riven.badge')}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <PolarityIcon
            polarity={riven.polarity}
            className={`h-3.5 w-3.5 ${getPolarityColorClass(riven.polarity)}`}
          />
          <span className="rounded bg-void px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-accent-riven">
            {10 + riven.rank}
          </span>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[10px] leading-snug text-accent-riven">
        {riven.stats.map((s, idx) => (
          <span key={`${s.stat}-${idx}`} className={s.isNegative ? 'text-mismatch' : ''}>
            {s.value > 0 ? '+' : ''}
            {Math.abs(s.value) < 5 ? `${(s.value * 100).toFixed(0)}%` : s.value.toFixed(1)}{' '}
            {getLocalizedStatLabel(s.stat)}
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
  const [kindFilter, setKindFilter] = useState<
    'all' | 'augment' | 'exilus' | 'aura_stance' | 'umbra'
  >('all');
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

  const allFilteredMods = useMemo(() => {
    if (!catalog || !item) return [];
    const q = query.trim().toLowerCase();
    return catalog.mods.filter((mod) => {
      if (!isModCompatible(mod, item.category, item.subCategory, item)) return false;
      if (polarityFilter !== 'all' && mod.polarity !== polarityFilter) return false;
      if (kindFilter === 'augment' && !isDisplayAugmentMod(mod)) return false;
      if (kindFilter === 'exilus' && !mod.isExilus) return false;
      if (kindFilter === 'aura_stance' && !mod.isAura && !mod.isStance) return false;
      if (kindFilter === 'umbra' && !mod.isUmbra) return false;
      if (!q) return true;
      const localized = getLocalizedName(mod, localeStrings).toLowerCase();
      const plainDescription = stripModDescription(mod.rawDescription).toLowerCase();
      const localizedDesc = stripModDescription(
        getLocalizedModDescription(mod, localeStrings),
      ).toLowerCase();
      return (
        localized.includes(q) ||
        mod.name.toLowerCase().includes(q) ||
        plainDescription.includes(q) ||
        localizedDesc.includes(q)
      );
    });
  }, [catalog, item, query, polarityFilter, kindFilter, localeStrings]);

  const visibleMods = useMemo(
    () => allFilteredMods.slice(0, MAX_VISIBLE_MODS),
    [allFilteredMods],
  );

  const hoveredMod = useMemo(
    () =>
      hoveredCandidate && catalog
        ? catalog.mods.find((m) => m.id === hoveredCandidate.modId)
        : undefined,
    [hoveredCandidate, catalog],
  );

  const isWarframe = item?.category === 'warframe';

  return (
    <section className="flex max-h-[420px] w-full flex-col rounded-xl border border-border-subtle bg-surface p-3">
      {/* Compact top toolbar */}
      <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold tracking-[0.12em] text-orokin uppercase">
            {t('search.title')}
          </h2>
          <span className="rounded border border-border-subtle bg-void px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-ink-muted">
            {allFilteredMods.length > MAX_VISIBLE_MODS
              ? `${visibleMods.length} / ${allFilteredMods.length}`
              : allFilteredMods.length}
          </span>
        </div>

        {/* Search Input with `/` shortcut */}
        <div className="relative w-full sm:w-64 md:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search.placeholder')}
            className="h-7 w-full rounded-lg border border-border-subtle bg-void pr-7 pl-8 text-xs text-ink placeholder:text-ink-subtle focus:border-energy focus:outline-none"
          />
          <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-border-subtle bg-surface px-1 py-0 font-mono text-[9px] text-ink-subtle">
            /
          </kbd>
        </div>
      </div>

      {/* Filter chips row */}
      <div className="mb-2 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['all', t('search.all')],
              ['augment', t('search.augment')],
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
                  : 'border-border-subtle bg-void text-ink-muted hover:border-border-bright hover:text-ink-secondary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="hidden h-4 w-px bg-border-subtle sm:block" />

        <div className="flex flex-wrap items-center gap-1">
          {POLARITY_FILTERS.map((pol) => (
            <button
              key={pol}
              type="button"
              onClick={() => setPolarityFilter(pol)}
              title={pol === 'all' ? t('search.all') : t(`polarity.${pol}`)}
              className={`flex h-6 items-center justify-center rounded border px-1.5 text-[10px] transition ${
                polarityFilter === pol
                  ? 'border-energy bg-energy/20 text-energy-bright'
                  : 'border-border-subtle bg-void text-ink-muted hover:border-border-bright'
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
      </div>

      {/* Inline Hover Delta Preview pill strip — fixed height prevents layout shift */}
      <div className="mb-2.5 flex h-[30px] min-h-[30px] w-full shrink-0 items-center justify-between gap-2 overflow-hidden rounded-lg border border-border-subtle bg-void/60 px-2.5">
        {hoveredMod && deltaPreview ? (
          <>
            <div className="flex min-w-0 items-center gap-2 text-[10px]">
              <span className="shrink-0 font-medium tracking-wider text-ink-subtle uppercase">
                {t('search.deltaPreview')}
              </span>
              <span className="truncate font-semibold text-energy-bright">
                {getLocalizedName(hoveredMod, localeStrings)}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] tabular-nums">
              {isWarframe ? (
                <DeltaPill label={t('search.ehp')} value={deltaPreview.ehpDelta} suffix="" />
              ) : (
                <>
                  <DeltaPill
                    label={t('search.dps')}
                    value={deltaPreview.dpsDeltaPercent}
                    suffix="%"
                  />
                  <DeltaPill
                    label={t('search.statusPerSec')}
                    value={deltaPreview.statusPerSecDelta}
                    suffix=""
                  />
                </>
              )}
              <DeltaPill
                label={t('search.cap')}
                value={deltaPreview.capacityDelta}
                suffix=""
                invertColor
              />
            </div>
          </>
        ) : (
          <span className="truncate text-[10px] text-ink-muted">
            {t('search.hoverHint')}
          </span>
        )}
      </div>

      {/* Responsive multi-column card grid */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {compatibleRivens.length === 0 && visibleMods.length === 0 ? (
          <div className="py-8 text-center text-xs text-ink-subtle">
            {t('search.noResults')}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
            {compatibleRivens.length > 0 && (
              <>
                <div className="col-span-full flex items-center justify-between border-b border-accent-riven-strong/25 pb-1 text-[10px] font-bold tracking-wider text-accent-riven uppercase">
                  <span className="flex items-center gap-1">
                    <Sparkles className="h-3 w-3" />
                    {t('riven.compatibleSection')}
                  </span>
                  <span className="font-mono text-accent-riven-strong">{compatibleRivens.length}</span>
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
                {visibleMods.length > 0 && (
                  <div className="col-span-full border-t border-border-subtle/60 pt-1" />
                )}
              </>
            )}

            {visibleMods.map((mod) => (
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
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function DeltaPill({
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
      : 'text-ink-secondary bg-surface border-border-subtle';

  const formatted =
    Math.abs(value) >= 100
      ? `${value > 0 ? '+' : ''}${Math.round(value)}${suffix}`
      : `${value > 0 ? '+' : ''}${value.toFixed(1)}${suffix}`;

  return (
    <span className={`inline-flex h-5 items-center gap-1 rounded border px-1.5 ${color}`}>
      <span className="text-[9px] font-medium uppercase opacity-75">{label}</span>
      <span className="inline-flex items-center gap-0.5 font-bold">
        {isGood && <TrendingUp className="h-2.5 w-2.5" />}
        {isBad && <TrendingDown className="h-2.5 w-2.5" />}
        {formatted}
      </span>
    </span>
  );
}
