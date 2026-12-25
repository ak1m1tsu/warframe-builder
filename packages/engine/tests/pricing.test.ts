import { describe, expect, it } from 'vitest';
import type {
  Arcane,
  Build,
  Item,
  Loadout,
  Mod,
  Riven,
  WarframeItem,
  WeaponItem,
} from '@wf-builder/data';
import {
  MARKET_PRICE_TTL_MS,
  WFM_ITEM_BASE_URL,
  getWfmItemUrl,
  isItemExplicitlyUntradeable,
  isPriceEntryStale,
  makeOwnershipKey,
  priceBuild,
  priceLoadout,
  resolveMarketSlug,
  resolveRankPrice,
  type CachedPriceEntry,
  type MarketSlugMap,
} from '../src/pricing/pricing.js';

const baseGunCo = {
  directScaling: 'additive' as const,
  radialAffected: false,
  source: 'test',
};

const baseAttack = {
  id: 'normal',
  name: 'Auto',
  modeGroup: 'normal' as const,
  damage: { impact: 10, puncture: 10, slash: 10 },
  critChance: 0.2,
  critMultiplier: 2,
  statusChance: 0.2,
  multishot: 1,
  fireRate: 5,
  triggerType: 'auto',
};

const sarynPrime: WarframeItem = {
  id: 'saryn-prime',
  uniqueName: '/Lotus/Powersuits/Saryn/SarynPrime',
  name: 'Saryn Prime',
  category: 'warframe',
  subCategory: 'Warframe',
  masteryReq: 0,
  maxRank: 30,
  polarities: [],
  arcaneSlots: 2,
  i18nKey: 'item.saryn_prime',
  isPrime: true,
  sourceRef: {},
  baseStats: { health: 100, shield: 100, armor: 300, energy: 200, sprintSpeed: 1 },
  rank30Stats: { health: 370, shield: 300, armor: 300, energy: 300, sprintSpeed: 1 },
  passive: { description: '' },
  abilities: [],
};

const excaliburBase: WarframeItem = {
  ...sarynPrime,
  id: 'excalibur',
  name: 'Excalibur',
  isPrime: false,
};

const torid: WeaponItem = {
  id: 'torid',
  uniqueName: '/Lotus/Weapons/Infested/Torid',
  name: 'Torid',
  category: 'primary',
  subCategory: 'Rifle',
  masteryReq: 4,
  maxRank: 30,
  polarities: [],
  arcaneSlots: 1,
  i18nKey: 'item.torid',
  isPrime: false,
  isAdversary: false,
  gunCo: baseGunCo,
  attacks: [baseAttack],
  sourceRef: {},
  incarnon: {
    evolutions: [],
    incarnonFormAttackIds: [],
  },
};

const kuvaNukor: WeaponItem = {
  ...torid,
  id: 'kuva-nukor',
  name: 'Kuva Nukor',
  category: 'secondary',
  isAdversary: true,
  incarnon: undefined,
};

const exaltedBlade: WeaponItem = {
  ...torid,
  id: 'exalted-blade',
  name: 'Exalted Blade',
  category: 'exalted',
  incarnon: undefined,
};

const bratonPrime: WeaponItem = {
  ...torid,
  id: 'braton-prime',
  name: 'Braton Prime',
  category: 'primary',
  isPrime: true,
  incarnon: undefined,
};

const mods: Record<string, Mod> = {
  'primed-continuity': {
    id: 'primed-continuity',
    uniqueName: '/Lotus/Upgrades/Mods/Warframe/Expert/AvatarAbilityDurationModExpert',
    name: 'Primed Continuity',
    category: 'warframe',
    compatibleWeaponTypes: [],
    polarity: 'madurai',
    rarity: 'legendary',
    baseDrain: 4,
    maxRank: 10,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [],
    rawDescription: '',
    i18nKey: 'mod.primed_continuity',
  },
  serration: {
    id: 'serration',
    uniqueName: '/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod',
    name: 'Serration',
    category: 'primary',
    compatibleWeaponTypes: ['Rifle'],
    polarity: 'madurai',
    rarity: 'uncommon',
    baseDrain: 4,
    maxRank: 10,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [],
    rawDescription: '',
    i18nKey: 'mod.serration',
  },
  'brief-respite': {
    id: 'brief-respite',
    uniqueName: '/Lotus/Upgrades/Mods/Aura/BriefRespite',
    name: 'Brief Respite',
    category: 'warframe',
    compatibleWeaponTypes: [],
    polarity: 'zenurik',
    rarity: 'uncommon',
    baseDrain: 2,
    maxRank: 5,
    isAura: true,
    isStance: false,
    isExilus: false,
    effects: [],
    rawDescription: '',
    i18nKey: 'mod.brief_respite',
  },
  'unpriced-mod': {
    id: 'unpriced-mod',
    uniqueName: '/Lotus/Upgrades/Mods/Rifle/UnpricedMod',
    name: 'Unpriced Mod',
    category: 'primary',
    compatibleWeaponTypes: ['Rifle'],
    polarity: 'none',
    rarity: 'rare',
    baseDrain: 4,
    maxRank: 5,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [],
    rawDescription: '',
    i18nKey: 'mod.unpriced',
  },
  'missing-slug-mod': {
    id: 'missing-slug-mod',
    uniqueName: '/Lotus/Upgrades/Mods/Rifle/MissingSlug',
    name: 'Missing Slug Mod',
    category: 'primary',
    compatibleWeaponTypes: ['Rifle'],
    polarity: 'none',
    rarity: 'rare',
    baseDrain: 4,
    maxRank: 5,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [],
    rawDescription: '',
    i18nKey: 'mod.missing_slug',
  },
  'condition-overload': {
    id: 'condition-overload',
    uniqueName: '/Lotus/Upgrades/Mods/Melee/ConditionOverload',
    name: 'Condition Overload',
    category: 'melee',
    compatibleWeaponTypes: [],
    polarity: 'madurai',
    rarity: 'rare',
    baseDrain: 10,
    maxRank: 5,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [],
    rawDescription: '',
    i18nKey: 'mod.condition_overload',
  },
};

const arcanes: Record<string, Arcane> = {
  'arcane-energize': {
    id: 'arcane-energize',
    uniqueName: '/Lotus/Upgrades/CosmeticEnhancers/Utility/GolemArcaneRadialEnergy',
    name: 'Arcane Energize',
    slotType: 'warframe',
    maxRank: 5,
    rarity: 'legendary',
    effects: [],
    rawDescription: '',
    i18nKey: 'arcane.energize',
  },
  'molt-augmented': {
    id: 'molt-augmented',
    uniqueName: '/Lotus/Upgrades/CosmeticEnhancers/Zariman/WarframeOnKillStrength',
    name: 'Molt Augmented',
    slotType: 'warframe',
    maxRank: 5,
    rarity: 'rare',
    effects: [],
    rawDescription: '',
    i18nKey: 'arcane.molt_augmented',
  },
};

const riven: Riven = {
  id: 'riven-1',
  name: 'Braton Visi-Critatis',
  weaponFamily: 'Braton',
  polarity: 'madurai',
  rank: 8,
  drain: 18,
  masteryReq: 8,
  rerolls: 10,
  stats: [
    { stat: 'damage', value: 1.6, isNegative: false },
    { stat: 'critChance', value: 1.5, isNegative: false },
  ],
};

const slugMap: MarketSlugMap = {
  schemaVersion: 1,
  updatedAt: '2026-01-01T00:00:00Z',
  warframes: {
    'saryn-prime': 'saryn_prime_set',
  },
  weapons: {
    'braton-prime': 'braton_prime_set',
    torid: 'torid',
  },
  mods: {
    'primed-continuity': 'primed_continuity',
    serration: 'serration',
    'brief-respite': 'brief_respite',
    'unpriced-mod': 'unpriced_mod',
    'condition-overload': 'condition_overload',
  },
  arcanes: {
    'arcane-energize': 'arcane_energize',
    'molt-augmented': 'molt_augmented',
  },
};

const priceMap: Record<string, CachedPriceEntry> = {
  saryn_prime_set: {
    slug: 'saryn_prime_set',
    price: 120,
    sampleCount: 8,
    source: 'live',
    fetchedAt: 2000,
  },
  braton_prime_set: {
    slug: 'braton_prime_set',
    price: 25,
    sampleCount: 5,
    source: 'snapshot',
    fetchedAt: 1000,
  },
  primed_continuity: {
    slug: 'primed_continuity',
    ranks: { '0': 35, '10': 100 },
    rankSamples: { '0': 10, '10': 6 },
    source: 'live',
    fetchedAt: 3000,
  },
  serration: {
    slug: 'serration',
    ranks: { '0': 2, '6': 15, '10': 30 },
    rankSamples: { '0': 20, '6': 4, '10': 9 },
    source: 'snapshot',
    fetchedAt: 1500,
  },
  brief_respite: {
    slug: 'brief_respite',
    ranks: { '5': 15 },
    source: 'snapshot',
    fetchedAt: 1200,
  },
  condition_overload: {
    slug: 'condition_overload',
    ranks: { '0': 5, '5': 12 },
    source: 'snapshot',
    fetchedAt: 1400,
  },
  arcane_energize: {
    slug: 'arcane_energize',
    ranks: { '0': 45, '3': 300, '5': 850 },
    rankSamples: { '0': 7, '3': 3, '5': 5 },
    source: 'live',
    fetchedAt: 2500,
  },
  molt_augmented: {
    slug: 'molt_augmented',
    ranks: { '0': 5, '5': 60 },
    source: 'snapshot',
    fetchedAt: 1800,
  },
};

describe('pricing helpers', () => {
  it('builds ownership keys and warframe.market URLs', () => {
    expect(makeOwnershipKey('mod', 'serration')).toBe('mod:serration');
    expect(getWfmItemUrl('saryn_prime_set')).toBe(`${WFM_ITEM_BASE_URL}saryn_prime_set`);
    expect(resolveMarketSlug(slugMap, 'warframe', 'saryn-prime')).toBe('saryn_prime_set');
    expect(resolveMarketSlug(slugMap, 'mod', 'nonexistent')).toBeNull();
    expect(resolveMarketSlug(null, 'mod', 'serration')).toBeNull();
  });

  it('identifies explicitly untradeable items', () => {
    expect(isItemExplicitlyUntradeable({ category: 'warframe', isPrime: false, name: 'Excalibur' })).toBe(true);
    expect(isItemExplicitlyUntradeable({ category: 'warframe', isPrime: true, name: 'Saryn Prime' })).toBe(false);
    expect(isItemExplicitlyUntradeable({ category: 'exalted', name: 'Exalted Blade' })).toBe(true);
    expect(isItemExplicitlyUntradeable({ category: 'secondary', isAdversary: true, name: 'Nukor' })).toBe(true);
    expect(isItemExplicitlyUntradeable({ category: 'primary', name: 'Kuva Bramma' })).toBe(true);
    expect(isItemExplicitlyUntradeable({ category: 'secondary', name: 'Tenet Cycron' })).toBe(true);
    expect(isItemExplicitlyUntradeable({ category: 'melee', name: 'Coda Hirudo' })).toBe(true);
    expect(isItemExplicitlyUntradeable({ category: 'primary', rarity: 'riven', name: 'Torid Visi-Satitis' })).toBe(true);
    expect(isItemExplicitlyUntradeable({ category: 'warframe', rarity: 'legendary', name: 'Primed Continuity' })).toBe(false);
    expect(isItemExplicitlyUntradeable({ category: 'primary', isPrime: true, name: 'Braton Prime' })).toBe(false);
  });

  it('resolves exact, nearest lower, nearest higher, tie-break lower, fallback R0, and missing prices', () => {
    expect(resolveRankPrice(undefined, 10)).toEqual({
      price: null,
      sampleCount: 0,
      isFallbackRank: false,
    });

    // Exact match
    expect(resolveRankPrice(priceMap.serration, 10)).toEqual({
      price: 30,
      sampleCount: 9,
      usedRank: 10,
      isFallbackRank: false,
    });

    // Nearest lower (target 7 -> 6 is dist 1, 10 is dist 3)
    expect(resolveRankPrice(priceMap.serration, 7)).toEqual({
      price: 15,
      sampleCount: 4,
      usedRank: 6,
      isFallbackRank: true,
    });

    // Nearest higher (target 5 -> 6 is dist 1, 0 is dist 5)
    expect(resolveRankPrice(priceMap.serration, 5)).toEqual({
      price: 15,
      sampleCount: 4,
      usedRank: 6,
      isFallbackRank: true,
    });

    // Tie-break lower (target 8 -> 6 and 10 both dist 2 -> pick 6)
    expect(resolveRankPrice(priceMap.serration, 8)).toEqual({
      price: 15,
      sampleCount: 4,
      usedRank: 6,
      isFallbackRank: true,
    });

    // Tie-break lower for primed_continuity (target 5 -> 0 and 10 both dist 5 -> pick 0)
    expect(resolveRankPrice(priceMap.primed_continuity, 5)).toEqual({
      price: 35,
      sampleCount: 10,
      usedRank: 0,
      isFallbackRank: true,
    });

    // Fallback R0 when no targetRank given and no flat price
    expect(resolveRankPrice(priceMap.primed_continuity, undefined)).toEqual({
      price: 35,
      sampleCount: 10,
      usedRank: 0,
      isFallbackRank: true,
    });

    // Flat item price
    expect(resolveRankPrice(priceMap.saryn_prime_set, undefined)).toEqual({
      price: 120,
      sampleCount: 8,
      isFallbackRank: false,
    });

    // Empty entry -> missing
    expect(resolveRankPrice({}, 5)).toEqual({
      price: null,
      sampleCount: 0,
      isFallbackRank: false,
    });
  });

  it('evaluates staleness with 6h TTL and treats snapshot/missing entries as stale', () => {
    const now = 1_000_000_000;
    expect(isPriceEntryStale(undefined, now)).toBe(true);
    expect(
      isPriceEntryStale(
        { slug: 'a', source: 'snapshot', fetchedAt: now },
        now,
      ),
    ).toBe(true);
    expect(
      isPriceEntryStale(
        { slug: 'a', source: 'live', fetchedAt: now - MARKET_PRICE_TTL_MS },
        now,
      ),
    ).toBe(false);
    expect(
      isPriceEntryStale(
        { slug: 'a', source: 'live', fetchedAt: now - MARKET_PRICE_TTL_MS - 1 },
        now,
      ),
    ).toBe(true);
  });
});

describe('priceBuild', () => {
  it('computes full value, remaining cost, owned count, unpriced count, fallback flag, and oldestFetchedAt', () => {
    const build: Build = {
      id: 'b-saryn',
      schemaVersion: 1,
      name: 'Saryn Build',
      updatedAt: 1,
      itemId: 'saryn-prime',
      itemCategory: 'warframe',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [
        { slotIndex: 9, kind: 'aura', modId: 'brief-respite', modRank: 5 },
        { slotIndex: 0, kind: 'main', modId: 'primed-continuity', modRank: 8 }, // fallback to R10 = 100 (dist 2 vs R0 dist 8)
        { slotIndex: 1, kind: 'main', modId: 'unpriced-mod', modRank: 5 }, // slug exists, no price
        { slotIndex: 2, kind: 'main', modId: 'missing-slug-mod', modRank: 5 }, // no slug
      ],
      arcanes: [
        { slotIndex: 0, arcaneId: 'arcane-energize', rank: 5 }, // 850
        { slotIndex: 1, arcaneId: 'molt-augmented', rank: 5 }, // 60 (owned)
      ],
      conditionalSettings: {
        activeStatusCount: 0,
        galvanizedStacks: 0,
        meleeComboMultiplier: 1,
        headshotRate: 0,
        includeConditionalMods: true,
        activeArcaneStacks: true,
      },
    };

    const ownedKeys = new Set([
      makeOwnershipKey('warframe', 'saryn-prime'),
      makeOwnershipKey('arcane', 'molt-augmented'),
    ]);

    const summary = priceBuild({
      build,
      item: sarynPrime,
      modsById: mods,
      arcanesById: arcanes,
      slugMap,
      priceMap,
      ownedKeys,
    });

    // 120 (saryn) + 15 (brief) + 100 (primed cont fallback R10) + 850 (energize) + 60 (molt)
    expect(summary.fullValue).toBe(1145);
    // Owned: saryn (120) + molt (60) => remaining = 965
    expect(summary.remainingCost).toBe(965);
    expect(summary.ownedCount).toBe(2);
    expect(summary.unpricedCount).toBe(2);
    expect(summary.hasFallbackRank).toBe(true);
    expect(summary.oldestFetchedAt).toBe(1200);
  });

  it('marks base warframes, adversary weapons, exalted items, and rivens as untradeable and excludes incarnon adapters', () => {
    const wfBuild: Build = {
      id: 'b-exc',
      schemaVersion: 1,
      name: 'Excalibur',
      updatedAt: 1,
      itemId: 'excalibur',
      itemCategory: 'warframe',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [],
      arcanes: [],
      conditionalSettings: {
        activeStatusCount: 0,
        galvanizedStacks: 0,
        meleeComboMultiplier: 1,
        headshotRate: 0,
        includeConditionalMods: true,
        activeArcaneStacks: true,
      },
    };
    const wfSummary = priceBuild({
      build: wfBuild,
      item: excaliburBase,
      modsById: mods,
      arcanesById: arcanes,
      slugMap,
      priceMap,
      ownedKeys: new Set([makeOwnershipKey('warframe', 'excalibur')]),
    });
    expect(wfSummary.items[0]?.status).toBe('untradeable');
    expect(wfSummary.ownedCount).toBe(0);
    expect(wfSummary.fullValue).toBe(0);

    const kuvaBuild: Build = { ...wfBuild, id: 'b-kuva', itemId: 'kuva-nukor', itemCategory: 'secondary' };
    expect(
      priceBuild({
        build: kuvaBuild,
        item: kuvaNukor,
        modsById: mods,
        arcanesById: arcanes,
        slugMap,
        priceMap,
        ownedKeys: new Set(),
      }).items[0]?.status,
    ).toBe('untradeable');

    const exaltedBuild: Build = { ...wfBuild, id: 'b-ex', itemId: 'exalted-blade', itemCategory: 'exalted' };
    expect(
      priceBuild({
        build: exaltedBuild,
        item: exaltedBlade,
        modsById: mods,
        arcanesById: arcanes,
        slugMap,
        priceMap,
        ownedKeys: new Set(),
      }).items[0]?.status,
    ).toBe('untradeable');

    const toridBuild: Build = {
      ...wfBuild,
      id: 'b-torid',
      itemId: 'torid',
      itemCategory: 'primary',
      incarnonChoices: { activeForm: 'incarnon', tier1: 0, tier2: 1, tier3: 0, tier4: 2 },
      slots: [{ slotIndex: 0, kind: 'main', rivenId: riven.id, modRank: 8 }],
    };
    const toridSummary = priceBuild({
      build: toridBuild,
      item: torid,
      modsById: mods,
      arcanesById: arcanes,
      rivensById: { [riven.id]: riven },
      slugMap,
      priceMap,
      ownedKeys: new Set(),
    });
    // Only Torid itself (no_data) + riven (untradeable) — NO Incarnon adapter item added
    expect(toridSummary.items).toHaveLength(2);
    expect(toridSummary.items[1]?.role).toBe('riven');
    expect(toridSummary.items[1]?.status).toBe('untradeable');
    expect(toridSummary.items[1]?.price).toBeNull();
    expect(toridSummary.items[1]?.name).toBe('Braton Visi-Critatis');
    expect(toridSummary.fullValue).toBe(0);
  });

  it('defaults mod targetRank to mod.maxRank when slot.modRank is undefined', () => {
    const build: Build = {
      id: 'b-braton',
      schemaVersion: 1,
      name: 'Braton',
      updatedAt: 1,
      itemId: 'braton-prime',
      itemCategory: 'primary',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [{ slotIndex: 0, kind: 'main', modId: 'serration' }],
      arcanes: [],
      conditionalSettings: {
        activeStatusCount: 0,
        galvanizedStacks: 0,
        meleeComboMultiplier: 1,
        headshotRate: 0,
        includeConditionalMods: true,
        activeArcaneStacks: true,
      },
    };
    const summary = priceBuild({
      build,
      item: bratonPrime,
      modsById: mods,
      arcanesById: arcanes,
      slugMap,
      priceMap,
      ownedKeys: new Set(),
    });
    // 25 (braton prime) + 30 (serration R10)
    expect(summary.fullValue).toBe(55);
    expect(summary.items[1]?.targetRank).toBe(10);
    expect(summary.items[1]?.isFallbackRank).toBe(false);
  });
});

describe('priceLoadout', () => {
  it('sums frame + weapons + exalted and deduplicates shared mods/arcanes keeping highest rank', () => {
    const defaultConditionals = {
      activeStatusCount: 0,
      galvanizedStacks: 0,
      meleeComboMultiplier: 1,
      headshotRate: 0,
      includeConditionalMods: true,
      activeArcaneStacks: true,
    };

    const wfBuild: Build = {
      id: 'wf-1',
      schemaVersion: 1,
      name: 'Saryn Build',
      updatedAt: 1,
      itemId: 'saryn-prime',
      itemCategory: 'warframe',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [{ slotIndex: 0, kind: 'main', modId: 'primed-continuity', modRank: 10 }], // 100
      arcanes: [{ slotIndex: 0, arcaneId: 'arcane-energize', rank: 3 }], // 300
      conditionalSettings: defaultConditionals,
    };

    const primaryBuild: Build = {
      id: 'pri-1',
      schemaVersion: 1,
      name: 'Braton Build',
      updatedAt: 1,
      itemId: 'braton-prime',
      itemCategory: 'primary',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [
        { slotIndex: 0, kind: 'main', modId: 'serration', modRank: 6 }, // 15
        { slotIndex: 1, kind: 'main', modId: 'primed-continuity', modRank: 0 }, // dup (lower rank) -> 35
      ],
      arcanes: [{ slotIndex: 0, arcaneId: 'arcane-energize', rank: 5 }], // dup (HIGHER rank!) -> 850
      conditionalSettings: defaultConditionals,
    };

    const exaltedBuild: Build = {
      id: 'ex-1',
      schemaVersion: 1,
      name: 'Exalted Blade',
      updatedAt: 1,
      itemId: 'exalted-blade',
      itemCategory: 'exalted',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [
        { slotIndex: 0, kind: 'main', modId: 'condition-overload', modRank: 5 }, // 12
        { slotIndex: 1, kind: 'main', modId: 'serration', modRank: 10 }, // dup (HIGHER rank!) -> 30
      ],
      arcanes: [],
      conditionalSettings: defaultConditionals,
    };

    const loadout: Loadout = {
      id: 'loadout-1',
      schemaVersion: 1,
      name: 'Test Loadout',
      updatedAt: 1,
      warframeBuildId: 'wf-1',
      primaryBuildId: 'pri-1',
      exaltedBuildIds: { 'exalted-blade': 'ex-1' },
      activeAbilityBuffs: [],
    };

    const itemsById: Record<string, Item> = {
      'saryn-prime': sarynPrime,
      'braton-prime': bratonPrime,
      'exalted-blade': exaltedBlade,
    };

    const summary = priceLoadout({
      loadout,
      buildsById: {
        'wf-1': wfBuild,
        'pri-1': primaryBuild,
        'ex-1': exaltedBuild,
      },
      itemsById,
      modsById: mods,
      arcanesById: arcanes,
      slugMap,
      priceMap,
      ownedKeys: new Set([makeOwnershipKey('mod', 'serration')]),
    });

    // 3 duplicates collapsed: primed-continuity, arcane-energize, serration
    expect(summary.dedupedCount).toBe(3);

    // Individual breakdown is NOT deduplicated:
    expect(summary.buildBreakdown).toHaveLength(3);
    expect(summary.buildBreakdown[0]?.fullValue).toBe(520); // 120 + 100 + 300
    expect(summary.buildBreakdown[1]?.fullValue).toBe(925); // 25 + 15 + 35 + 850
    expect(summary.buildBreakdown[2]?.fullValue).toBe(42); // 0 (exalted) + 12 + 30

    // Deduplicated totals (highest rank kept for each):
    // saryn (120) + primed-cont R10 (100) + energize R5 (850) + braton (25) + serration R10 (30) + exalted (0) + CO R5 (12) = 1137
    expect(summary.fullValue).toBe(1137);
    // serration R10 (30) is owned -> remaining = 1107
    expect(summary.remainingCost).toBe(1107);
    expect(summary.ownedCount).toBe(1);

    const energizeItem = summary.items.find((i) => i.key === 'arcane:arcane-energize');
    expect(energizeItem?.targetRank).toBe(5);
    expect(energizeItem?.price).toBe(850);

    const serrationItem = summary.items.find((i) => i.key === 'mod:serration');
    expect(serrationItem?.targetRank).toBe(10);
    expect(serrationItem?.price).toBe(30);
  });
});
