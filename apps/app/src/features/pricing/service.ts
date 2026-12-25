/// <reference types="vite/client" />
import type { Arcane, Build, Item, Mod } from '@wf-builder/data';
import {
  isItemExplicitlyUntradeable,
  isPriceEntryStale,
  resolveMarketSlug,
  type CachedPriceEntry,
  type MarketSlugMap,
  type PriceSnapshot,
} from '@wf-builder/engine';
import {
  getPlatformAdapter,
  type LivePriceRequest,
  type LivePriceResult,
} from '../../lib/platform/adapter';
import { t } from '../../i18n';

export const DEFAULT_PRICES_SNAPSHOT_URL =
  'https://raw.githubusercontent.com/ak1m1tsu/warframe-builder/prices/prices.json';

type SlugMapLoader = () => Promise<{ default?: unknown }>;

const marketSlugGlob = import.meta.glob(
  '../../../../../packages/data/snapshot/market-slugs.json',
) as Record<string, SlugMapLoader>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidMarketSlugMap(raw: unknown): raw is MarketSlugMap {
  if (!isRecord(raw)) return false;
  return (
    raw.schemaVersion === 1 &&
    isRecord(raw.warframes) &&
    isRecord(raw.weapons) &&
    isRecord(raw.mods) &&
    isRecord(raw.arcanes)
  );
}

export async function loadMarketSlugMap(): Promise<MarketSlugMap | null> {
  try {
    const loaders = Object.values(marketSlugGlob);
    const loader = loaders[0];
    if (!loader) return null;
    const mod = await loader();
    const raw = mod?.default ?? mod;
    return isValidMarketSlugMap(raw) ? raw : null;
  } catch {
    return null;
  }
}

export async function loadPriceSnapshot(
  url: string = DEFAULT_PRICES_SNAPSHOT_URL,
): Promise<PriceSnapshot | null> {
  try {
    return await getPlatformAdapter().fetchMarketSnapshot(url);
  } catch {
    return null;
  }
}

export function mergeSnapshotIntoCache(
  existing: Record<string, CachedPriceEntry>,
  snapshot: PriceSnapshot,
  nowMs: number = Date.now(),
): CachedPriceEntry[] {
  const parsedTime = Date.parse(snapshot.generatedAt);
  const snapshotFetchedAt = Number.isFinite(parsedTime) ? parsedTime : nowMs;
  const updated: CachedPriceEntry[] = [];

  for (const [slug, snapEntry] of Object.entries(snapshot.prices)) {
    const current = existing[slug];
    if (current && current.source === 'live' && !isPriceEntryStale(current, nowMs)) {
      continue;
    }
    updated.push({
      slug,
      source: 'snapshot',
      fetchedAt: snapshotFetchedAt,
      price: snapEntry.price,
      sampleCount: snapEntry.sampleCount,
      ranks: snapEntry.ranks ? { ...snapEntry.ranks } : undefined,
      rankSamples: snapEntry.rankSamples ? { ...snapEntry.rankSamples } : undefined,
    });
  }

  return updated;
}

export function mergeLiveResultsIntoCache(
  existing: Record<string, CachedPriceEntry>,
  results: LivePriceResult[],
  nowMs: number = Date.now(),
): CachedPriceEntry[] {
  const bySlug = new Map<string, CachedPriceEntry>();

  for (const result of results) {
    if (result.error || !result.slug) continue;
    const base = bySlug.get(result.slug) ?? existing[result.slug];

    const hasLiveRanks =
      result.ranks !== undefined &&
      result.ranks !== null &&
      Object.keys(result.ranks).length > 0;
    const hasLiveFlat =
      result.price !== undefined && result.price !== null && result.price > 0;

    if (!hasLiveRanks && !hasLiveFlat) {
      bySlug.set(result.slug, {
        slug: result.slug,
        source: 'live',
        fetchedAt: result.fetchedAt ?? nowMs,
        sampleCount: 0,
      });
      continue;
    }

    const ranks = hasLiveRanks
      ? { ...(result.ranks ?? {}) }
      : base?.ranks
        ? { ...base.ranks }
        : undefined;
    const rankSamples = hasLiveRanks
      ? result.rankSamples
        ? { ...result.rankSamples }
        : undefined
      : base?.rankSamples
        ? { ...base.rankSamples }
        : undefined;

    bySlug.set(result.slug, {
      slug: result.slug,
      source: 'live',
      fetchedAt: result.fetchedAt ?? nowMs,
      price: hasLiveFlat ? result.price ?? undefined : undefined,
      sampleCount: result.sampleCount ?? base?.sampleCount ?? 0,
      ranks,
      rankSamples,
    });
  }

  return Array.from(bySlug.values());
}

export function formatRelativeAge(
  timestampMs: number | null | undefined,
  nowMs: number = Date.now(),
): string {
  if (timestampMs === null || timestampMs === undefined || !Number.isFinite(timestampMs)) {
    return '—';
  }
  const diffMs = Math.max(0, nowMs - timestampMs);
  if (diffMs < 60_000) return t('price.age.justNow');
  if (diffMs < 3_600_000) return t('price.age.m', { n: Math.floor(diffMs / 60_000) });
  if (diffMs < 86_400_000) return t('price.age.h', { n: Math.floor(diffMs / 3_600_000) });
  return t('price.age.d', { n: Math.floor(diffMs / 86_400_000) });
}

export function collectBuildMarketRequests(
  build: Build | null | undefined,
  item: Item | undefined,
  modsById: Record<string, Mod>,
  arcanesById: Record<string, Arcane>,
  slugMap: MarketSlugMap | null,
): LivePriceRequest[] {
  if (!build || !slugMap) return [];

  const seen = new Set<string>();
  const requests: LivePriceRequest[] = [];

  const pushRequest = (slug: string | null, targetRank?: number) => {
    if (!slug) return;
    const dedupeKey = `${slug}:${targetRank ?? ''}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    requests.push(targetRank === undefined ? { slug } : { slug, targetRank });
  };

  if (item && !isItemExplicitlyUntradeable(item)) {
    const kind = item.category === 'warframe' ? 'warframe' : 'weapon';
    pushRequest(resolveMarketSlug(slugMap, kind, item.id));
  }

  for (const slot of build.slots) {
    if (slot.rivenId || !slot.modId) continue;
    const mod = modsById[slot.modId];
    if (mod?.rarity === 'riven') continue;
    const targetRank = slot.modRank ?? mod?.maxRank;
    pushRequest(resolveMarketSlug(slugMap, 'mod', slot.modId), targetRank);
  }

  for (const slot of build.arcanes) {
    if (!slot.arcaneId) continue;
    const arcane = arcanesById[slot.arcaneId];
    const targetRank = slot.rank ?? arcane?.maxRank;
    pushRequest(resolveMarketSlug(slugMap, 'arcane', slot.arcaneId), targetRank);
  }

  return requests;
}
