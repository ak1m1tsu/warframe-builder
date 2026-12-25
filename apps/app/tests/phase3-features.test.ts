// @vitest-environment jsdom
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import type { GameDataBundle, Mod, ModularCatalog, WarframeItem } from '@wf-builder/data';
import modularSnapshot from '@wf-builder/data/snapshot/modular.json';
import { assembleKitgun, assembleZaw, DEFAULT_DAMAGE30_CONFIG } from '@wf-builder/engine';
import { resolveItemForBuild, useBuilderStore } from '../src/store/useBuilderStore';
import { getPlatformAdapter } from '../src/lib/platform/adapter';

const testWarframe: WarframeItem = {
  id: 'wf-test-frame',
  uniqueName: '/Lotus/Powersuits/TestFrame',
  name: 'Volt Test',
  category: 'warframe',
  subCategory: 'Warframe',
  masteryReq: 0,
  maxRank: 30,
  polarities: ['madurai', 'naramon', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  auraOrStancePolarity: 'madurai',
  arcaneSlots: 2,
  i18nKey: 'warframe.volt_test',
  passive: { description: 'Test passive' },
  sourceRef: {},
  baseStats: {
    health: 300,
    shield: 450,
    armor: 150,
    energy: 200,
    sprintSpeed: 1.0,
  },
  rank30Stats: {
    health: 400,
    shield: 650,
    armor: 150,
    energy: 300,
    sprintSpeed: 1.0,
  },
  abilities: [
    {
      id: 'shock',
      name: 'Shock',
      description: 'Test shock ability',
      slot: 1,
      energyCost: 25,
      isHelminth: false,
      baseStats: { damage: 200 },
      scaling: { damage: 'strength' },
    },
    {
      id: 'channel',
      name: 'Channel Test',
      description: 'Test channeled ability',
      slot: 4,
      energyCost: 25,
      drainPerSecond: 4,
      isHelminth: false,
      baseStats: { damage: 100 },
      scaling: { damage: 'strength' },
    },
  ],
};

const testMods: Mod[] = [
  {
    id: 'mod-catalyzing-shields',
    uniqueName: '/Lotus/Upgrades/Mods/Warframe/CatalyzingShields',
    name: 'Catalyzing Shields',
    category: 'warframe',
    compatibleWeaponTypes: ['warframe'],
    polarity: 'vazarin',
    rarity: 'rare',
    baseDrain: 4,
    maxRank: 3,
    isExilus: false,
    isAura: false,
    isStance: false,
    i18nKey: 'mod.catalyzing_shields',
    rawDescription: '-80% Max Shields. Fixed 1.33s Shield Gate.',
    effects: [
      {
        stat: 'shield',
        operation: 'additive',
        baseValue: -0.8,
        condition: 'always',
      },
    ],
  },
  {
    id: 'mod-adaptation',
    uniqueName: '/Lotus/Upgrades/Mods/Warframe/Adaptation',
    name: 'Adaptation',
    category: 'warframe',
    compatibleWeaponTypes: ['warframe'],
    polarity: 'vazarin',
    rarity: 'rare',
    baseDrain: 2,
    maxRank: 10,
    isExilus: false,
    isAura: false,
    isStance: false,
    i18nKey: 'mod.adaptation',
    rawDescription: 'Gain +10% resistance to damage type for 20s.',
    effects: [],
  },
  {
    id: 'mod-energy-nexus',
    uniqueName: '/Lotus/Upgrades/Mods/Warframe/EnergyNexus',
    name: 'Energy Nexus',
    category: 'warframe',
    compatibleWeaponTypes: ['warframe'],
    polarity: 'naramon',
    rarity: 'rare',
    baseDrain: 4,
    maxRank: 5,
    isExilus: false,
    isAura: false,
    isStance: false,
    i18nKey: 'mod.energy_nexus',
    rawDescription: 'Warframe receives +3 Energy Regen/s.',
    effects: [],
  },
  {
    id: 'mod-equilibrium',
    uniqueName: '/Lotus/Upgrades/Mods/Warframe/Equilibrium',
    name: 'Equilibrium',
    category: 'warframe',
    compatibleWeaponTypes: ['warframe'],
    polarity: 'naramon',
    rarity: 'uncommon',
    baseDrain: 4,
    maxRank: 10,
    isExilus: false,
    isAura: false,
    isStance: false,
    i18nKey: 'mod.equilibrium',
    rawDescription: 'Health/Energy orb conversion.',
    effects: [],
  },
];

const testBundle: GameDataBundle = {
  manifest: {
    version: 'test-phase3',
    generatedAt: '2026-12-24T00:00:00Z',
    counts: {
      warframes: 1,
      weapons: 0,
      mods: testMods.length,
      arcanes: 0,
    },
    shards: {},
  },
  warframes: [testWarframe],
  weapons: [],
  mods: testMods,
  arcanes: [],
  damage30: DEFAULT_DAMAGE30_CONFIG,
};

const modularCatalog = modularSnapshot as unknown as ModularCatalog;

describe('Phase 3 Frontend Features', () => {
  beforeEach(async () => {
    await useBuilderStore.getState().initCatalog({
      bundle: testBundle,
      localeStrings: {},
      modularCatalog,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates and evaluates a modular Kitgun build via useBuilderStore', () => {
    const chamber = modularCatalog.kitgun.chambers[0]!;
    const grip = modularCatalog.kitgun.grips[0]!;
    const loader = modularCatalog.kitgun.loaders[0]!;

    const expectedWeapon = assembleKitgun(chamber, grip, loader, true);

    const build = useBuilderStore.getState().createModularBuild(
      'kitgun',
      {
        chamberOrStrikeId: chamber.id,
        gripId: grip.id,
        loaderOrLinkId: loader.id,
        isGilded: true,
      },
      'Custom Kitgun',
    );

    expect(build).not.toBeNull();
    expect(build?.name).toBe('Custom Kitgun');
    expect(build?.modularParts).toEqual({
      chamberOrStrikeId: chamber.id,
      gripId: grip.id,
      loaderOrLinkId: loader.id,
      isGilded: true,
    });

    const state = useBuilderStore.getState();
    const resolved = resolveItemForBuild(state.catalog, state.modularCatalog, state.activeBuild);
    expect(resolved?.id).toBe(expectedWeapon.id);
    expect(resolved?.name).toBe(expectedWeapon.name);
    expect(state.calculation?.weaponStats).toBeDefined();
    expect(state.calculation?.weaponStats?.dps.rawBurstDps).toBeGreaterThan(0);
  });

  it('creates and evaluates a modular Zaw build via useBuilderStore', () => {
    const strike = modularCatalog.zaw.strikes[0]!;
    const grip = modularCatalog.zaw.grips[0]!;
    const link = modularCatalog.zaw.links[0]!;

    const expectedWeapon = assembleZaw(strike, grip, link, true);

    const build = useBuilderStore.getState().createModularBuild('zaw', {
      chamberOrStrikeId: strike.id,
      gripId: grip.id,
      loaderOrLinkId: link.id,
      isGilded: true,
    });

    expect(build).not.toBeNull();
    const state = useBuilderStore.getState();
    const resolved = resolveItemForBuild(state.catalog, state.modularCatalog, state.activeBuild);
    expect(resolved?.id).toBe(expectedWeapon.id);
    expect(resolved?.category).toBe('melee');
    expect(state.calculation?.weaponStats).toBeDefined();
    expect(state.calculation?.weaponStats?.meleeSummary).toBeDefined();
  });

  it('flows Warframe survivability (Catalyzing Shields, Adaptation, DR breakdown) and energyEconomy through useBuilderStore', () => {
    const store = useBuilderStore.getState();
    store.selectItem(testWarframe.id);
    store.assignModToSlot('mod-catalyzing-shields', 0);
    store.assignModToSlot('mod-adaptation', 1);
    store.assignModToSlot('mod-energy-nexus', 2);
    store.assignModToSlot('mod-equilibrium', 3);

    const wfStats = useBuilderStore.getState().calculation?.warframeStats;
    expect(wfStats).toBeDefined();

    const surv = wfStats?.survivability;
    expect(surv).toBeDefined();
    expect(surv?.catalyzingShieldsActive).toBe(true);
    expect(surv?.shieldGateDurationSeconds).toBe(1.33);
    expect(surv?.adaptationAverageDrPercent).toBeCloseTo(67.5, 1);
    expect(surv?.shieldInnateDrPercent).toBe(50);
    expect(surv?.shieldRechargePerSec).toBeGreaterThan(0);
    expect(surv?.shieldRechargeDelaySec).toBeGreaterThan(0);
    expect(surv?.drBreakdown?.some((d) => d.name === 'Tenno Armor')).toBe(true);
    expect(surv?.drBreakdown?.some((d) => d.name === 'Shield Innate DR')).toBe(true);

    const econ = wfStats?.energyEconomy;
    expect(econ).toBeDefined();
    expect(econ?.passiveRegenPerSec).toBeCloseTo(3.0, 2);
    expect(econ?.equilibriumConversion).toBeCloseTo(1.1, 2);
    expect(econ?.effectiveOrbGain).toBe(25);
    expect(econ?.castsFromFullEnergy).toBeGreaterThan(0);
    expect(econ?.notes.length).toBeGreaterThan(0);
  });

  it('provides safe Web fallback behavior for PlatformAdapter cache & binary export methods', async () => {
    const adapter = getPlatformAdapter();
    expect(adapter.kind).toBe('web');

    // Cache stats & clear should succeed gracefully even when CacheStorage is unavailable
    const stats = await adapter.getAssetCacheStats();
    expect(stats).toEqual({ fileCount: 0, totalBytes: 0 });
    await expect(adapter.clearAssetCache()).resolves.toBeUndefined();

    // Prefetch with empty list or unavailable CacheStorage resolves cleanly
    const prefetchRes = await adapter.prefetchAssetPack([]);
    expect(prefetchRes).toEqual({ total: 0, downloaded: 0, skipped: 0, failed: 0 });

    // exportBinaryFile triggers Blob download on Web
    if (typeof URL.createObjectURL !== 'function') {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: () => 'blob:mock-url',
      });
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: () => undefined,
      });
    }
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:mock-url');
    const revokeObjectUrlSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    await adapter.exportBinaryFile('card.png', new Uint8Array([137, 80, 78, 71]), 'image/png');

    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-url');
  });
});
