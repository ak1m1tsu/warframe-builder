import { useEffect, useMemo, useRef } from 'react';
import type { Arcane, Build, Item, Loadout, Mod, Riven } from '@wf-builder/data';
import {
  getWfmItemUrl,
  priceBuild,
  priceLoadout,
  resolveMarketSlug,
  resolveRankPrice,
  type BuildPriceSummary,
  type LoadoutPriceSummary,
  type PriceStatus,
} from '@wf-builder/engine';
import { isTauriRuntime } from '../../lib/platform/adapter';
import { useBuilderStore } from '../../store/useBuilderStore';
import { collectBuildMarketRequests, formatRelativeAge } from './service';

export { formatRelativeAge, isTauriRuntime };

export function useHydrateMarketData(): void {
  const hydrateMarketData = useBuilderStore((s) => s.hydrateMarketData);
  useEffect(() => {
    void hydrateMarketData();
  }, [hydrateMarketData]);
}

function buildLookupMaps(
  mods: Mod[] | undefined,
  arcanes: Arcane[] | undefined,
  rivens: Riven[],
) {
  const modsById: Record<string, Mod> = {};
  if (mods) {
    for (const mod of mods) modsById[mod.id] = mod;
  }
  const arcanesById: Record<string, Arcane> = {};
  if (arcanes) {
    for (const arcane of arcanes) arcanesById[arcane.id] = arcane;
  }
  const rivensById: Record<string, Riven> = {};
  for (const riven of rivens) rivensById[riven.id] = riven;
  return { modsById, arcanesById, rivensById };
}

const EMPTY_BUILD_SUMMARY: BuildPriceSummary = {
  items: [],
  fullValue: 0,
  remainingCost: 0,
  unpricedCount: 0,
  ownedCount: 0,
  hasFallbackRank: false,
  oldestFetchedAt: null,
};

const EMPTY_LOADOUT_SUMMARY: LoadoutPriceSummary = {
  ...EMPTY_BUILD_SUMMARY,
  buildBreakdown: [],
  dedupedCount: 0,
};

export function useBuildPriceSummary(
  build: Build | null | undefined,
  item: Item | undefined,
  options?: { autoRefresh?: boolean },
): BuildPriceSummary {
  const catalog = useBuilderStore((s) => s.catalog);
  const rivens = useBuilderStore((s) => s.rivens);
  const marketSlugMap = useBuilderStore((s) => s.marketSlugMap);
  const marketPrices = useBuilderStore((s) => s.marketPrices);
  const marketOwnedKeys = useBuilderStore((s) => s.marketOwnedKeys);
  const marketHydrated = useBuilderStore((s) => s.marketHydrated);
  const refreshMarketPrices = useBuilderStore((s) => s.refreshMarketPrices);

  const ownedKeysSet = useMemo(() => new Set(marketOwnedKeys), [marketOwnedKeys]);
  const { modsById, arcanesById, rivensById } = useMemo(
    () => buildLookupMaps(catalog?.mods, catalog?.arcanes, rivens),
    [catalog?.mods, catalog?.arcanes, rivens],
  );

  const summary = useMemo(() => {
    if (!build) return EMPTY_BUILD_SUMMARY;
    return priceBuild({
      build,
      item,
      modsById,
      arcanesById,
      rivensById,
      slugMap: marketSlugMap,
      priceMap: marketPrices,
      ownedKeys: ownedKeysSet,
    });
  }, [build, item, modsById, arcanesById, rivensById, marketSlugMap, marketPrices, ownedKeysSet]);

  const lastAutoRefreshKeyRef = useRef<string | null>(null);
  const autoRefresh = options?.autoRefresh ?? false;

  useEffect(() => {
    if (!autoRefresh || !isTauriRuntime() || !marketHydrated || !build || !marketSlugMap) {
      return;
    }
    const requests = collectBuildMarketRequests(
      build,
      item,
      modsById,
      arcanesById,
      marketSlugMap,
    );
    if (requests.length === 0) return;

    const reqKey = `${build.id}:${requests
      .map((r) => `${r.slug}@${r.targetRank ?? ''}`)
      .sort()
      .join('|')}`;
    if (lastAutoRefreshKeyRef.current === reqKey) return;
    lastAutoRefreshKeyRef.current = reqKey;

    void refreshMarketPrices(requests);
  }, [
    autoRefresh,
    marketHydrated,
    build,
    item,
    modsById,
    arcanesById,
    marketSlugMap,
    refreshMarketPrices,
  ]);

  return summary;
}

export function useLoadoutPriceSummary(
  loadout: Loadout | null | undefined,
  buildsById: Record<string, Build>,
  itemsById: Record<string, Item>,
): LoadoutPriceSummary {
  const catalog = useBuilderStore((s) => s.catalog);
  const rivens = useBuilderStore((s) => s.rivens);
  const marketSlugMap = useBuilderStore((s) => s.marketSlugMap);
  const marketPrices = useBuilderStore((s) => s.marketPrices);
  const marketOwnedKeys = useBuilderStore((s) => s.marketOwnedKeys);

  const ownedKeysSet = useMemo(() => new Set(marketOwnedKeys), [marketOwnedKeys]);
  const { modsById, arcanesById, rivensById } = useMemo(
    () => buildLookupMaps(catalog?.mods, catalog?.arcanes, rivens),
    [catalog?.mods, catalog?.arcanes, rivens],
  );

  return useMemo(() => {
    if (!loadout) return EMPTY_LOADOUT_SUMMARY;
    return priceLoadout({
      loadout,
      buildsById,
      itemsById,
      modsById,
      arcanesById,
      rivensById,
      slugMap: marketSlugMap,
      priceMap: marketPrices,
      ownedKeys: ownedKeysSet,
    });
  }, [
    loadout,
    buildsById,
    itemsById,
    modsById,
    arcanesById,
    rivensById,
    marketSlugMap,
    marketPrices,
    ownedKeysSet,
  ]);
}

export function useSlotPriceBadge(
  kind: 'mod' | 'arcane',
  itemId: string | undefined,
  targetRank: number | undefined,
): {
  price: number | null;
  status: PriceStatus;
  isFallbackRank: boolean;
  usedRank?: number;
  wfmUrl: string | null;
} {
  const catalog = useBuilderStore((s) => s.catalog);
  const marketSlugMap = useBuilderStore((s) => s.marketSlugMap);
  const marketPrices = useBuilderStore((s) => s.marketPrices);

  return useMemo(() => {
    if (!itemId) {
      return { price: null, status: 'no_data', isFallbackRank: false, wfmUrl: null };
    }

    if (kind === 'mod') {
      const mod = catalog?.mods.find((m) => m.id === itemId);
      if (mod?.rarity === 'riven') {
        return { price: null, status: 'untradeable', isFallbackRank: false, wfmUrl: null };
      }
    }

    if (!marketSlugMap) {
      return { price: null, status: 'no_data', isFallbackRank: false, wfmUrl: null };
    }

    const slug = resolveMarketSlug(marketSlugMap, kind, itemId);
    if (!slug) {
      return { price: null, status: 'untradeable', isFallbackRank: false, wfmUrl: null };
    }

    const wfmUrl = getWfmItemUrl(slug);
    const entry = marketPrices[slug];
    const resolved = resolveRankPrice(entry, targetRank);

    if (resolved.price === null) {
      return {
        price: null,
        status: 'no_data',
        isFallbackRank: resolved.isFallbackRank,
        usedRank: resolved.usedRank,
        wfmUrl,
      };
    }

    return {
      price: resolved.price,
      status: 'priced',
      isFallbackRank: resolved.isFallbackRank,
      usedRank: resolved.usedRank,
      wfmUrl,
    };
  }, [catalog?.mods, kind, itemId, targetRank, marketSlugMap, marketPrices]);
}
