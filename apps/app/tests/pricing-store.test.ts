import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MARKET_PRICE_TTL_MS, isPriceEntryStale, type CachedPriceEntry, type PriceSnapshot } from '@wf-builder/engine';
import * as dbMod from '../src/lib/db/database';
import * as adapterMod from '../src/lib/platform/adapter';
import {
  formatRelativeAge,
  mergeLiveResultsIntoCache,
  mergeSnapshotIntoCache,
} from '../src/features/pricing/service';
import { useBuilderStore } from '../src/store/useBuilderStore';

describe('Dexie v2 schema definition', () => {
  it('defines version 2 with ownedItems and priceCache tables alongside v1 tables', () => {
    expect(dbMod.db.verno).toBe(2);
    const tableNames = dbMod.db.tables.map((t) => t.name).sort();
    expect(tableNames).toEqual([
      'builds',
      'bundles',
      'loadouts',
      'ownedItems',
      'priceCache',
      'rivens',
      'settings',
    ]);
    expect(dbMod.db.ownedItems.schema.primKey.name).toBe('key');
    expect(dbMod.db.priceCache.schema.primKey.name).toBe('slug');
  });
});

describe('pricing service helpers', () => {
  it('mergeSnapshotIntoCache preserves fresh live entries and replaces stale live entries', () => {
    const now = 1_700_000_000_000;
    const existing: Record<string, CachedPriceEntry> = {
      fresh_live: {
        slug: 'fresh_live',
        price: 150,
        source: 'live',
        fetchedAt: now - 60_000, // 1 min ago (fresh)
      },
      stale_live: {
        slug: 'stale_live',
        price: 80,
        source: 'live',
        fetchedAt: now - MARKET_PRICE_TTL_MS - 10_000, // stale
      },
      old_snap: {
        slug: 'old_snap',
        price: 40,
        source: 'snapshot',
        fetchedAt: now - 86_400_000,
      },
    };

    const snapshot: PriceSnapshot = {
      schemaVersion: 1,
      platform: 'pc',
      generatedAt: new Date(now).toISOString(),
      prices: {
        fresh_live: { price: 110, sampleCount: 10 },
        stale_live: { price: 95, sampleCount: 8 },
        old_snap: { price: 45, sampleCount: 5 },
        brand_new: { ranks: { '0': 10, '5': 50 } },
      },
    };

    const updated = mergeSnapshotIntoCache(existing, snapshot, now);
    const bySlug = new Map(updated.map((e) => [e.slug, e]));

    expect(bySlug.has('fresh_live')).toBe(false);
    expect(bySlug.get('stale_live')?.price).toBe(95);
    expect(bySlug.get('stale_live')?.source).toBe('snapshot');
    expect(bySlug.get('old_snap')?.price).toBe(45);
    expect(bySlug.get('brand_new')?.ranks).toEqual({ '0': 10, '5': 50 });
  });

  it('mergeLiveResultsIntoCache replaces snapshot ranks with authoritative live ranks and clears empty live orders', () => {
    const now = 1_700_000_000_000;
    const existing: Record<string, CachedPriceEntry> = {
      arcane_energize: {
        slug: 'arcane_energize',
        source: 'snapshot',
        fetchedAt: now - 100_000,
        ranks: { '0': 40, '5': 800 },
        rankSamples: { '0': 5, '5': 5 },
      },
      scarce_mod: {
        slug: 'scarce_mod',
        source: 'snapshot',
        fetchedAt: now - 100_000,
        price: 55,
        sampleCount: 3,
      },
    };

    const updated = mergeLiveResultsIntoCache(
      existing,
      [
        {
          slug: 'arcane_energize',
          ranks: { '5': 875 },
          rankSamples: { '5': 9 },
        },
        {
          slug: 'scarce_mod',
          price: null,
          ranks: null,
          sampleCount: 0,
          fetchedAt: now,
          error: null,
        },
        {
          slug: 'broken_item',
          error: 'rate limited',
        },
      ],
      now,
    );

    expect(updated).toHaveLength(2);
    const arcane = updated.find((e) => e.slug === 'arcane_energize');
    expect(arcane?.source).toBe('live');
    expect(arcane?.ranks).toEqual({ '5': 875 });
    expect(arcane?.rankSamples).toEqual({ '5': 9 });

    const scarce = updated.find((e) => e.slug === 'scarce_mod');
    expect(scarce?.source).toBe('live');
    expect(scarce?.price).toBeUndefined();
    expect(scarce?.ranks).toBeUndefined();
    expect(scarce?.sampleCount).toBe(0);
  });

  it('formats relative ages concisely and checks 6h TTL', () => {
    const now = 10_000_000_000;
    expect(formatRelativeAge(null, now)).toBe('—');
    expect(formatRelativeAge(now - 5_000, now)).toBe('just now');
    expect(formatRelativeAge(now - 5 * 60_000, now)).toBe('5m ago');
    expect(formatRelativeAge(now - 2 * 3_600_000, now)).toBe('2h ago');
    expect(formatRelativeAge(now - 3 * 86_400_000, now)).toBe('3d ago');

    expect(
      isPriceEntryStale({ slug: 'x', source: 'live', fetchedAt: now - MARKET_PRICE_TTL_MS }, now),
    ).toBe(false);
    expect(
      isPriceEntryStale(
        { slug: 'x', source: 'live', fetchedAt: now - MARKET_PRICE_TTL_MS - 1 },
        now,
      ),
    ).toBe(true);
  });
});

describe('useBuilderStore market pricing actions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useBuilderStore.setState({
      marketSlugMap: null,
      marketPrices: {},
      marketOwnedKeys: [],
      marketSnapshotGeneratedAt: null,
      marketIsRefreshing: false,
      marketError: null,
      marketHydrated: false,
    });
  });

  it('toggles ownership optimistically and persists to DB when indexedDB exists', async () => {
    const origIndexedDb = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    const setSpy = vi.spyOn(dbMod, 'setOwnedItemInDb').mockResolvedValue(undefined);

    try {
      await useBuilderStore.getState().toggleMarketOwned('mod:serration');
      expect(useBuilderStore.getState().marketOwnedKeys).toEqual(['mod:serration']);
      expect(setSpy).toHaveBeenCalledWith('mod:serration', true);

      await useBuilderStore.getState().toggleMarketOwned('mod:serration');
      expect(useBuilderStore.getState().marketOwnedKeys).toEqual([]);
      expect(setSpy).toHaveBeenCalledWith('mod:serration', false);
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: origIndexedDb });
    }
  });

  it('hydrates cached DB data without auto-fetching the remote snapshot on startup', async () => {
    const origIndexedDb = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });

    const cachedEntry: CachedPriceEntry = {
      slug: 'saryn_prime_set',
      price: 120,
      source: 'live',
      fetchedAt: Date.now() - 10_000,
    };

    const ownedSpy = vi
      .spyOn(dbMod, 'getAllOwnedKeysFromDb')
      .mockResolvedValue(['warframe:saryn-prime']);
    const cacheSpy = vi
      .spyOn(dbMod, 'getAllCachedPricesFromDb')
      .mockResolvedValue([cachedEntry]);
    const snapshotMock = vi.fn().mockRejectedValue(new Error('Network offline'));
    const adapterSpy = vi.spyOn(adapterMod, 'getPlatformAdapter').mockReturnValue({
      kind: 'web',
      fetchAssetUrl: async (p) => p,
      exportFile: async () => {},
      exportBinaryFile: async () => {},
      importFile: async () => null,
      getAssetCacheStats: async () => ({ fileCount: 0, totalBytes: 0 }),
      clearAssetCache: async () => {},
      prefetchAssetPack: async () => ({ total: 0, downloaded: 0, skipped: 0, failed: 0 }),
      fetchMarketSnapshot: snapshotMock,
      fetchLiveMarketPrices: async () => [],
    });

    try {
      await useBuilderStore.getState().hydrateMarketData();
      const state = useBuilderStore.getState();
      expect(state.marketHydrated).toBe(true);
      expect(state.marketOwnedKeys).toEqual(['warframe:saryn-prime']);
      expect(state.marketPrices.saryn_prime_set?.price).toBe(120);
      expect(state.marketError).toBeNull();
      expect(ownedSpy).toHaveBeenCalledTimes(1);
      expect(cacheSpy).toHaveBeenCalledTimes(1);
      expect(snapshotMock).not.toHaveBeenCalled();
      expect(adapterSpy).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: origIndexedDb });
    }
  });

  it('refreshes stale live prices on Tauri and persists updated entries', async () => {
    const origIndexedDb = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });

    const now = Date.now();
    useBuilderStore.setState({
      marketPrices: {
        fresh_slug: { slug: 'fresh_slug', price: 50, source: 'live', fetchedAt: now - 5_000 },
        stale_slug: {
          slug: 'stale_slug',
          price: 20,
          source: 'live',
          fetchedAt: now - MARKET_PRICE_TTL_MS - 1_000,
        },
      },
    });

    const upsertSpy = vi.spyOn(dbMod, 'upsertCachedPricesInDb').mockResolvedValue(undefined);
    const liveMock = vi.fn().mockResolvedValue([{ slug: 'stale_slug', price: 35, sampleCount: 4 }]);

    vi.spyOn(adapterMod, 'getPlatformAdapter').mockReturnValue({
      kind: 'tauri',
      fetchAssetUrl: async (p) => p,
      exportFile: async () => {},
      exportBinaryFile: async () => {},
      importFile: async () => null,
      getAssetCacheStats: async () => ({ fileCount: 0, totalBytes: 0 }),
      clearAssetCache: async () => {},
      prefetchAssetPack: async () => ({ total: 0, downloaded: 0, skipped: 0, failed: 0 }),
      fetchMarketSnapshot: async () => ({
        schemaVersion: 1,
        platform: 'pc',
        generatedAt: new Date(now).toISOString(),
        prices: {},
      }),
      fetchLiveMarketPrices: liveMock,
    });

    try {
      await useBuilderStore.getState().refreshMarketPrices([
        { slug: 'fresh_slug' },
        { slug: 'stale_slug' },
      ]);
      expect(liveMock).toHaveBeenCalledWith([{ slug: 'stale_slug' }]);
      expect(useBuilderStore.getState().marketPrices.stale_slug?.price).toBe(35);
      expect(useBuilderStore.getState().marketPrices.stale_slug?.source).toBe('live');
      expect(useBuilderStore.getState().marketIsRefreshing).toBe(false);
      expect(upsertSpy).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: origIndexedDb });
    }
  });
});
