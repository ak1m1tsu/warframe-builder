import { describe, expect, it } from 'vitest';
import type {
  Build,
  EnemyTarget,
  Loadout,
  Mod,
  Riven,
  WarframeItem,
  WeaponItem,
} from '@wf-builder/data';
import {
  DEFAULT_DAMAGE30_CONFIG,
  DEFAULT_RIVEN_BASE_STAT_TABLE,
  computeDotSummary,
  computeRivenBounds,
  evaluateBuild,
  evaluateLoadout,
  evaluateRivenVsNormalMods,
  handleWorkerRequest,
  optimizePolaritiesForMinForma,
  validateRiven,
} from '../src/index.js';

function makeMod(overrides: Partial<Mod> & Pick<Mod, 'id' | 'name'>): Mod {
  return {
    uniqueName: `/Lotus/Upgrades/Mods/${overrides.id}`,
    category: 'primary',
    compatibleWeaponTypes: ['primary'],
    polarity: 'madurai',
    rarity: 'rare',
    baseDrain: 4,
    maxRank: 5,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [],
    rawDescription: '',
    i18nKey: `mods.${overrides.id}`,
    ...overrides,
  };
}

function makeWeapon(
  overrides: Partial<WeaponItem> & Pick<WeaponItem, 'id' | 'name' | 'category' | 'attacks'>,
): WeaponItem {
  return {
    uniqueName: `/Lotus/Weapons/${overrides.id}`,
    subCategory: overrides.category === 'melee' ? 'nikana' : 'rifle',
    masteryReq: 0,
    maxRank: 30,
    polarities: [],
    arcaneSlots: 1,
    i18nKey: `items.${overrides.id}`,
    sourceRef: {},
    gunCo: {
      directScaling: 'additive',
      radialAffected: false,
      source: 'test',
    },
    ...overrides,
  };
}

const ARMORED_GRINEER_2700: EnemyTarget = {
  id: 'grineer-heavy-gunner',
  name: 'Heavy Gunner (2700 Armor)',
  faction: 'grineer',
  level: 150,
  isSteelPath: true,
  baseHealth: 100000,
  baseShield: 0,
  baseArmor: 2700,
  debuffs: {
    viralStacks: 0,
    corrosiveStacks: 0,
    heatProcActive: false,
    magneticStacks: 0,
    punctureStacks: 0,
    coldStacks: 0,
    armorStripPercent: 0,
  },
};

describe('Phase 2 Golden Fixtures', () => {
  it('1. Slash bleed vs Armored Grineer bypasses 2,700 armor (90% DR) completely', () => {
    const slashOnlyRifle = makeWeapon({
      id: 'slash_rifle',
      name: 'Slash Rifle',
      category: 'primary',
      attacks: [
        {
          id: 'normal',
          name: 'Primary',
          modeGroup: 'normal',
          damage: { slash: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 1.0,
          multishot: 1,
          fireRate: 1,
          triggerType: 'auto',
        },
      ],
    });

    const build: Build = {
      id: 'b_slash',
      schemaVersion: 1,
      name: 'Slash Test',
      updatedAt: 0,
      itemId: slashOnlyRifle.id,
      itemCategory: 'primary',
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

    const res = evaluateBuild({
      item: slashOnlyRifle,
      build,
      modsById: {},
      enemy: ARMORED_GRINEER_2700,
      damage30: DEFAULT_DAMAGE30_CONFIG,
    });

    expect(res.weaponStats).toBeDefined();
    const ws = res.weaponStats!;

    // 2,700 armor => 90% DR, so direct hit DPS is 100 * 0.10 = 10
    expect(ws.enemySummary.armorDrPercent).toBeCloseTo(90, 4);
    expect(ws.dps.enemyAdjustedBurstDps).toBeCloseTo(10, 4);

    // Slash bleed: 1 proc/s * 6 ticks * (0.35 * 100) = 210 True DPS (bypasses armor!)
    expect(ws.dotSummary?.slashBypassesArmor).toBe(true);
    expect(ws.dotSummary?.byType.slash).toBeCloseTo(210, 4);
    expect(ws.dps.dotDpsBreakdown?.slash).toBeCloseTo(210, 4);
    expect(ws.dps.totalEffectiveDps).toBeCloseTo(10 + 210, 4);

    // Verify Slash bleed is identical against 0 armor vs 2,700 armor
    const unarmoredDot = computeDotSummary({
      moddedBaseDamage: 100,
      factionBonus: 0,
      effectiveCritMult: 1,
      headshotRate: 0,
      viralMult: 1,
      armorDr: 0,
      heatModBonus: 0,
      toxinModBonus: 0,
      electricModBonus: 0,
      statusDurationMult: 1,
      procsPerSecondByType: { slash: 1 },
    });
    const armoredDot = computeDotSummary({
      moddedBaseDamage: 100,
      factionBonus: 0,
      effectiveCritMult: 1,
      headshotRate: 0,
      viralMult: 1,
      armorDr: 0.9,
      heatModBonus: 0,
      toxinModBonus: 0,
      electricModBonus: 0,
      statusDurationMult: 1,
      procsPerSecondByType: { slash: 1 },
    });
    expect(armoredDot.byType.slash).toBeCloseTo(unarmoredDot.byType.slash!, 6);

    // Verify Heat IS reduced by 90% armor DR
    const unarmoredHeat = computeDotSummary({
      moddedBaseDamage: 100,
      factionBonus: 0,
      effectiveCritMult: 1,
      headshotRate: 0,
      viralMult: 1,
      armorDr: 0,
      heatModBonus: 0.9,
      toxinModBonus: 0,
      electricModBonus: 0,
      statusDurationMult: 1,
      procsPerSecondByType: { heat: 1 },
    });
    const armoredHeat = computeDotSummary({
      moddedBaseDamage: 100,
      factionBonus: 0,
      effectiveCritMult: 1,
      headshotRate: 0,
      viralMult: 1,
      armorDr: 0.9,
      heatModBonus: 0.9,
      toxinModBonus: 0,
      electricModBonus: 0,
      statusDurationMult: 1,
      procsPerSecondByType: { heat: 1 },
    });
    expect(armoredHeat.byType.heat).toBeCloseTo(unarmoredHeat.byType.heat! * 0.1, 6);
  });

  it('2. Bane faction double-dip on DoT (+55% => 1.55x direct, 2.4025x DoT)', () => {
    const primedBane = makeMod({
      id: 'primed_bane_grineer',
      name: 'Primed Bane of Grineer',
      baseDrain: 4,
      maxRank: 10,
      effects: [
        {
          stat: 'factionGrineer',
          operation: 'additive',
          valuePerRank: 0.05,
          baseValue: 0.05,
          condition: 'always',
        },
      ],
    });

    const rifle = makeWeapon({
      id: 'bane_rifle',
      name: 'Bane Rifle',
      category: 'primary',
      attacks: [
        {
          id: 'normal',
          name: 'Primary',
          modeGroup: 'normal',
          damage: { slash: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 1.0,
          multishot: 1,
          fireRate: 1,
          triggerType: 'auto',
        },
      ],
    });

    const baseBuild: Build = {
      id: 'b_no_bane',
      schemaVersion: 1,
      name: 'No Bane',
      updatedAt: 0,
      itemId: rifle.id,
      itemCategory: 'primary',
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

    const baneBuild: Build = {
      ...baseBuild,
      id: 'b_with_bane',
      slots: [{ slotIndex: 0, kind: 'main', modId: primedBane.id, modRank: 10 }],
    };

    const resBase = evaluateBuild({
      item: rifle,
      build: baseBuild,
      modsById: { [primedBane.id]: primedBane },
      enemy: ARMORED_GRINEER_2700,
    });
    const resBane = evaluateBuild({
      item: rifle,
      build: baneBuild,
      modsById: { [primedBane.id]: primedBane },
      enemy: ARMORED_GRINEER_2700,
    });

    const directRatio =
      resBane.weaponStats!.dps.enemyAdjustedBurstDps /
      resBase.weaponStats!.dps.enemyAdjustedBurstDps;
    const dotRatio =
      resBane.weaponStats!.dotSummary!.totalDotDps /
      resBase.weaponStats!.dotSummary!.totalDotDps;

    expect(directRatio).toBeCloseTo(1.55, 4);
    expect(dotRatio).toBeCloseTo(1.55 * 1.55, 4);
    expect(resBane.weaponStats!.dotSummary!.factionDoubleDipMultiplier).toBeCloseTo(
      2.4025,
      4,
    );
  });

  it('3. 12x Melee Combo with Blood Rush & Weeping Wounds + Heavy Attack/Tennokai + Stance forced Slash procs', () => {
    const bloodRush = makeMod({
      id: 'blood_rush',
      name: 'Blood Rush',
      category: 'melee',
      compatibleWeaponTypes: ['melee'],
      baseDrain: 4,
      maxRank: 10,
      effects: [
        {
          stat: 'critChance',
          operation: 'additive',
          valuesByRank: [0.036, 0.072, 0.109, 0.145, 0.181, 0.218, 0.254, 0.29, 0.327, 0.363, 0.4],
          condition: 'combo_multiplier',
        },
      ],
    });

    const weepingWounds = makeMod({
      id: 'weeping_wounds',
      name: 'Weeping Wounds',
      category: 'melee',
      compatibleWeaponTypes: ['melee'],
      baseDrain: 4,
      maxRank: 5,
      effects: [
        {
          stat: 'statusChance',
          operation: 'additive',
          valuesByRank: [0.066, 0.133, 0.2, 0.266, 0.333, 0.4],
          condition: 'combo_multiplier',
        },
      ],
    });

    const trueSteel = makeMod({
      id: 'true_steel',
      name: 'True Steel',
      category: 'melee',
      compatibleWeaponTypes: ['melee'],
      baseDrain: 4,
      maxRank: 5,
      effects: [
        {
          stat: 'critChance',
          operation: 'additive',
          valuesByRank: [0.2, 0.4, 0.6, 0.8, 1.0, 1.2],
          condition: 'always',
        },
      ],
    });

    const stanceMod = makeMod({
      id: 'blind_justice',
      name: 'Blind Justice',
      category: 'melee',
      compatibleWeaponTypes: ['melee'],
      isStance: true,
      baseDrain: -2,
      maxRank: 3,
      stanceCombos: [
        {
          name: 'Destined Path',
          inputType: 'neutral',
          hits: [
            { multiplier: 2.0, forcedProcs: ['slash'] },
            { multiplier: 3.0, forcedProcs: [] },
          ],
        },
      ],
    });

    const nikana = makeWeapon({
      id: 'nikana_prime',
      name: 'Nikana Prime',
      category: 'melee',
      subCategory: 'nikana',
      attacks: [
        {
          id: 'normal',
          name: 'Normal Strike',
          modeGroup: 'normal',
          damage: { impact: 100 }, // No innate slash — slash DoT must come from forced stance proc!
          critChance: 0.25,
          critMultiplier: 2.4,
          statusChance: 0.2,
          multishot: 1,
          fireRate: 1.0,
          triggerType: 'melee',
          melee: {
            range: 2.8,
            followThrough: 0.7,
            heavyDamageMultiplier: 6,
            heavyWindUp: 0.8,
          },
        },
        {
          id: 'heavy',
          name: 'Heavy Strike',
          modeGroup: 'heavy',
          damage: { impact: 100 },
          critChance: 0.25,
          critMultiplier: 2.4,
          statusChance: 0.2,
          multishot: 1,
          fireRate: 1.0,
          triggerType: 'melee',
          forcedProcs: ['slash'],
          melee: {
            range: 2.8,
            followThrough: 1.0,
            heavyDamageMultiplier: 6,
            heavyWindUp: 0.8,
          },
        },
      ],
    });

    const modsById = {
      [bloodRush.id]: bloodRush,
      [weepingWounds.id]: weepingWounds,
      [trueSteel.id]: trueSteel,
      [stanceMod.id]: stanceMod,
    };

    const normalComboBuild: Build = {
      id: 'b_melee_12x',
      schemaVersion: 1,
      name: '12x Combo Nikana',
      updatedAt: 0,
      itemId: nikana.id,
      itemCategory: 'melee',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      selectedAttackId: 'normal',
      slots: [
        { slotIndex: 0, kind: 'main', modId: bloodRush.id, modRank: 10 },
        { slotIndex: 1, kind: 'main', modId: weepingWounds.id, modRank: 5 },
        { slotIndex: 2, kind: 'main', modId: trueSteel.id, modRank: 5 },
        { slotIndex: 9, kind: 'stance', modId: stanceMod.id, modRank: 3 },
      ],
      arcanes: [],
      conditionalSettings: {
        activeStatusCount: 0,
        galvanizedStacks: 0,
        meleeComboMultiplier: 12,
        headshotRate: 0,
        includeConditionalMods: true,
        activeArcaneStacks: true,
      },
    };

    const normalRes = evaluateBuild({
      item: nikana,
      build: normalComboBuild,
      modsById,
      enemy: ARMORED_GRINEER_2700,
    });

    const ms = normalRes.weaponStats!.meleeSummary!;
    expect(ms.comboMultiplier).toBe(12);
    expect(ms.bloodRushBonus).toBeCloseTo(4.4, 4); // 11 * 0.40
    expect(ms.weepingWoundsBonus).toBeCloseTo(4.4, 4); // 11 * 0.40
    expect(ms.stanceMultiplier).toBeCloseTo(2.5, 4); // avg(2.0, 3.0)
    expect(ms.followThrough).toBeCloseTo(0.7, 4);

    // Crit chance = 0.25 * (1 + 4.4 + 1.2) = 1.65 (165%)
    expect(normalRes.weaponStats!.critChance).toBeCloseTo(1.65, 4);
    // Status chance = 0.20 * (1 + 4.4) = 1.08 (108%)
    expect(normalRes.weaponStats!.statusChancePerProjectile).toBeCloseTo(1.08, 4);
    // Forced Slash procs from Stance: 0.5 forced Slash procs/hit * 1.0 hit/s => positive Slash DoT
    expect(normalRes.weaponStats!.dotSummary!.procsPerSecondByType.slash).toBeCloseTo(
      0.5,
      4,
    );
    expect(normalRes.weaponStats!.dotSummary!.byType.slash!).toBeGreaterThan(0);

    // Heavy Attack + Tennokai
    const heavyTennokaiBuild: Build = {
      ...normalComboBuild,
      id: 'b_melee_heavy_tennokai',
      selectedAttackId: 'heavy',
      conditionalSettings: {
        ...normalComboBuild.conditionalSettings,
        isTennokai: true,
      },
    };

    const heavyNormalBuild: Build = {
      ...heavyTennokaiBuild,
      id: 'b_melee_heavy',
      conditionalSettings: {
        ...normalComboBuild.conditionalSettings,
        isTennokai: false,
      },
    };

    const heavyRes = evaluateBuild({ item: nikana, build: heavyNormalBuild, modsById });
    const tennokaiRes = evaluateBuild({ item: nikana, build: heavyTennokaiBuild, modsById });

    // Heavy multiplier = 12 * 6 = 72
    expect(heavyRes.weaponStats!.meleeSummary!.isHeavyAttack).toBe(true);
    expect(heavyRes.weaponStats!.meleeSummary!.isTennokai).toBe(false);
    expect(heavyRes.weaponStats!.meleeSummary!.heavyAttackMultiplier).toBeCloseTo(72, 4);
    // Heavy doubles True Steel (+1.2 -> +2.4) but NOT Blood Rush (+4.4): 0.25 * (1 + 4.4 + 2.4) = 1.95
    expect(heavyRes.weaponStats!.critChance).toBeCloseTo(1.95, 4);
    // Tennokai halves wind-up -> doubles heavy attack rate
    expect(tennokaiRes.weaponStats!.meleeSummary!.isTennokai).toBe(true);
    expect(tennokaiRes.weaponStats!.fireRate).toBeCloseTo(
      heavyRes.weaponStats!.fireRate * 2,
      4,
    );
    // Guaranteed forced Slash proc from Heavy Attack
    expect(heavyRes.weaponStats!.dotSummary!.byType.slash!).toBeGreaterThan(0);
  });

  it('4. Min-Forma Optimizer finds exact optimum and never wastes Umbra Forma when standard suffices', () => {
    const mod16Madurai = makeMod({
      id: 'm_16_mad',
      name: 'Heavy Madurai 16',
      polarity: 'madurai',
      baseDrain: 6,
      maxRank: 10,
    });
    const mod14Naramon = makeMod({
      id: 'm_14_nar',
      name: 'Heavy Naramon 14',
      polarity: 'naramon',
      baseDrain: 4,
      maxRank: 10,
    });
    const mod16Umbra = makeMod({
      id: 'm_16_umb',
      name: 'Umbral Mod 16',
      polarity: 'umbra',
      baseDrain: 6,
      maxRank: 10,
      isUmbra: true,
    });

    const rifle = makeWeapon({
      id: 'opt_rifle',
      name: 'Opt Rifle',
      category: 'primary',
      polarities: ['none', 'none', 'none', 'none', 'none'],
      attacks: [
        {
          id: 'normal',
          name: 'Primary',
          modeGroup: 'normal',
          damage: { impact: 10 },
          critChance: 0.1,
          critMultiplier: 2,
          statusChance: 0.1,
          multishot: 1,
          fireRate: 1,
          triggerType: 'auto',
        },
      ],
    });

    const modsById = {
      [mod16Madurai.id]: mod16Madurai,
      [mod14Naramon.id]: mod14Naramon,
      [mod16Umbra.id]: mod16Umbra,
    };

    // Total drain without forma: 16 + 16 + 16 + 14 + 14 = 76 (> 60 max capacity)
    // Savings per slot: mad=8, mad=8, umb=8, nar=7, nar=7
    // Deficit = 16 -> Minimum 2 Forma!
    // Even with allowUmbraForma=true, picking the 2 Madurai mods (8+8=16) uses 0 Umbra Forma!
    const build: Build = {
      id: 'b_opt',
      schemaVersion: 1,
      name: 'Overcap Build',
      updatedAt: 0,
      itemId: rifle.id,
      itemCategory: 'primary',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [
        { slotIndex: 0, kind: 'main', modId: mod16Madurai.id, modRank: 10 },
        { slotIndex: 1, kind: 'main', modId: mod16Madurai.id, modRank: 10 },
        { slotIndex: 2, kind: 'main', modId: mod16Umbra.id, modRank: 10 },
        { slotIndex: 3, kind: 'main', modId: mod14Naramon.id, modRank: 10 },
        { slotIndex: 4, kind: 'main', modId: mod14Naramon.id, modRank: 10 },
      ],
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

    const opt = optimizePolaritiesForMinForma(rifle, build, modsById, {}, {
      allowUmbraForma: true,
      allowOmniForma: true,
    });

    expect(opt.feasible).toBe(true);
    expect(opt.formaCount).toBe(2);
    expect(opt.standardFormaCount).toBe(2);
    expect(opt.umbraFormaCount).toBe(0); // Never wastes Umbra Forma when standard suffices!
    expect(opt.capacityBefore).toBe(76);
    expect(opt.capacityAfter).toBe(60);
    expect(opt.capacityAfter).toBeLessThanOrEqual(opt.maxCapacity);
  });

  it('5. Linked Loadout & Exalted Ability Strength inheritance (multiplicative Exalted Blade vs additive Mesa Regulators + Helminth Roar)', () => {
    const intensify = makeMod({
      id: 'intensify',
      name: 'Intensify',
      category: 'warframe',
      compatibleWeaponTypes: ['warframe'],
      baseDrain: 6,
      maxRank: 5,
      effects: [
        {
          stat: 'abilityStrength',
          operation: 'additive',
          valuesByRank: [0.05, 0.1, 0.15, 0.2, 0.25, 0.3],
          condition: 'always',
        },
      ],
    });

    const serration = makeMod({
      id: 'serration',
      name: 'Serration',
      category: 'primary',
      compatibleWeaponTypes: ['primary', 'secondary', 'exalted'],
      baseDrain: 4,
      maxRank: 10,
      effects: [
        {
          stat: 'damage',
          operation: 'additive',
          valuesByRank: [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.05, 1.2, 1.35, 1.5, 1.65],
          condition: 'always',
        },
      ],
    });

    const wf: WarframeItem = {
      id: 'excalibur_umbral_test',
      uniqueName: '/Lotus/Powersuits/Excalibur',
      name: 'Excalibur',
      category: 'warframe',
      subCategory: 'warframe',
      masteryReq: 0,
      maxRank: 30,
      polarities: [],
      arcaneSlots: 2,
      i18nKey: 'items.excalibur',
      sourceRef: {},
      baseStats: { health: 100, shield: 100, armor: 225, energy: 200, sprintSpeed: 1.0 },
      rank30Stats: { health: 300, shield: 300, armor: 225, energy: 450, sprintSpeed: 1.0 },
      passive: { description: '' },
      abilities: [
        {
          id: 'slash_dash',
          name: 'Slash Dash',
          slot: 1,
          description: '',
          energyCost: 25,
          isHelminth: false,
          baseStats: { damage: 250 },
          scaling: { damage: 'strength' },
        },
      ],
    };

    const primary = makeWeapon({
      id: 'braton',
      name: 'Braton',
      category: 'primary',
      attacks: [
        {
          id: 'normal',
          name: 'Primary',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
          triggerType: 'auto',
        },
      ],
    });

    const exaltedBlade = makeWeapon({
      id: 'exalted_blade',
      name: 'Exalted Blade',
      category: 'exalted',
      exaltedStrengthMode: 'multiplicative',
      attacks: [
        {
          id: 'normal',
          name: 'Slash Wave',
          modeGroup: 'normal',
          damage: { slash: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
          triggerType: 'melee',
        },
      ],
    });

    const regulators = makeWeapon({
      id: 'regulators',
      name: 'Regulators',
      category: 'exalted',
      exaltedStrengthMode: 'additive_regulators',
      attacks: [
        {
          id: 'normal',
          name: 'Peacemaker',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
          triggerType: 'auto',
        },
      ],
    });

    const wfBuild: Build = {
      id: 'b_wf',
      schemaVersion: 1,
      name: 'WF with Roar + Shards',
      updatedAt: 0,
      itemId: wf.id,
      itemCategory: 'warframe',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [{ slotIndex: 0, kind: 'main', modId: intensify.id, modRank: 5 }],
      arcanes: [],
      helminth: { replacedSlot: 1, abilityId: 'roar_helminth' },
      archonShards: [
        { slotIndex: 0, color: 'crimson', tauforged: false, bonusId: 'crimson_strength' }, // +10% str => 1.4x total
        { slotIndex: 1, color: 'emerald', tauforged: true, bonusId: 'emerald_corrosive_stacks' }, // +3 max corr => 13
        { slotIndex: 2, color: 'azure', tauforged: true, bonusId: 'azure_energy' }, // +75 energy => 525 (>= 500!)
        { slotIndex: 3, color: 'violet', tauforged: false, bonusId: 'violet_melee_crit_damage' }, // +25% doubled => +50%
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

    const primaryBuild: Build = {
      id: 'b_pri',
      schemaVersion: 1,
      name: 'Braton',
      updatedAt: 0,
      itemId: primary.id,
      itemCategory: 'primary',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [],
      arcanes: [],
      conditionalSettings: wfBuild.conditionalSettings,
    };

    const bladeBuild: Build = {
      ...primaryBuild,
      id: 'b_blade',
      itemId: exaltedBlade.id,
      itemCategory: 'exalted',
      slots: [{ slotIndex: 0, kind: 'main', modId: serration.id, modRank: 10 }],
    };

    const regBuild: Build = {
      ...primaryBuild,
      id: 'b_reg',
      itemId: regulators.id,
      itemCategory: 'exalted',
      slots: [{ slotIndex: 0, kind: 'main', modId: serration.id, modRank: 10 }],
    };

    const loadout: Loadout = {
      id: 'l_1',
      schemaVersion: 1,
      name: 'Linked Loadout',
      updatedAt: 0,
      warframeBuildId: wfBuild.id,
      primaryBuildId: primaryBuild.id,
      exaltedBuildIds: {
        exalted_blade: bladeBuild.id,
        regulators: regBuild.id,
      },
      activeAbilityBuffs: [],
    };

    const result = evaluateLoadout({
      loadout,
      buildsById: {
        [wfBuild.id]: wfBuild,
        [primaryBuild.id]: primaryBuild,
        [bladeBuild.id]: bladeBuild,
        [regBuild.id]: regBuild,
      },
      itemsById: {
        [wf.id]: wf,
        [primary.id]: primary,
        [exaltedBlade.id]: exaltedBlade,
        [regulators.id]: regulators,
      },
      modsById: {
        [intensify.id]: intensify,
        [serration.id]: serration,
      },
    });

    // Strength = 1.0 + 0.30 (Intensify) + 0.10 (Crimson shard) = 1.40
    expect(result.abilityStrength).toBeCloseTo(1.4, 4);
    // Helminth Roar (0.30 base * 1.40 = 0.42 => 1.42x) flows into Primary!
    expect(result.derivedWeaponBuffs.roarPercent).toBeCloseTo(0.42, 4);
    expect(result.primary!.weaponStats!.dps.rawBurstDps).toBeCloseTo(100 * 1.42, 4);
    // Emerald Tauforged raises Corrosive max stacks from 10 to 13
    expect(result.corrosiveMaxStacks).toBe(13);
    // Warframe energy = 450 + 75 = 525 (>= 500)
    expect(result.warframe!.warframeStats!.energy).toBe(525);
    // Helminth replaced slot 1
    expect(result.warframe!.warframeStats!.abilities[0]!.id).toBe('roar_helminth');

    // Exalted Blade (multiplicative): 100 * 1.40 * (1 + 1.65) * 1.42
    const expectedBlade = 100 * 1.4 * 2.65 * 1.42;
    expect(result.exalted.exalted_blade!.weaponStats!.dps.rawBurstDps).toBeCloseTo(
      expectedBlade,
      3,
    );

    // Mesa's Regulators (additive_regulators): 100 * (1 + 1.65 + 1.5 * 1.40) * 1.42
    const expectedRegulators = 100 * (1 + 1.65 + 2.1) * 1.42;
    expect(result.exalted.regulators!.weaponStats!.dps.rawBurstDps).toBeCloseTo(
      expectedRegulators,
      3,
    );
  });

  it('6. Riven disposition bounds validation & Riven vs Best Normal Mod evaluator + Worker protocol', () => {
    const disposition = 1.0;
    const bounds = computeRivenBounds(
      'rifle',
      disposition,
      '2+1',
      DEFAULT_RIVEN_BASE_STAT_TABLE,
      ['damage', 'critChance', 'reloadSpeed'],
    );
    const dmgBound = bounds.find((b) => b.stat === 'damage' && !b.isNegative)!;
    expect(dmgBound.min).toBeCloseTo(1.65 * 1.2375 * 0.9, 4);
    expect(dmgBound.max).toBeCloseTo(1.65 * 1.2375 * 1.1, 4);

    const validRiven: Riven = {
      id: 'riv_valid',
      name: 'Rifle Geli-critata',
      weaponFamily: 'braton',
      polarity: 'madurai',
      rank: 8,
      drain: 18,
      masteryReq: 8,
      rerolls: 5,
      stats: [
        { stat: 'damage', value: 2.0, isNegative: false },
        { stat: 'critChance', value: 1.8, isNegative: false },
        { stat: 'reloadSpeed', value: -0.25, isNegative: true },
      ],
    };

    const validCheck = validateRiven(
      validRiven,
      'rifle',
      disposition,
      DEFAULT_RIVEN_BASE_STAT_TABLE,
    );
    expect(validCheck.valid).toBe(true);
    expect(validCheck.violations).toHaveLength(0);

    const invalidRiven: Riven = {
      ...validRiven,
      id: 'riv_invalid',
      stats: [
        { stat: 'damage', value: 9.9, isNegative: false }, // Way out of bounds!
        { stat: 'critChance', value: 1.8, isNegative: false },
        { stat: 'reloadSpeed', value: -0.25, isNegative: true },
      ],
    };
    const invalidCheck = validateRiven(
      invalidRiven,
      'rifle',
      disposition,
      DEFAULT_RIVEN_BASE_STAT_TABLE,
    );
    expect(invalidCheck.valid).toBe(false);
    expect(invalidCheck.violations.length).toBeGreaterThan(0);

    // Compare Riven vs Normal Mods
    const serration = makeMod({
      id: 'serration',
      name: 'Serration',
      baseDrain: 4,
      maxRank: 10,
      effects: [{ stat: 'damage', operation: 'additive', baseValue: 1.65, condition: 'always' }],
    });
    const pointStrike = makeMod({
      id: 'point_strike',
      name: 'Point Strike',
      baseDrain: 4,
      maxRank: 5,
      effects: [{ stat: 'critChance', operation: 'additive', baseValue: 1.5, condition: 'always' }],
    });

    const rifle = makeWeapon({
      id: 'braton',
      name: 'Braton',
      category: 'primary',
      disposition: 1.0,
      attacks: [
        {
          id: 'normal',
          name: 'Primary',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0.25,
          critMultiplier: 2.0,
          statusChance: 0.1,
          multishot: 1,
          fireRate: 5,
          triggerType: 'auto',
        },
      ],
    });

    const build: Build = {
      id: 'b_riv',
      schemaVersion: 1,
      name: 'Riven Test',
      updatedAt: 0,
      itemId: rifle.id,
      itemCategory: 'primary',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [{ slotIndex: 0, kind: 'main', rivenId: validRiven.id }],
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

    const comparison = evaluateRivenVsNormalMods(
      {
        item: rifle,
        build,
        modsById: { [serration.id]: serration, [pointStrike.id]: pointStrike },
        rivensById: { [validRiven.id]: validRiven },
      },
      0,
      [serration, pointStrike],
      validRiven,
    );

    expect(comparison.bestNormalModId).toBe('serration');
    expect(comparison.rivenDps).toBeGreaterThan(comparison.bestNormalDps);
    expect(comparison.deltaDps).toBeGreaterThan(0);
    expect(comparison.topAlternatives).toHaveLength(2);

    // Pure Worker protocol dispatcher round-trip
    const workerRes = handleWorkerRequest({
      id: 'req-1',
      type: 'evaluate_riven_vs_normal',
      payload: {
        context: {
          item: rifle,
          build,
          modsById: { [serration.id]: serration, [pointStrike.id]: pointStrike },
          rivensById: { [validRiven.id]: validRiven },
        },
        slotIndex: 0,
        candidateMods: [serration, pointStrike],
        riven: validRiven,
      },
    });
    expect(workerRes.ok).toBe(true);
    if (workerRes.ok && workerRes.type === 'evaluate_riven_vs_normal') {
      expect(workerRes.result.bestNormalModId).toBe('serration');
      expect(workerRes.result.rivenDps).toBeCloseTo(comparison.rivenDps, 4);
    }
  });
});
