import type { Arcane, Build, Item, Loadout, Mod, Riven } from '@wf-builder/data';

export const MARKET_PRICE_TTL_MS = 6 * 60 * 60 * 1000;
export const WFM_ITEM_BASE_URL = 'https://warframe.market/items/';

export type MarketItemKind = 'warframe' | 'weapon' | 'mod' | 'arcane';
export type PriceStatus = 'priced' | 'no_data' | 'untradeable';

export interface MarketSlugMap {
  schemaVersion: 1;
  updatedAt: string;
  warframes: Record<string, string>;
  weapons: Record<string, string>;
  mods: Record<string, string>;
  arcanes: Record<string, string>;
}

export interface PriceSnapshotEntry {
  price?: number;
  sampleCount?: number;
  ranks?: Record<string, number>;
  rankSamples?: Record<string, number>;
}

export interface PriceSnapshot {
  schemaVersion: 1;
  platform: 'pc';
  generatedAt: string;
  prices: Record<string, PriceSnapshotEntry>;
}

export interface CachedPriceEntry extends PriceSnapshotEntry {
  slug: string;
  source: 'snapshot' | 'live';
  fetchedAt: number;
}

export type PricedLineItemRole =
  | 'frame'
  | 'weapon'
  | 'aura'
  | 'stance'
  | 'exilus'
  | 'mod'
  | 'arcane'
  | 'riven';

export interface PricedLineItem {
  key: string;
  itemKind: MarketItemKind;
  itemId: string;
  name: string;
  slug: string | null;
  wfmUrl: string | null;
  targetRank?: number;
  usedRank?: number;
  isFallbackRank: boolean;
  status: PriceStatus;
  price: number | null;
  sampleCount: number;
  owned: boolean;
  source?: 'snapshot' | 'live';
  fetchedAt?: number;
  role: PricedLineItemRole;
}

export interface BuildPriceSummary {
  items: PricedLineItem[];
  fullValue: number;
  remainingCost: number;
  unpricedCount: number;
  ownedCount: number;
  hasFallbackRank: boolean;
  oldestFetchedAt: number | null;
}

export interface LoadoutBuildPriceBreakdown {
  buildId: string;
  itemName: string;
  itemCategory: string;
  fullValue: number;
  remainingCost: number;
  unpricedCount: number;
}

export interface LoadoutPriceSummary extends BuildPriceSummary {
  buildBreakdown: LoadoutBuildPriceBreakdown[];
  dedupedCount: number;
}

export function makeOwnershipKey(kind: MarketItemKind, itemId: string): string {
  return `${kind}:${itemId}`;
}

export function getWfmItemUrl(slug: string): string {
  return `${WFM_ITEM_BASE_URL}${slug}`;
}

const ADVERSARY_NAME_RE = /^(Kuva|Tenet|Coda)\s/i;

export function isItemExplicitlyUntradeable(item: {
  category?: string;
  isPrime?: boolean;
  isAdversary?: boolean;
  name: string;
  rarity?: string;
}): boolean {
  if (item.rarity === 'riven') return true;
  if (item.category === 'warframe' && item.rarity === undefined && !item.isPrime) return true;
  if (item.category === 'exalted') return true;
  if (item.isAdversary) return true;
  if (ADVERSARY_NAME_RE.test(item.name)) return true;
  return false;
}

export function resolveMarketSlug(
  slugMap: MarketSlugMap | null,
  kind: MarketItemKind,
  itemId: string,
): string | null {
  if (!slugMap) return null;
  const bucket =
    kind === 'warframe'
      ? slugMap.warframes
      : kind === 'weapon'
        ? slugMap.weapons
        : kind === 'mod'
          ? slugMap.mods
          : slugMap.arcanes;
  const slug = bucket[itemId];
  return slug && slug.length > 0 ? slug : null;
}

export function resolveRankPrice(
  entry: PriceSnapshotEntry | undefined,
  targetRank?: number,
): {
  price: number | null;
  sampleCount: number;
  usedRank?: number;
  isFallbackRank: boolean;
} {
  if (!entry) {
    return { price: null, sampleCount: 0, isFallbackRank: false };
  }

  const ranks = entry.ranks;
  const rankSamples = entry.rankSamples;

  if (targetRank !== undefined && ranks) {
    const exactKey = String(targetRank);
    const exactPrice = ranks[exactKey];
    if (exactPrice !== undefined && Number.isFinite(exactPrice)) {
      return {
        price: exactPrice,
        sampleCount: rankSamples?.[exactKey] ?? 1,
        usedRank: targetRank,
        isFallbackRank: false,
      };
    }

    let bestRank: number | undefined;
    let bestDist = Infinity;
    let bestPrice: number | undefined;
    for (const [rankKey, rankPrice] of Object.entries(ranks)) {
      if (!Number.isFinite(rankPrice)) continue;
      const numericRank = Number(rankKey);
      if (!Number.isFinite(numericRank)) continue;
      const dist = Math.abs(numericRank - targetRank);
      if (
        dist < bestDist ||
        (dist === bestDist && bestRank !== undefined && numericRank < bestRank)
      ) {
        bestDist = dist;
        bestRank = numericRank;
        bestPrice = rankPrice;
      }
    }

    if (bestRank !== undefined && bestPrice !== undefined) {
      const chosenKey = String(bestRank);
      return {
        price: bestPrice,
        sampleCount: rankSamples?.[chosenKey] ?? 1,
        usedRank: bestRank,
        isFallbackRank: true,
      };
    }
  }

  if (entry.price !== undefined && Number.isFinite(entry.price)) {
    return {
      price: entry.price,
      sampleCount: entry.sampleCount ?? 1,
      isFallbackRank: false,
    };
  }

  if (targetRank === undefined && ranks) {
    const r0Price = ranks['0'];
    if (r0Price !== undefined && Number.isFinite(r0Price)) {
      return {
        price: r0Price,
        sampleCount: rankSamples?.['0'] ?? 1,
        usedRank: 0,
        isFallbackRank: true,
      };
    }
  }

  return { price: null, sampleCount: 0, isFallbackRank: false };
}

export function isPriceEntryStale(
  entry: CachedPriceEntry | undefined,
  nowMs: number = Date.now(),
  ttlMs: number = MARKET_PRICE_TTL_MS,
): boolean {
  if (!entry) return true;
  if (entry.source !== 'live') return true;
  return nowMs - entry.fetchedAt > ttlMs;
}

function summarizeLineItems(items: PricedLineItem[]): BuildPriceSummary {
  let fullValue = 0;
  let remainingCost = 0;
  let unpricedCount = 0;
  let ownedCount = 0;
  let hasFallbackRank = false;
  let oldestFetchedAt: number | null = null;

  for (const item of items) {
    if (item.status === 'priced' && item.price !== null) {
      fullValue += item.price;
      if (!item.owned) {
        remainingCost += item.price;
      }
    } else if (item.status === 'no_data') {
      unpricedCount += 1;
    }

    if (item.owned && item.status !== 'untradeable') {
      ownedCount += 1;
    }

    if (item.isFallbackRank) {
      hasFallbackRank = true;
    }

    if (item.fetchedAt !== undefined) {
      if (oldestFetchedAt === null || item.fetchedAt < oldestFetchedAt) {
        oldestFetchedAt = item.fetchedAt;
      }
    }
  }

  return {
    items,
    fullValue,
    remainingCost,
    unpricedCount,
    ownedCount,
    hasFallbackRank,
    oldestFetchedAt,
  };
}

function createPricedLineItem(params: {
  itemKind: MarketItemKind;
  itemId: string;
  name: string;
  role: PricedLineItemRole;
  targetRank?: number;
  untradeable: boolean;
  slugMap: MarketSlugMap | null;
  priceMap: Record<string, CachedPriceEntry>;
  ownedKeys: ReadonlySet<string>;
}): PricedLineItem {
  const key = makeOwnershipKey(params.itemKind, params.itemId);
  const owned = params.ownedKeys.has(key);

  if (params.untradeable) {
    return {
      key,
      itemKind: params.itemKind,
      itemId: params.itemId,
      name: params.name,
      slug: null,
      wfmUrl: null,
      targetRank: params.targetRank,
      isFallbackRank: false,
      status: 'untradeable',
      price: null,
      sampleCount: 0,
      owned,
      role: params.role,
    };
  }

  const slug = resolveMarketSlug(params.slugMap, params.itemKind, params.itemId);
  if (!slug) {
    return {
      key,
      itemKind: params.itemKind,
      itemId: params.itemId,
      name: params.name,
      slug: null,
      wfmUrl: null,
      targetRank: params.targetRank,
      isFallbackRank: false,
      status: 'no_data',
      price: null,
      sampleCount: 0,
      owned,
      role: params.role,
    };
  }

  const entry = params.priceMap[slug];
  const resolved = resolveRankPrice(entry, params.targetRank);
  const wfmUrl = getWfmItemUrl(slug);

  if (resolved.price === null) {
    return {
      key,
      itemKind: params.itemKind,
      itemId: params.itemId,
      name: params.name,
      slug,
      wfmUrl,
      targetRank: params.targetRank,
      usedRank: resolved.usedRank,
      isFallbackRank: resolved.isFallbackRank,
      status: 'no_data',
      price: null,
      sampleCount: 0,
      owned,
      source: entry?.source,
      fetchedAt: entry?.fetchedAt,
      role: params.role,
    };
  }

  return {
    key,
    itemKind: params.itemKind,
    itemId: params.itemId,
    name: params.name,
    slug,
    wfmUrl,
    targetRank: params.targetRank,
    usedRank: resolved.usedRank,
    isFallbackRank: resolved.isFallbackRank,
    status: 'priced',
    price: resolved.price,
    sampleCount: resolved.sampleCount,
    owned,
    source: entry?.source,
    fetchedAt: entry?.fetchedAt,
    role: params.role,
  };
}

function slotRoleForModSlot(kind: Build['slots'][number]['kind']): PricedLineItemRole {
  if (kind === 'aura') return 'aura';
  if (kind === 'stance') return 'stance';
  if (kind === 'exilus') return 'exilus';
  return 'mod';
}

export interface PriceBuildInput {
  build: Build;
  item: Item | undefined;
  modsById: Record<string, Mod>;
  arcanesById: Record<string, Arcane>;
  rivensById?: Record<string, Riven>;
  slugMap: MarketSlugMap | null;
  priceMap: Record<string, CachedPriceEntry>;
  ownedKeys: ReadonlySet<string>;
}

export function priceBuild(input: PriceBuildInput): BuildPriceSummary {
  const { build, item, modsById, arcanesById, rivensById, slugMap, priceMap, ownedKeys } =
    input;
  const items: PricedLineItem[] = [];

  // 1. Item itself (Warframe or Weapon). Incarnon Genesis adapters are intentionally never priced.
  if (item) {
    const itemKind: MarketItemKind = item.category === 'warframe' ? 'warframe' : 'weapon';
    const role: PricedLineItemRole = item.category === 'warframe' ? 'frame' : 'weapon';
    items.push(
      createPricedLineItem({
        itemKind,
        itemId: item.id,
        name: item.name,
        role,
        untradeable: isItemExplicitlyUntradeable(item),
        slugMap,
        priceMap,
        ownedKeys,
      }),
    );
  }

  // 2. Equipped mod & riven slots
  for (const slot of build.slots) {
    if (slot.rivenId) {
      const riven = rivensById?.[slot.rivenId];
      items.push(
        createPricedLineItem({
          itemKind: 'mod',
          itemId: slot.rivenId,
          name: riven?.name ?? 'Riven Mod',
          role: 'riven',
          targetRank: slot.modRank ?? riven?.rank,
          untradeable: true,
          slugMap,
          priceMap,
          ownedKeys,
        }),
      );
      continue;
    }

    if (!slot.modId) continue;
    const mod = modsById[slot.modId];
    const targetRank = slot.modRank ?? mod?.maxRank;
    items.push(
      createPricedLineItem({
        itemKind: 'mod',
        itemId: slot.modId,
        name: mod?.name ?? slot.modId,
        role: slotRoleForModSlot(slot.kind),
        targetRank,
        untradeable: mod ? mod.rarity === 'riven' : false,
        slugMap,
        priceMap,
        ownedKeys,
      }),
    );
  }

  // 3. Equipped arcane slots
  for (const slot of build.arcanes) {
    if (!slot.arcaneId) continue;
    const arcane = arcanesById[slot.arcaneId];
    const targetRank = slot.rank ?? arcane?.maxRank;
    items.push(
      createPricedLineItem({
        itemKind: 'arcane',
        itemId: slot.arcaneId,
        name: arcane?.name ?? slot.arcaneId,
        role: 'arcane',
        targetRank,
        untradeable: false,
        slugMap,
        priceMap,
        ownedKeys,
      }),
    );
  }

  return summarizeLineItems(items);
}

export interface PriceLoadoutInput {
  loadout: Loadout;
  buildsById: Record<string, Build>;
  itemsById: Record<string, Item>;
  modsById: Record<string, Mod>;
  arcanesById: Record<string, Arcane>;
  rivensById?: Record<string, Riven>;
  slugMap: MarketSlugMap | null;
  priceMap: Record<string, CachedPriceEntry>;
  ownedKeys: ReadonlySet<string>;
}

export function priceLoadout(input: PriceLoadoutInput): LoadoutPriceSummary {
  const {
    loadout,
    buildsById,
    itemsById,
    modsById,
    arcanesById,
    rivensById,
    slugMap,
    priceMap,
    ownedKeys,
  } = input;

  const buildIds: string[] = [];
  if (loadout.warframeBuildId) buildIds.push(loadout.warframeBuildId);
  if (loadout.primaryBuildId) buildIds.push(loadout.primaryBuildId);
  if (loadout.secondaryBuildId) buildIds.push(loadout.secondaryBuildId);
  if (loadout.meleeBuildId) buildIds.push(loadout.meleeBuildId);
  if (loadout.exaltedBuildIds) {
    for (const exaltedId of Object.values(loadout.exaltedBuildIds)) {
      if (exaltedId) buildIds.push(exaltedId);
    }
  }

  const buildBreakdown: LoadoutBuildPriceBreakdown[] = [];
  const dedupedItems: PricedLineItem[] = [];
  const modOrArcaneIndexByKey = new Map<string, number>();
  let dedupedCount = 0;

  for (const buildId of buildIds) {
    const build = buildsById[buildId];
    if (!build) continue;
    const item = itemsById[build.itemId];
    const buildSummary = priceBuild({
      build,
      item,
      modsById,
      arcanesById,
      rivensById,
      slugMap,
      priceMap,
      ownedKeys,
    });

    buildBreakdown.push({
      buildId,
      itemName: item?.name ?? build.name,
      itemCategory: item?.category ?? build.itemCategory,
      fullValue: buildSummary.fullValue,
      remainingCost: buildSummary.remainingCost,
      unpricedCount: buildSummary.unpricedCount,
    });

    for (const line of buildSummary.items) {
      const isDeduplicable =
        (line.itemKind === 'mod' && line.role !== 'riven') ||
        line.itemKind === 'arcane';

      if (!isDeduplicable) {
        dedupedItems.push(line);
        continue;
      }

      const existingIdx = modOrArcaneIndexByKey.get(line.key);
      if (existingIdx === undefined) {
        modOrArcaneIndexByKey.set(line.key, dedupedItems.length);
        dedupedItems.push(line);
        continue;
      }

      dedupedCount += 1;
      const existing = dedupedItems[existingIdx]!;
      const existingRank = existing.targetRank;
      const nextRank = line.targetRank;
      const highestRank =
        existingRank === undefined
          ? nextRank
          : nextRank === undefined
            ? existingRank
            : Math.max(existingRank, nextRank);

      if (highestRank !== existingRank) {
        const mod = line.itemKind === 'mod' ? modsById[line.itemId] : undefined;
        dedupedItems[existingIdx] = createPricedLineItem({
          itemKind: line.itemKind,
          itemId: line.itemId,
          name: line.name,
          role: existing.role,
          targetRank: highestRank,
          untradeable: mod ? mod.rarity === 'riven' : line.status === 'untradeable',
          slugMap,
          priceMap,
          ownedKeys,
        });
      }
    }
  }

  return {
    ...summarizeLineItems(dedupedItems),
    buildBreakdown,
    dedupedCount,
  };
}
