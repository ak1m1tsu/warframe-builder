import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildMarketSlugMap,
  computeMedianLowestFive,
  createRateLimiter,
  extractSnapshotPriceFromOrders,
  type CatalogForMarketMap,
  type WfmCatalogItem,
  type WfmOrder,
} from '../src/pipeline/market-sync.js';

function makeOrder(overrides: Partial<WfmOrder> & { platinum: number }): WfmOrder {
  return {
    id: `ord-${Math.random().toString(36).slice(2, 8)}`,
    type: 'sell',
    quantity: 1,
    visible: true,
    user: { status: 'ingame', platform: 'pc' },
    ...overrides,
  };
}

describe('computeMedianLowestFive', () => {
  it('returns null for empty or non-positive/non-finite inputs', () => {
    expect(computeMedianLowestFive([])).toBeNull();
    expect(computeMedianLowestFive([0, -5, Number.NaN, Number.POSITIVE_INFINITY])).toBeNull();
  });

  it('handles 1, 2, 3, 4, 5, and 6+ prices including unsorted inputs', () => {
    expect(computeMedianLowestFive([42])).toBe(42);
    expect(computeMedianLowestFive([20, 10])).toBe(15);
    expect(computeMedianLowestFive([30, 10, 20])).toBe(20);
    expect(computeMedianLowestFive([40, 10, 30, 20])).toBe(25);
    expect(computeMedianLowestFive([50, 10, 40, 20, 30])).toBe(30);
    // Takes only the lowest 5: [10, 12, 15, 18, 20] -> median 15
    expect(computeMedianLowestFive([500, 18, 10, 999, 20, 12, 15])).toBe(15);
  });

  it('rounds .5 up for even sample counts', () => {
    expect(computeMedianLowestFive([1, 2])).toBe(2);
    expect(computeMedianLowestFive([10, 11, 14, 15])).toBe(13);
    expect(computeMedianLowestFive([100, 101])).toBe(101);
  });
});

describe('extractSnapshotPriceFromOrders', () => {
  it('strictly filters to visible ingame sell orders with positive finite platinum', () => {
    const orders: WfmOrder[] = [
      makeOrder({ platinum: 1, type: 'buy' }),
      makeOrder({ platinum: 2, user: { status: 'online' } }),
      makeOrder({ platinum: 3, user: { status: 'offline' } }),
      makeOrder({ platinum: 4, user: undefined }),
      makeOrder({ platinum: 5, visible: false }),
      makeOrder({ platinum: 0 }),
      makeOrder({ platinum: -10 }),
      makeOrder({ platinum: Number.NaN }),
      makeOrder({ platinum: 50 }),
      makeOrder({ platinum: 60 }),
      makeOrder({ platinum: 70 }),
    ];

    expect(extractSnapshotPriceFromOrders(orders, { isRanked: false })).toEqual({
      price: 60,
      sampleCount: 3,
    });
  });

  it('returns null instead of falling back to online or offline orders', () => {
    const orders: WfmOrder[] = [
      makeOrder({ platinum: 25, user: { status: 'online' } }),
      makeOrder({ platinum: 15, user: { status: 'offline' } }),
      makeOrder({ platinum: 10, type: 'buy' }),
    ];

    expect(extractSnapshotPriceFromOrders(orders, { isRanked: false })).toBeNull();
    expect(extractSnapshotPriceFromOrders(orders, { isRanked: true, maxRank: 5 })).toBeNull();
  });

  it('stores rank 0 and maxRank only for ranked items and strips intermediate ranks', () => {
    const orders: WfmOrder[] = [
      makeOrder({ platinum: 10, rank: 0 }),
      makeOrder({ platinum: 12, rank: 0 }),
      makeOrder({ platinum: 14, rank: 0 }),
      makeOrder({ platinum: 20, rank: 1 }),
      makeOrder({ platinum: 30, rank: 3 }),
      makeOrder({ platinum: 45, rank: 4 }),
      makeOrder({ platinum: 80, rank: 5 }),
      makeOrder({ platinum: 90, rank: 5 }),
      makeOrder({ platinum: 100, rank: 5 }),
      // online order at rank 5 must be ignored
      makeOrder({ platinum: 1, rank: 5, user: { status: 'online' } }),
    ];

    expect(extractSnapshotPriceFromOrders(orders, { isRanked: true, maxRank: 5 })).toEqual({
      ranks: { '0': 12, '5': 90 },
      rankSamples: { '0': 3, '5': 3 },
    });
  });

  it('derives maxRank from orders when maxRank is undefined and handles maxRank 0', () => {
    const multiRank: WfmOrder[] = [
      makeOrder({ platinum: 5, rank: 0 }),
      makeOrder({ platinum: 15, rank: 2 }),
      makeOrder({ platinum: 40, rank: 3 }),
    ];
    expect(extractSnapshotPriceFromOrders(multiRank, { isRanked: true })).toEqual({
      ranks: { '0': 5, '3': 40 },
      rankSamples: { '0': 1, '3': 1 },
    });

    const singleRank: WfmOrder[] = [
      makeOrder({ platinum: 25 }),
      makeOrder({ platinum: 35, rank: 0 }),
    ];
    expect(extractSnapshotPriceFromOrders(singleRank, { isRanked: true, maxRank: 0 })).toEqual({
      ranks: { '0': 30 },
      rankSamples: { '0': 2 },
    });
  });

  it('returns null for ranked items when only intermediate ranks have ingame sell orders', () => {
    const orders: WfmOrder[] = [
      makeOrder({ platinum: 25, rank: 2 }),
      makeOrder({ platinum: 30, rank: 4 }),
    ];
    expect(extractSnapshotPriceFromOrders(orders, { isRanked: true, maxRank: 5 })).toBeNull();
  });
});

describe('buildMarketSlugMap', () => {
  it('matches by exact gameRef, prefers set on duplicate gameRef, falls back by name without components/blueprints, and applies exclusions', () => {
    const catalog: CatalogForMarketMap = {
      warframes: [
        { id: 'excalibur', uniqueName: '/Lotus/Powersuits/Excalibur/Excalibur', name: 'Excalibur', isPrime: false },
        { id: 'frost-prime', uniqueName: '/Lotus/Powersuits/Frost/FrostPrime', name: 'Frost Prime', isPrime: true },
        { id: 'nova-prime', uniqueName: '/Lotus/Powersuits/AntiMatter/NovaPrime', name: 'Nova Prime', isPrime: true },
      ],
      weapons: [
        { id: 'kuva-bramma', uniqueName: '/Lotus/Weapons/Grineer/KuvaBramma', name: 'Kuva Bramma', category: 'primary', isAdversary: true },
        { id: 'tenet-arcaplasmor', uniqueName: '/Lotus/Weapons/Corpus/TenetArcaPlasmor', name: 'Tenet Arca Plasmor', category: 'primary' },
        { id: 'coda-hama', uniqueName: '/Lotus/Weapons/Infested/CodaHama', name: 'Coda Hama', category: 'melee' },
        { id: 'exalted-blade', uniqueName: '/Lotus/Weapons/Tenno/ExaltedBlade', name: 'Exalted Blade', category: 'exalted' },
        { id: 'prisma-shade-wp', uniqueName: '/Lotus/Types/Sentinels/SentinelPowersuits/PrismaShade', name: 'Prisma Shade', category: 'primary' },
        { id: 'braton-prime', uniqueName: '/Lotus/Weapons/Tenno/Rifle/BratonPrimeCustom', name: 'Braton Prime', category: 'primary', isPrime: true },
        { id: 'only-part-weapon', uniqueName: '/Lotus/Weapons/Tenno/OnlyPartWeapon', name: 'Only Part Weapon', category: 'primary' },
      ],
      mods: [
        { id: 'serration', uniqueName: '/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod', name: 'Serration', rarity: 'uncommon', maxRank: 10 },
        { id: 'rifle-riven', uniqueName: '/Lotus/Upgrades/Mods/Randomized/RifleRiven', name: 'Rifle Riven Mod', rarity: 'riven', maxRank: 8 },
        { id: 'spring-loaded-blade', uniqueName: '/Lotus/Upgrades/Mods/Custom/SpringLoadedBlade', name: 'Spring-Loaded Blade', rarity: 'rare', maxRank: 5 },
      ],
      arcanes: [
        { id: 'arcane-energize', uniqueName: '/Lotus/Upgrades/CosmeticEnhancers/Utility/EnergyOnPickup', name: 'Arcane Energize', maxRank: 5 },
      ],
    };

    const wfmItems: WfmCatalogItem[] = [
      { id: '1', slug: 'excalibur', gameRef: '/Lotus/Powersuits/Excalibur/Excalibur', tags: ['warframe'], i18n: { en: { name: 'Excalibur' } } },
      { id: '2', slug: 'frost_prime_set', gameRef: '/Lotus/Powersuits/Frost/FrostPrime', tags: ['warframe', 'prime', 'set'], i18n: { en: { name: 'Frost Prime Set' } } },
      // Name fallback: should prefer "Nova Prime Set" over "Nova Prime"
      { id: '3', slug: 'nova_prime', tags: ['warframe', 'prime'], i18n: { en: { name: 'Nova Prime' } } },
      { id: '4', slug: 'nova_prime_set', tags: ['warframe', 'prime', 'set'], i18n: { en: { name: 'Nova Prime Set' } } },
      // Duplicate gameRef: prefer set
      { id: '5', slug: 'prisma_shade', gameRef: '/Lotus/Types/Sentinels/SentinelPowersuits/PrismaShade', tags: ['sentinel'], i18n: { en: { name: 'Prisma Shade' } } },
      { id: '6', slug: 'prisma_shade_set', gameRef: '/Lotus/Types/Sentinels/SentinelPowersuits/PrismaShade', tags: ['sentinel', 'set'], i18n: { en: { name: 'Prisma Shade Set' } } },
      // Weapon name fallback
      { id: '7', slug: 'braton_prime_set', tags: ['weapon', 'prime', 'set'], i18n: { en: { name: 'Braton Prime Set' } } },
      // Components & blueprints MUST be excluded from name fallback
      { id: '8', slug: 'only_part_weapon_comp', tags: ['weapon', 'component'], i18n: { en: { name: 'Only Part Weapon' } } },
      { id: '9', slug: 'only_part_weapon_bp', tags: ['weapon', 'blueprint'], i18n: { en: { name: 'Only Part Weapon' } } },
      // Excluded catalog weapons exist in WFM but must still be omitted
      { id: '10', slug: 'kuva_bramma', gameRef: '/Lotus/Weapons/Grineer/KuvaBramma', tags: ['weapon'], i18n: { en: { name: 'Kuva Bramma' } } },
      { id: '11', slug: 'tenet_arca_plasmor', gameRef: '/Lotus/Weapons/Corpus/TenetArcaPlasmor', tags: ['weapon'], i18n: { en: { name: 'Tenet Arca Plasmor' } } },
      { id: '12', slug: 'coda_hama', gameRef: '/Lotus/Weapons/Infested/CodaHama', tags: ['weapon'], i18n: { en: { name: 'Coda Hama' } } },
      { id: '13', slug: 'exalted_blade', gameRef: '/Lotus/Weapons/Tenno/ExaltedBlade', tags: ['weapon'], i18n: { en: { name: 'Exalted Blade' } } },
      // Mods & Arcanes
      { id: '14', slug: 'serration', gameRef: '/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod', tags: ['mod'], i18n: { en: { name: 'Serration' } } },
      { id: '15', slug: 'rifle_riven_mod', gameRef: '/Lotus/Upgrades/Mods/Randomized/RifleRiven', tags: ['mod', 'riven_mod'], i18n: { en: { name: 'Rifle Riven Mod' } } },
      { id: '16', slug: 'spring_loaded_blade', tags: ['mod'], i18n: { en: { name: 'Spring Loaded Blade' } } },
      { id: '17', slug: 'arcane_energize', gameRef: '/Lotus/Upgrades/CosmeticEnhancers/Utility/EnergyOnPickup', tags: ['arcane_enhancement'], i18n: { en: { name: 'Arcane Energize' } } },
    ];

    const map = buildMarketSlugMap(catalog, wfmItems, '2026-12-24T00:00:00.000Z');
    expect(map).toEqual({
      schemaVersion: 1,
      updatedAt: '2026-12-24T00:00:00.000Z',
      warframes: {
        'frost-prime': 'frost_prime_set',
        'nova-prime': 'nova_prime_set',
      },
      weapons: {
        'braton-prime': 'braton_prime_set',
        'prisma-shade-wp': 'prisma_shade_set',
      },
      mods: {
        serration: 'serration',
        'spring-loaded-blade': 'spring_loaded_blade',
      },
      arcanes: {
        'arcane-energize': 'arcane_energize',
      },
    });
  });
});

describe('createRateLimiter', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('defaults to 3 req/s with 350ms minimum interval and spaces sequential/concurrent calls', async () => {
    vi.useFakeTimers();
    const limiter = createRateLimiter();
    expect(limiter.minIntervalMs).toBe(350);

    const timestamps: number[] = [];
    const p1 = limiter.wait().then(() => timestamps.push(Date.now()));
    const p2 = limiter.wait().then(() => timestamps.push(Date.now()));
    const p3 = limiter.wait().then(() => timestamps.push(Date.now()));

    await vi.advanceTimersByTimeAsync(0);
    expect(timestamps).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(349);
    expect(timestamps).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(timestamps).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(350);
    expect(timestamps).toHaveLength(3);

    await Promise.all([p1, p2, p3]);
    expect(timestamps[1]! - timestamps[0]!).toBeGreaterThanOrEqual(350);
    expect(timestamps[2]! - timestamps[1]!).toBeGreaterThanOrEqual(350);
  });

  it('rejects non-positive rate limits', () => {
    expect(() => createRateLimiter(0)).toThrow();
    expect(() => createRateLimiter(-2)).toThrow();
  });
});
