import { describe, expect, it, beforeEach, vi } from 'vitest';
import type { GameDataBundle, Mod, Riven, WeaponItem, WarframeItem } from '@wf-builder/data';
import { DEFAULT_DAMAGE30_CONFIG } from '@wf-builder/engine';
import {
  buildToShareUrl,
  decodeBuildFromHash,
  encodeBuildToHash,
  exportBuildJson,
  importBuildJson,
} from '../src/lib/share/codec';
import { createEmptyBuild } from '../src/lib/data/loader';
import { PUBLIC_EXPORT_BASE, resolveCatalogAssetUrl } from '../src/lib/platform/adapter';
import { enMessages } from '../src/i18n/en';
import { t } from '../src/i18n';
import { useBuilderStore } from '../src/store/useBuilderStore';

const mockRifle: WeaponItem = {
  id: 'braton-prime',
  uniqueName: '/Lotus/Weapons/Tenno/Rifle/BratonPrime',
  name: 'Braton Prime',
  category: 'primary',
  subCategory: 'Rifle',
  masteryReq: 8,
  maxRank: 30,
  polarities: ['madurai', 'madurai', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  arcaneSlots: 1,
  i18nKey: 'item.braton_prime',
  isPrime: true,
  isAdversary: false,
  sourceRef: {},
  gunCo: {
    directScaling: 'additive',
    radialAffected: false,
    source: 'test',
  },
  attacks: [
    {
      id: 'normal',
      name: 'Auto',
      modeGroup: 'normal',
      damage: { impact: 2, puncture: 12, slash: 21 },
      critChance: 0.12,
      critMultiplier: 2.0,
      statusChance: 0.26,
      multishot: 1,
      fireRate: 9.58,
      magazineSize: 75,
      reloadTime: 2.15,
      triggerType: 'auto',
    },
  ],
};

const mockWarframe: WarframeItem = {
  id: 'excalibur-prime',
  uniqueName: '/Lotus/Powersuits/Excalibur/ExcaliburPrime',
  name: 'Excalibur Prime',
  category: 'warframe',
  subCategory: 'Warframe',
  masteryReq: 0,
  maxRank: 30,
  polarities: ['madurai', 'vazarin', 'none', 'none', 'none', 'none', 'none', 'none'],
  auraOrStancePolarity: 'none',
  exilusPolarity: 'none',
  arcaneSlots: 2,
  i18nKey: 'item.excalibur_prime',
  isPrime: true,
  sourceRef: {},
  baseStats: { health: 100, shield: 100, armor: 240, energy: 150, sprintSpeed: 1.0 },
  rank30Stats: { health: 300, shield: 300, armor: 240, energy: 225, sprintSpeed: 1.0 },
  passive: { description: 'Swordsmanship' },
  abilities: [],
};

const mockMods: Mod[] = [
  {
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
    effects: [{ stat: 'damage', operation: 'additive', valuePerRank: 0.15, condition: 'always' }],
    rawDescription: '+165% Damage',
    i18nKey: 'mod.serration',
  },
  {
    id: 'split-chamber',
    uniqueName: '/Lotus/Upgrades/Mods/Rifle/WeaponFireIterationsMod',
    name: 'Split Chamber',
    category: 'primary',
    compatibleWeaponTypes: ['Rifle'],
    polarity: 'madurai',
    rarity: 'rare',
    baseDrain: 10,
    maxRank: 5,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [{ stat: 'multishot', operation: 'additive', valuePerRank: 0.15, condition: 'always' }],
    rawDescription: '+90% Multishot',
    i18nKey: 'mod.split_chamber',
  },
  {
    id: 'vitality',
    uniqueName: '/Lotus/Upgrades/Mods/Warframe/AvatarHealthMaxMod',
    name: 'Vitality',
    category: 'warframe',
    compatibleWeaponTypes: [],
    polarity: 'vazarin',
    rarity: 'common',
    baseDrain: 2,
    maxRank: 10,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [{ stat: 'health', operation: 'additive', valuePerRank: 0.1, condition: 'always' }],
    rawDescription: '+100% Health',
    i18nKey: 'mod.vitality',
  },
];

const mockBundle: GameDataBundle = {
  manifest: {
    version: '0.0.1-test',
    generatedAt: '2026-01-01T00:00:00Z',
    counts: { warframes: 1, weapons: 1, mods: 3, arcanes: 0 },
    shards: {},
  },
  warframes: [mockWarframe],
  weapons: [mockRifle],
  mods: mockMods,
  arcanes: [],
  damage30: DEFAULT_DAMAGE30_CONFIG,
};

describe('share codec', () => {
  it('round-trips a build through #b=... URL hash', () => {
    const build = createEmptyBuild(mockRifle, 'Test Braton');
    build.slots[0] = {
      slotIndex: 0,
      kind: 'main',
      modId: 'serration',
      modRank: 10,
      polarityOverride: 'omni',
    };
    build.valence = { element: 'heat', bonusPercent: 54 };
    build.conditionalSettings.activeStatusCount = 3;

    const hash = encodeBuildToHash(build);
    expect(hash.startsWith('#b=')).toBe(true);

    const decoded = decodeBuildFromHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.name).toBe('Test Braton');
    expect(decoded?.itemId).toBe('braton-prime');
    expect(decoded?.slots[0]?.modId).toBe('serration');
    expect(decoded?.slots[0]?.polarityOverride).toBe('omni');
    expect(decoded?.valence).toEqual({ element: 'heat', bonusPercent: 54 });
    expect(decoded?.conditionalSettings.activeStatusCount).toBe(3);

    const shareUrl = buildToShareUrl(build, 'https://example.com/');
    expect(shareUrl).toContain('#b=');
  });

  it('returns null for missing or malformed hashes', () => {
    expect(decodeBuildFromHash('')).toBeNull();
    expect(decodeBuildFromHash('#other=123')).toBeNull();
    expect(decodeBuildFromHash('#b=not_valid_compressed_data!!!')).toBeNull();
  });

  it('exports and imports validated build JSON', () => {
    const build = createEmptyBuild(mockRifle, 'JSON Build');
    const json = exportBuildJson(build);
    const okResult = importBuildJson(json);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.build.name).toBe('JSON Build');
    }

    const badResult = importBuildJson('{"foo":"bar"}');
    expect(badResult.ok).toBe(false);
    const syntaxResult = importBuildJson('{broken');
    expect(syntaxResult.ok).toBe(false);
  });
});

describe('useBuilderStore', () => {
  beforeEach(async () => {
    await useBuilderStore.getState().initCatalog({
      bundle: mockBundle,
      localeStrings: { 'item.braton_prime': 'Braton Prime (Localized)' },
    });
  });

  it('computes live stats, assigns/swaps mods, and produces delta preview', () => {
    const initial = useBuilderStore.getState();
    expect(initial.activeBuild?.itemId).toBe('braton-prime');
    const baseDps = initial.calculation?.weaponStats?.dps.totalEffectiveDps ?? 0;
    expect(baseDps).toBeGreaterThan(0);

    // Hovering Serration should yield positive DPS delta & capacity delta
    initial.setHoveredCandidate({ modId: 'serration', targetSlotIndex: 0 });
    const preview = useBuilderStore.getState().deltaPreview;
    expect(preview).not.toBeNull();
    expect(preview!.dpsDelta).toBeGreaterThan(0);
    expect(preview!.dpsDeltaPercent).toBeGreaterThan(0);
    expect(preview!.capacityDelta).toBeGreaterThan(0);

    // Assigning Serration updates live calculation
    useBuilderStore.getState().assignModToSlot('serration', 0);
    const afterAssign = useBuilderStore.getState();
    expect(afterAssign.activeBuild?.slots[0]?.modId).toBe('serration');
    expect(
      afterAssign.calculation?.weaponStats?.dps.totalEffectiveDps ?? 0,
    ).toBeGreaterThan(baseDps);

    // Swapping slot 0 and slot 1 moves Serration cleanly
    afterAssign.swapSlots(0, 1);
    const afterSwap = useBuilderStore.getState();
    expect(afterSwap.activeBuild?.slots[0]?.modId).toBeUndefined();
    expect(afterSwap.activeBuild?.slots[1]?.modId).toBe('serration');

    // Removing mod restores baseline DPS
    afterSwap.removeModFromSlot(1);
    expect(
      useBuilderStore.getState().calculation?.weaponStats?.dps.totalEffectiveDps,
    ).toBeCloseTo(baseDps, 4);
  });

  it('switches to warframe and computes survivability EHP delta preview', () => {
    useBuilderStore.getState().selectItem('excalibur-prime');
    const wfState = useBuilderStore.getState();
    expect(wfState.activeBuild?.itemCategory).toBe('warframe');
    const baseEhp = wfState.calculation?.warframeStats?.survivability?.totalEhp ?? 0;
    expect(baseEhp).toBeGreaterThan(0);

    wfState.setHoveredCandidate({ modId: 'vitality', targetSlotIndex: 0 });
    const preview = useBuilderStore.getState().deltaPreview;
    expect(preview).not.toBeNull();
    expect(preview!.ehpDelta).toBeGreaterThan(0);
  });

  it('preserves #b= embedded Rivens when IndexedDB hydrates empty', async () => {
    const riven: Riven = {
      id: 'riven-shared-1',
      name: 'Braton Visi-Critatis',
      weaponFamily: 'Braton',
      polarity: 'madurai',
      rank: 8,
      drain: 18,
      masteryReq: 8,
      rerolls: 0,
      stats: [
        { stat: 'damage', value: 1.65, isNegative: false },
        { stat: 'critChance', value: 1.5, isNegative: false },
      ],
    };
    const build = createEmptyBuild(mockRifle, 'Shared Riven Build');
    build.slots[0] = {
      slotIndex: 0,
      kind: 'main',
      rivenId: riven.id,
      modRank: 8,
    };
    const hash = encodeBuildToHash(build, [riven]);

    const origWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origIndexedDb = globalThis.indexedDB;
    // Simulate browser window with hash + empty IndexedDB
    const dbMod = await import('../src/lib/db/database');
    const buildsSpy = vi.spyOn(dbMod, 'getAllBuildsFromDb').mockResolvedValue([]);
    const rivensSpy = vi.spyOn(dbMod, 'getAllRivensFromDb').mockResolvedValue([]);
    const loadoutsSpy = vi.spyOn(dbMod, 'getAllLoadoutsFromDb').mockResolvedValue([]);
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { location: { hash } },
    });
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });

    try {
      useBuilderStore.setState({ rivens: [], savedBuilds: [], loadouts: [] });
      await useBuilderStore.getState().initCatalog({
        bundle: mockBundle,
        localeStrings: {},
      });
      const state = useBuilderStore.getState();
      expect(state.rivens.some((r) => r.id === riven.id)).toBe(true);
      expect(state.activeBuild?.slots[0]?.rivenId).toBe(riven.id);
      expect(state.calculation?.weaponStats?.dps.totalEffectiveDps ?? 0).toBeGreaterThan(0);
    } finally {
      buildsSpy.mockRestore();
      rivensSpy.mockRestore();
      loadoutsSpy.mockRestore();
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        value: origIndexedDb,
      });
      if (origWindowDescriptor) {
        Object.defineProperty(globalThis, 'window', origWindowDescriptor);
      } else {
        delete (globalThis as { window?: unknown }).window;
      }
    }
  });
});

describe('asset URL resolver & warning i18n coverage', () => {
  it('resolves PublicExport paths and drops bare wiki filenames', () => {
    expect(
      resolveCatalogAssetUrl(
        '/Lotus/Interface/Icons/StoreIcons/Warframes/Ash.png!00_cSA7QDlPciC88gEa2uhekQ',
      ),
    ).toBe(
      `${PUBLIC_EXPORT_BASE}/Lotus/Interface/Icons/StoreIcons/Warframes/Ash.png!00_cSA7QDlPciC88gEa2uhekQ`,
    );
    expect(resolveCatalogAssetUrl('https://example.com/custom.png')).toBe(
      'https://example.com/custom.png',
    );
    expect(resolveCatalogAssetUrl('Enkaus.png')).toBeUndefined();
    expect(resolveCatalogAssetUrl('')).toBeUndefined();
    expect(resolveCatalogAssetUrl(undefined)).toBeUndefined();
  });

  it('provides human-readable translations for every engine warning key', () => {
    const engineWarningKeys = [
      'warnings.unknownMod',
      'warnings.invalidAuraSlot',
      'warnings.auraInNonAuraSlot',
      'warnings.invalidStanceSlot',
      'warnings.stanceInNonStanceSlot',
      'warnings.invalidExilusSlot',
      'warnings.duplicateMod',
      'warnings.incompatibleMods',
      'warnings.overCapacity',
      'warnings.radialGunCoExcluded',
    ] as const;
    for (const key of engineWarningKeys) {
      expect(enMessages[key], `Missing i18n key ${key}`).toBeDefined();
      expect(t(key)).not.toBe(key);
    }
  });
});
