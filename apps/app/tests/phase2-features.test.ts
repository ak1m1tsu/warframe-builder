import { beforeEach, describe, expect, it } from 'vitest';
import type {
  GameDataBundle,
  Loadout,
  Mod,
  Riven,
  WarframeItem,
  WeaponItem,
} from '@wf-builder/data';
import { DEFAULT_DAMAGE30_CONFIG } from '@wf-builder/engine';
import {
  buildToShareUrl,
  decodeBuildBundleFromHash,
  decodeLoadoutFromHash,
  encodeBuildToHash,
  encodeLoadoutToHash,
  loadoutToShareUrl,
} from '../src/lib/share/codec';
import { createEmptyBuild } from '../src/lib/data/loader';
import { sendWorkerRequest } from '../src/workers/workerClient';
import { useBuilderStore } from '../src/store/useBuilderStore';

const testRifle: WeaponItem = {
  id: 'braton-prime',
  uniqueName: '/Lotus/Weapons/Tenno/Rifle/BratonPrime',
  name: 'Braton Prime',
  category: 'primary',
  subCategory: 'Rifle',
  masteryReq: 8,
  maxRank: 30,
  polarities: ['none', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  arcaneSlots: 1,
  i18nKey: 'item.braton_prime',
  isPrime: true,
  isAdversary: false,
  disposition: 1.35,
  rivenFamily: 'Braton',
  sourceRef: {},
  gunCo: { directScaling: 'additive', radialAffected: false, source: 'test' },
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

const testWarframe: WarframeItem = {
  id: 'rhino-prime',
  uniqueName: '/Lotus/Powersuits/Rhino/RhinoPrime',
  name: 'Rhino Prime',
  category: 'warframe',
  subCategory: 'Warframe',
  masteryReq: 0,
  maxRank: 30,
  polarities: ['madurai', 'vazarin', 'none', 'none', 'none', 'none', 'none', 'none'],
  auraOrStancePolarity: 'none',
  exilusPolarity: 'none',
  arcaneSlots: 2,
  i18nKey: 'item.rhino_prime',
  isPrime: true,
  sourceRef: {},
  baseStats: { health: 100, shield: 150, armor: 290, energy: 100, sprintSpeed: 1.0 },
  rank30Stats: { health: 300, shield: 450, armor: 290, energy: 150, sprintSpeed: 1.0 },
  passive: { description: 'Heavy Landing' },
  abilities: [],
};

const testMods: Mod[] = [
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
    id: 'vital-sense',
    uniqueName: '/Lotus/Upgrades/Mods/Rifle/WeaponCritDamageMod',
    name: 'Vital Sense',
    category: 'primary',
    compatibleWeaponTypes: ['Rifle'],
    polarity: 'madurai',
    rarity: 'rare',
    baseDrain: 4,
    maxRank: 5,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [{ stat: 'critMultiplier', operation: 'additive', valuePerRank: 0.2, condition: 'always' }],
    rawDescription: '+120% Crit Damage',
    i18nKey: 'mod.vital_sense',
  },
];

const testRiven: Riven = {
  id: 'riven-braton-1',
  name: 'Braton Crita-Visi',
  weaponFamily: 'Braton',
  polarity: 'madurai',
  rank: 8,
  drain: 18,
  masteryReq: 8,
  rerolls: 12,
  stats: [
    { stat: 'damage', value: 2.2, isNegative: false },
    { stat: 'critChance', value: 2.0, isNegative: false },
    { stat: 'impact', value: -0.5, isNegative: true },
  ],
};

const testBundle: GameDataBundle = {
  manifest: {
    version: '0.0.2-test',
    generatedAt: '2026-01-01T00:00:00Z',
    counts: { warframes: 1, weapons: 1, mods: 3, arcanes: 0 },
    shards: {},
  },
  warframes: [testWarframe],
  weapons: [testRifle],
  mods: testMods,
  arcanes: [],
  damage30: DEFAULT_DAMAGE30_CONFIG,
};

describe('Phase 2 share codecs', () => {
  it('embeds and round-trips referenced Rivens inside #b=... bundle', () => {
    const build = createEmptyBuild(testRifle, 'Braton w/ Riven');
    build.slots[0] = {
      slotIndex: 0,
      kind: 'main',
      rivenId: testRiven.id,
      modRank: 8,
    };

    const hash = encodeBuildToHash(build, [testRiven]);
    expect(hash.startsWith('#b=')).toBe(true);

    const decoded = decodeBuildBundleFromHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.build.name).toBe('Braton w/ Riven');
    expect(decoded?.rivens).toHaveLength(1);
    expect(decoded?.rivens?.[0]?.id).toBe(testRiven.id);

    const url = buildToShareUrl(build, 'https://example.com/', [testRiven]);
    expect(url).toContain('#b=');
  });

  it('round-trips a full Linked Loadout bundle via #l=...', () => {
    const wfBuild = createEmptyBuild(testWarframe, 'Roar Rhino');
    wfBuild.helminth = { replacedSlot: 1, abilityId: 'nourish' };
    wfBuild.archonShards = [
      { slotIndex: 0, color: 'crimson', tauforged: true, bonusId: 'crimson_str' },
    ];

    const primaryBuild = createEmptyBuild(testRifle, 'Primary Braton');
    primaryBuild.slots[0] = { slotIndex: 0, kind: 'main', rivenId: testRiven.id, modRank: 8 };

    const loadout: Loadout = {
      id: 'loadout-1',
      schemaVersion: 1,
      name: 'Endgame Rhino',
      updatedAt: Date.now(),
      warframeBuildId: wfBuild.id,
      primaryBuildId: primaryBuild.id,
      activeAbilityBuffs: ['roar', 'nourish'],
    };

    const hash = encodeLoadoutToHash(loadout, [wfBuild, primaryBuild], [testRiven]);
    expect(hash.startsWith('#l=')).toBe(true);

    const decoded = decodeLoadoutFromHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.loadout.name).toBe('Endgame Rhino');
    expect(decoded?.loadout.activeAbilityBuffs).toEqual(['roar', 'nourish']);
    expect(decoded?.builds).toHaveLength(2);
    expect(decoded?.rivens).toHaveLength(1);
    expect(decoded?.rivens?.[0]?.name).toBe('Braton Crita-Visi');

    const url = loadoutToShareUrl(loadout, [wfBuild, primaryBuild], [testRiven], 'https://example.com/');
    expect(url).toContain('#l=');
  });

  it('returns null for malformed #l=... hashes', () => {
    expect(decodeLoadoutFromHash('')).toBeNull();
    expect(decodeLoadoutFromHash('#b=abc')).toBeNull();
    expect(decodeLoadoutFromHash('#l=invalid_compressed!!!')).toBeNull();
  });
});

describe('Phase 2 Web Worker client direct fallback', () => {
  it('executes optimize_forma via direct fallback when Worker is undefined', async () => {
    const build = createEmptyBuild(testRifle, 'Overcap Braton');
    build.hasReactorOrCatalyst = false;
    build.itemRank = 10; // max capacity = 10
    build.slots[0] = { slotIndex: 0, kind: 'main', modId: 'serration', modRank: 10 }; // drain 14
    build.slots[1] = { slotIndex: 1, kind: 'main', modId: 'split-chamber', modRank: 5 }; // drain 15

    const modsById = Object.fromEntries(testMods.map((m) => [m.id, m]));
    const res = await sendWorkerRequest({
      type: 'optimize_forma',
      payload: { item: testRifle, build, modsById },
    });

    expect(res.ok).toBe(true);
    expect(res.type).toBe('optimize_forma');
    if (res.ok && res.type === 'optimize_forma') {
      expect(res.result.capacityBefore).toBe(29);
      expect(res.result.assignments.length).toBeGreaterThan(0);
    }
  });

  it('executes evaluate_riven_vs_normal via direct fallback when Worker is undefined', async () => {
    const build = createEmptyBuild(testRifle, 'Riven Check');
    const modsById = Object.fromEntries(testMods.map((m) => [m.id, m]));

    const res = await sendWorkerRequest({
      type: 'evaluate_riven_vs_normal',
      payload: {
        context: {
          item: testRifle,
          build,
          modsById,
          rivensById: { [testRiven.id]: testRiven },
          damage30: DEFAULT_DAMAGE30_CONFIG,
        },
        slotIndex: 0,
        candidateMods: testMods,
        riven: testRiven,
      },
    });

    expect(res.ok).toBe(true);
    expect(res.type).toBe('evaluate_riven_vs_normal');
    if (res.ok && res.type === 'evaluate_riven_vs_normal') {
      expect(res.result.rivenDps).toBeGreaterThan(0);
      expect(res.result.topAlternatives.length).toBeGreaterThan(0);
      expect(res.result.deltaDps).toBeGreaterThan(0);
    }
  });
});

describe('useBuilderStore Phase 2 actions', () => {
  beforeEach(async () => {
    await useBuilderStore.getState().initCatalog({
      bundle: testBundle,
      localeStrings: {},
    });
  });

  it('saves, slots, and compares a Riven against normal mods via worker fallback', async () => {
    await useBuilderStore.getState().saveRiven(testRiven);
    expect(useBuilderStore.getState().rivens).toHaveLength(1);

    useBuilderStore.getState().assignRivenToSlot(testRiven.id, 0);
    expect(useBuilderStore.getState().activeBuild?.slots[0]?.rivenId).toBe(testRiven.id);

    const comp = await useBuilderStore.getState().runRivenComparison(0, testRiven.id);
    expect(comp).not.toBeNull();
    expect(comp!.rivenDps).toBeGreaterThan(comp!.bestNormalDps);
  });

  it('runs Auto-Forma optimizer and applies polarities', async () => {
    useBuilderStore.getState().toggleReactorOrCatalyst(); // 30 cap
    useBuilderStore.getState().assignModToSlot('serration', 0);
    useBuilderStore.getState().assignModToSlot('split-chamber', 1);
    useBuilderStore.getState().assignModToSlot('vital-sense', 2);

    const result = await useBuilderStore.getState().runFormaOptimizer();
    expect(result).not.toBeNull();
    if (result && result.assignments.length > 0) {
      useBuilderStore.getState().applyFormaPolarities(result);
      expect(useBuilderStore.getState().calculation?.capacity.used).toBeLessThanOrEqual(
        result.capacityBefore,
      );
    }
  });

  it('supports Helminth, Archon Shards, and Standalone Buffs mutations', () => {
    useBuilderStore.getState().setStandaloneBuffs({ roarPercent: 0.5 });
    expect(useBuilderStore.getState().activeBuild?.standaloneBuffs?.roarPercent).toBe(0.5);

    useBuilderStore.getState().selectItem(testWarframe.id);
    useBuilderStore.getState().setHelminth({ replacedSlot: 1, abilityId: 'roar' });
    expect(useBuilderStore.getState().activeBuild?.helminth).toEqual({
      replacedSlot: 1,
      abilityId: 'roar',
    });

    useBuilderStore.getState().setArchonShard({
      slotIndex: 0,
      color: 'violet',
      tauforged: true,
      bonusId: 'violet_melee_cd',
    });
    expect(useBuilderStore.getState().activeBuild?.archonShards).toHaveLength(1);
    useBuilderStore.getState().removeArchonShard(0);
    expect(useBuilderStore.getState().activeBuild?.archonShards).toBeUndefined();
  });
});
