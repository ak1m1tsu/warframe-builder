import { describe, expect, it } from 'vitest';
import type { Arcane, Build, Mod, ModularPart, WarframeItem } from '@wf-builder/data';
import {
  assembleKitgun,
  assembleZaw,
  computeShieldGateDuration,
  evaluateBuild,
  evaluateEnergyEconomy,
  evaluateSurvivability,
  evaluateWarframe,
} from '../src/index.js';

function makeBuild(overrides: Partial<Build> = {}): Build {
  return {
    id: 'build_p3',
    name: 'Phase 3 Build',
    itemId: 'frame_test',
    itemCategory: 'warframe',
    itemRank: 30,
    hasReactorOrCatalyst: true,
    formaCount: 0,
    slots: [],
    arcanes: [],
    archonShards: [],
    conditionalSettings: {
      activeConditions: [],
      killStacks: 0,
      comboCount: 0,
      heavyAttackMode: false,
      tennokaiMode: false,
      incarnonFormActive: false,
    },
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

function makeMod(overrides: Partial<Mod> & Pick<Mod, 'id' | 'name'>): Mod {
  return {
    uniqueName: `/Lotus/Upgrades/Mods/Warframe/${overrides.id}`,
    category: 'warframe',
    compatName: 'Warframe',
    rarity: 'rare',
    polarity: 'naramon',
    baseDrain: 4,
    maxRank: 10,
    isExilus: false,
    isAuraOrStance: false,
    isAugment: false,
    isRiven: false,
    i18nKey: `mod.${overrides.id}`,
    effects: [],
    ...overrides,
  };
}

const TEST_FRAME: WarframeItem = {
  id: 'frame_test',
  uniqueName: '/Lotus/Powersuits/TestFrame',
  name: 'TestFrame',
  category: 'warframe',
  subCategory: 'warframe',
  masteryReq: 0,
  maxRank: 30,
  polarities: [],
  arcaneSlots: 2,
  i18nKey: 'frame.test',
  sourceRef: {},
  baseStats: { health: 100, shield: 150, armor: 300, energy: 100, sprintSpeed: 1.0 },
  rank30Stats: { health: 300, shield: 450, armor: 300, energy: 150, sprintSpeed: 1.0 },
  passive: { description: '' },
  abilities: [
    {
      id: 'ab_1',
      name: 'Ability 1',
      slot: 1,
      description: '',
      energyCost: 25,
      isHelminth: false,
      baseStats: {},
      scaling: {},
    },
    {
      id: 'ab_4',
      name: 'Channeled 4',
      slot: 4,
      description: '',
      energyCost: 50,
      drainPerSecond: 4,
      isHelminth: false,
      baseStats: {},
      scaling: {},
    },
  ],
};

describe('Phase 3 Golden Fixtures: Survivability, Energy Economy, Modular Weapons', () => {
  it('Golden 1: Warframe EHP with Armor (armor/(armor+300)) + multiplicative DR stacking (Eclipse 90% + Adaptation + Shield innate 50%)', () => {
    const adaptation = makeMod({
      id: 'adaptation',
      name: 'Adaptation',
      polarity: 'vazarin',
      baseDrain: 2,
      maxRank: 10,
    });

    const build = makeBuild({
      slots: [
        { slotIndex: 0, kind: 'normal', modId: adaptation.id, modRank: 10 },
      ],
    });

    const result = evaluateSurvivability({
      health: 300,
      shield: 450,
      armor: 300,
      equippedMods: [adaptation],
      build,
      extraExternalBuffs: {
        damageReductionSources: [
          { name: 'Eclipse', value: 0.9, appliesTo: 'all' },
        ],
      },
      warframeName: 'Mirage Prime',
    });

    // Armor DR = 300 / (300 + 300) = 0.5 (50%)
    expect(result.armorDrPercent).toBeCloseTo(50, 4);
    // Adaptation average DR = 0.75 * 0.90 = 0.675 (67.5%)
    expect(result.adaptationAverageDrPercent).toBeCloseTo(67.5, 4);
    expect(result.shieldInnateDrPercent).toBeCloseTo(50, 4);

    // Health DR = 1 - (1 - 0.5) * (1 - 0.675) * (1 - 0.9) = 1 - 0.01625 = 0.98375
    const expectedHealthDr = 1 - 0.5 * 0.325 * 0.1;
    expect(result.totalDrPercent).toBeCloseTo(expectedHealthDr * 100, 4);

    const expectedHealthEhp = 300 / (1 - expectedHealthDr);
    // Shield DR = 1 - (1 - 0.5 innate) * (1 - 0.675 Adaptation) * (1 - 0.9 Eclipse)
    const expectedShieldDr = 1 - 0.5 * 0.325 * 0.1;
    const expectedShieldEhp = 450 / (1 - expectedShieldDr);

    expect(result.healthEhp).toBeCloseTo(expectedHealthEhp, 2);
    expect(result.shieldEhp).toBeCloseTo(expectedShieldEhp, 2);
    expect(result.totalEhp).toBeCloseTo(expectedHealthEhp + expectedShieldEhp, 2);

    // Breakdown includes Armor, Shield Innate DR, Adaptation, Eclipse
    const names = result.drBreakdown?.map((b) => b.name) ?? [];
    expect(names).toContain('Tenno Armor');
    expect(names).toContain('Shield Innate DR');
    expect(names).toContain('Adaptation (avg 75% uptime)');
    expect(names).toContain('Eclipse');

    // Shield recharge sanity: (15 + 0.05 * 450) = 37.5/s, delay 4.0s
    expect(result.shieldRechargePerSec).toBeCloseTo(37.5, 4);
    expect(result.shieldRechargeDelaySec).toBeCloseTo(4.0, 4);
  });

  it('Golden 2: Shield Gating durations across all tiers + Hildryn + Catalyzing Shields (-80% shields -> 1.33s)', () => {
    expect(computeShieldGateDuration(0)).toBe(0);
    expect(computeShieldGateDuration(36)).toBeCloseTo(36 / 180 + 1 / 3, 5);
    expect(computeShieldGateDuration(350)).toBeCloseTo(1 + 1 / 3, 5);
    expect(computeShieldGateDuration(600)).toBeCloseTo(
      Math.pow(600 / 350, 0.65) + 1 / 3,
      5,
    );
    expect(computeShieldGateDuration(1200)).toBe(2.5);
    expect(computeShieldGateDuration(1200, { isHildryn: true })).toBe(3.5);
    expect(computeShieldGateDuration(100, { catalyzingShields: true })).toBe(1.33);

    // Integration through evaluateWarframe with Catalyzing Shields
    const catalyzingShields = makeMod({
      id: 'catalyzing_shields',
      name: 'Catalyzing Shields',
      polarity: 'vazarin',
      baseDrain: 10,
      maxRank: 5,
    });

    const build = makeBuild({
      slots: [
        { slotIndex: 0, kind: 'normal', modId: catalyzingShields.id, modRank: 5 },
      ],
    });

    const wfResult = evaluateWarframe(TEST_FRAME, build, {
      [catalyzingShields.id]: catalyzingShields,
    });

    // Base shield 450 * 0.2 = 90
    expect(wfResult.shield).toBe(90);
    expect(wfResult.survivability?.catalyzingShieldsActive).toBe(true);
    expect(wfResult.survivability?.shieldGateDurationSeconds).toBe(1.33);
    expect(wfResult.survivability?.fullShieldGateCapSeconds).toBe(2.5);
  });

  it('Golden 3: Energy Economy (Energy Nexus + Primed Flow + Amber Shard + Arcane Energize + channeled drain 25% floor)', () => {
    const energyNexus = makeMod({
      id: 'energy_nexus',
      name: 'Energy Nexus',
      polarity: 'naramon',
      baseDrain: 7,
      maxRank: 5,
    });
    const equilibrium = makeMod({
      id: 'equilibrium',
      name: 'Equilibrium',
      polarity: 'naramon',
      baseDrain: 4,
      maxRank: 10,
    });
    const primedFlow = makeMod({
      id: 'primed_flow',
      name: 'Primed Flow',
      polarity: 'naramon',
      baseDrain: 4,
      maxRank: 10,
      effects: [
        {
          stat: 'energy',
          operation: 'additive',
          condition: 'always',
          baseValue: 0.1682,
          valuePerRank: 0.1682,
        },
      ],
    });
    const arcaneEnergize: Arcane = {
      id: 'arcane_energize',
      uniqueName: '/Lotus/Upgrades/CosmeticEnhancers/Utility/GolemArcaneEnergize',
      name: 'Arcane Energize',
      category: 'warframe',
      rarity: 'legendary',
      maxRank: 5,
      i18nKey: 'arcane.energize',
      effects: [],
    };

    const build = makeBuild({
      slots: [
        { slotIndex: 0, kind: 'normal', modId: energyNexus.id, modRank: 5 },
        { slotIndex: 1, kind: 'normal', modId: equilibrium.id, modRank: 10 },
        { slotIndex: 2, kind: 'normal', modId: primedFlow.id, modRank: 10 },
      ],
      arcanes: [
        { slotIndex: 0, arcaneId: arcaneEnergize.id, rank: 5 },
      ],
      archonShards: [
        { slotIndex: 0, color: 'amber', tauforged: true, bonusId: 'amber_energy_orb' },
      ],
    });

    const wfResult = evaluateWarframe(
      TEST_FRAME,
      build,
      {
        [energyNexus.id]: energyNexus,
        [equilibrium.id]: equilibrium,
        [primedFlow.id]: primedFlow,
      },
      { [arcaneEnergize.id]: arcaneEnergize },
    );

    // Primed Flow R10: 150 * (1 + 1.8502) ≈ 428
    expect(wfResult.energy).toBeGreaterThan(400);
    expect(wfResult.energyEconomy?.passiveRegenPerSec).toBeCloseTo(3.0, 2);
    // Orb gain: 25 * (1 + 0.75 Tauforged Amber) + 150 * 0.6 (Arcane Energize R5 avg) = 43.75 + 90 = 133.75
    expect(wfResult.energyEconomy?.effectiveOrbGain).toBeCloseTo(133.75, 2);
    expect(wfResult.energyEconomy?.equilibriumConversion).toBeCloseTo(1.1, 4);
    expect(wfResult.energyEconomy?.castsFromFullEnergy).toBeGreaterThan(0);

    // Verify channeled drain 25% floor directly with high efficiency (1.75) + high duration (3.0)
    // (2 - 1.75) / 3.0 = 0.0833 -> floored at 0.25 -> 4.0 * 0.25 = 1.0/s
    const floorEcon = evaluateEnergyEconomy({
      maxEnergy: 428,
      abilityStats: { strength: 1, duration: 3.0, efficiency: 1.75, range: 1 },
      abilities: [{ id: 'ch', name: 'Channel', energyCost: 50, drainPerSecond: 4.0 }],
      equippedMods: [],
    });
    expect(floorEcon.sustainableDrainPerSec).toBeCloseTo(1.0, 4);
    expect(floorEcon.averageAbilityCost).toBeCloseTo(12.5, 4); // 50 * 0.25
    expect(floorEcon.castsFromFullEnergy).toBe(Math.floor(428 / 12.5));
  });

  it('Golden 4: Kitgun (Sporelacer + Haymaker + Splat) & Zaw (Dokrahm + Shtung + Vargeet II Jai) assembled and fed into evaluateBuild', () => {
    const sporelacer: ModularPart = {
      id: 'sporelacer',
      name: 'Sporelacer',
      kind: 'kitgun_chamber',
      weaponKind: 'kitgun',
      slotRole: 'primary',
      damage: { impact: 20, toxin: 100 },
      critChance: 0.15,
      critMultiplier: 2.3,
      statusChance: 0.17,
      fireRate: 1.5,
      magazineSize: 12,
      reloadTime: 1.4,
      triggerType: 'semi',
      primaryDisposition: 0.85,
      secondaryDisposition: 0.65,
    };
    const haymaker: ModularPart = {
      id: 'haymaker',
      name: 'Haymaker',
      kind: 'kitgun_grip',
      weaponKind: 'kitgun',
      slotRole: 'grip',
      category: 'secondary',
      damageDelta: 30,
      fireRate: 2.17,
    };
    const splat: ModularPart = {
      id: 'splat',
      name: 'Splat',
      kind: 'kitgun_loader',
      weaponKind: 'kitgun',
      slotRole: 'loaderOrLink',
      critChanceDelta: 0.14,
      statusChanceDelta: -0.08,
      magazineSize: 18,
      reloadTime: 1.7,
    };

    const ungildedKitgun = assembleKitgun(sporelacer, haymaker, splat, false);
    const gildedKitgun = assembleKitgun(sporelacer, haymaker, splat, true);

    expect(ungildedKitgun.category).toBe('secondary');
    expect(ungildedKitgun.arcaneSlots).toBe(0);
    expect(gildedKitgun.arcaneSlots).toBe(1);
    expect(gildedKitgun.disposition).toBe(0.65);
    expect(gildedKitgun.rivenFamily).toBe('Sporelacer');

    // Gilding grants +0.10 crit chance and +0.10 status chance
    expect(gildedKitgun.attacks[0].critChance - ungildedKitgun.attacks[0].critChance).toBeCloseTo(0.1, 4);
    expect(gildedKitgun.attacks[0].statusChance - ungildedKitgun.attacks[0].statusChance).toBeCloseTo(0.1, 4);
    // Damage preserves 1:5 impact:toxin ratio while scaling total from 120 -> 150
    expect(gildedKitgun.attacks[0].damage.impact).toBeCloseTo(25, 4);
    expect(gildedKitgun.attacks[0].damage.toxin).toBeCloseTo(125, 4);
    expect(gildedKitgun.attacks[0].magazineSize).toBe(18);
    expect(gildedKitgun.attacks[0].reloadTime).toBeCloseTo(1.7, 4);

    // Feed assembled Kitgun directly into evaluateBuild(...)
    const kitgunBuild = makeBuild({
      itemId: gildedKitgun.id,
      itemCategory: 'secondary',
    });
    const kitgunCalc = evaluateBuild({
      item: gildedKitgun,
      build: kitgunBuild,
      modsById: {},
      arcanesById: {},
    });
    expect(kitgunCalc.weaponStats?.damageBreakdown.totalPerShot).toBeCloseTo(150, 2);
    expect(kitgunCalc.weaponStats?.critChance).toBeCloseTo(0.39, 4);
    expect(kitgunCalc.weaponStats?.dps.rawBurstDps).toBeGreaterThan(0);

    // Zaw: Dokrahm + Shtung + Vargeet II Jai (Gilded)
    const dokrahm: ModularPart = {
      id: 'dokrahm',
      name: 'Dokrahm',
      kind: 'zaw_strike',
      weaponKind: 'zaw',
      slotRole: 'primary',
      oneHandedSubCategory: 'scythe',
      twoHandedSubCategory: 'heavy_blade',
      damage: { impact: 20, puncture: 30, slash: 50 },
      critChance: 0.18,
      critMultiplier: 2.0,
      statusChance: 0.18,
      attackSpeed: 0.92,
      range: 3.0,
      disposition: 0.8,
    };
    const shtung: ModularPart = {
      id: 'shtung',
      name: 'Shtung',
      kind: 'zaw_grip',
      weaponKind: 'zaw',
      slotRole: 'grip',
      isTwoHanded: true,
      damageDelta: 80,
      attackSpeedDelta: -0.17,
    };
    const vargeetIIJai: ModularPart = {
      id: 'vargeet_ii_jai',
      name: 'Vargeet II Jai',
      kind: 'zaw_link',
      weaponKind: 'zaw',
      slotRole: 'loaderOrLink',
      critChanceDelta: 0.14,
      statusChanceDelta: -0.08,
      attackSpeedDelta: 0.08,
    };

    const gildedZaw = assembleZaw(dokrahm, shtung, vargeetIIJai, true);
    expect(gildedZaw.category).toBe('melee');
    expect(gildedZaw.subCategory).toBe('heavy_blade');
    expect(gildedZaw.arcaneSlots).toBe(1);
    expect(gildedZaw.disposition).toBe(0.8);
    expect(gildedZaw.rivenFamily).toBe('Dokrahm');
    // Total damage: 100 base + 80 grip + 10 gilding = 190 preserving 20:30:50 IPS ratio
    expect(gildedZaw.attacks[0].damage.impact).toBeCloseTo(38, 4);
    expect(gildedZaw.attacks[0].damage.puncture).toBeCloseTo(57, 4);
    expect(gildedZaw.attacks[0].damage.slash).toBeCloseTo(95, 4);
    expect(gildedZaw.attacks[0].critChance).toBeCloseTo(0.42, 4);
    expect(gildedZaw.attacks[0].statusChance).toBeCloseTo(0.2, 4);

    // Feed assembled Zaw directly into evaluateBuild(...)
    const zawBuild = makeBuild({
      itemId: gildedZaw.id,
      itemCategory: 'melee',
    });
    const zawCalc = evaluateBuild({
      item: gildedZaw,
      build: zawBuild,
      modsById: {},
      arcanesById: {},
    });
    expect(zawCalc.weaponStats?.damageBreakdown.totalPerShot).toBeCloseTo(190, 2);
    expect(zawCalc.weaponStats?.critChance).toBeCloseTo(0.42, 4);
    expect(zawCalc.weaponStats?.dps.rawBurstDps).toBeGreaterThan(0);
  });
});
