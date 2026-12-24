import { describe, expect, it } from 'vitest';
import type { Build, EnemyTarget, Mod, Riven, WeaponItem } from '@wf-builder/data';
import {
  MAX_AMMO_EFFICIENCY,
  UNIFORM_RIVEN_DISPOSITION,
  applyRivenSplice,
  canToggleManualLock,
  computeRivenBounds,
  evaluateWeapon,
  findAvailableSplices,
  findSpliceRecipeByPair,
  generateRivenName,
  validateRiven,
} from '../src/index.js';

function makeTestWeapon(overrides: Partial<WeaponItem> = {}): WeaponItem {
  return {
    id: 'test-rifle',
    name: 'Test Rifle',
    category: 'primary',
    subCategory: 'rifle',
    masteryReq: 8,
    polarities: [],
    attacks: [
      {
        id: 'primary',
        name: 'Primary',
        modeGroup: 'normal',
        damage: { impact: 50, puncture: 50, slash: 100 },
        critChance: 0.25,
        critMultiplier: 2.0,
        statusChance: 0.5,
        multishot: 1,
        fireRate: 2,
        magazineSize: 20,
        reloadTime: 2,
      },
    ],
    gunCo: { directScaling: 'additive', radialAffected: false, source: 'test' },
    ...overrides,
  };
}

function makeTestBuild(slots: Build['slots'] = [], extra: Partial<Build> = {}): Build {
  return {
    id: 'test-build',
    schemaVersion: 1,
    name: 'Test',
    updatedAt: 0,
    itemId: 'test-rifle',
    itemCategory: 'primary',
    itemRank: 30,
    hasReactorOrCatalyst: true,
    slots,
    arcanes: [],
    conditionalSettings: {
      activeStatusCount: 0,
      meleeComboMultiplier: 1,
      headshotRate: 0,
      includeConditionalMods: true,
      activeArcaneStacks: true,
    },
    ...extra,
  };
}

describe('Riven Uniform 1.2 Disposition, Bounds, and Validation', () => {
  it('defaults computeRivenBounds to uniform 1.2 and produces valid negative bounds', () => {
    const bounds = computeRivenBounds('rifle', undefined, '3+1');
    const dmgPos = bounds.find((b) => b.stat === 'damage' && !b.isNegative)!;
    const dmgNeg = bounds.find((b) => b.stat === 'damage' && b.isNegative)!;

    expect(UNIFORM_RIVEN_DISPOSITION).toBe(1.2);
    expect(dmgPos.min).toBeCloseTo(1.65 * 1.2 * 0.9375 * 0.9, 4);
    expect(dmgPos.max).toBeCloseTo(1.65 * 1.2 * 0.9375 * 1.1, 4);
    // Double-negative sign bug must be fixed: min < max < 0
    expect(dmgNeg.min).toBeLessThan(dmgNeg.max);
    expect(dmgNeg.max).toBeLessThan(0);
    expect(dmgNeg.min).toBeCloseTo(-1.65 * 1.2 * 0.75 * 1.1, 4);
    expect(dmgNeg.max).toBeCloseTo(-1.65 * 1.2 * 0.75 * 0.9, 4);
  });

  it('enforces max 1 manual lock and max 1 spliced trait', () => {
    const riven: Riven = {
      id: 'r1',
      name: 'Braton Test',
      weaponFamily: 'Braton',
      polarity: 'madurai',
      rank: 8,
      drain: 18,
      masteryReq: 8,
      rerolls: 0,
      stats: [
        { stat: 'damage', value: 1.5, isNegative: false, locked: true },
        { stat: 'multishot', value: 0.85, isNegative: false, locked: true },
      ],
    };

    expect(canToggleManualLock(riven, 0)).toBe(true);
    const res = validateRiven(riven, 'rifle');
    expect(res.valid).toBe(false);
    expect(res.violations.some((v) => v.reason.includes('manually locked'))).toBe(true);
  });
});

describe('Riven Splicing', () => {
  it('detects and applies elemental/ranged/melee recipes, auto-locking the spliced trait', () => {
    const riven: Riven = {
      id: 'r-splice',
      name: 'Braton Tox-Geli',
      weaponFamily: 'Braton',
      polarity: 'madurai',
      rank: 8,
      drain: 18,
      masteryReq: 8,
      rerolls: 0,
      stats: [
        { stat: 'toxin', value: 1.05, isNegative: false },
        { stat: 'cold', value: 0.95, isNegative: false },
        { stat: 'critChance', value: 1.65, isNegative: false },
        { stat: 'zoom', value: -0.5, isNegative: true },
      ],
    };

    const options = findAvailableSplices(riven, 'rifle');
    const viralOpt = options.find((o) => o.recipe.output === 'viral');
    expect(viralOpt).toBeDefined();
    expect(viralOpt!.replacesNegative).toBe(false);
    expect(viralOpt!.resultValue).toBeCloseTo(1.05, 5);

    const spliced = applyRivenSplice(
      riven,
      viralOpt!.indexA,
      viralOpt!.indexB,
      viralOpt!.recipe,
      'critMultiplier',
      1.35,
    );

    expect(spliced.stats).toHaveLength(4);
    expect(spliced.stats.filter((s) => !s.isNegative)).toHaveLength(3);
    expect(spliced.stats.filter((s) => s.isNegative)).toHaveLength(1);
    const viralStat = spliced.stats.find((s) => s.stat === 'viral')!;
    expect(viralStat.isSpliced).toBe(true);
    expect(viralStat.locked).toBe(true);
    expect(viralStat.isNegative).toBe(false);
    expect(viralStat.value).toBeCloseTo(1.05, 5);
    expect(findAvailableSplices(spliced, 'rifle')).toHaveLength(0);

    const validation = validateRiven(spliced, 'rifle');
    expect(validation.valid).toBe(true);
  });

  it('splicing with a negative trait produces a positive spliced trait and preserves 3+1 layout', () => {
    const riven: Riven = {
      id: 'r-neg-splice',
      name: 'Braton Visi-Crita',
      weaponFamily: 'Braton',
      polarity: 'madurai',
      rank: 8,
      drain: 18,
      masteryReq: 8,
      rerolls: 0,
      stats: [
        { stat: 'damage', value: 1.8, isNegative: false },
        { stat: 'critChance', value: 1.7, isNegative: false },
        { stat: 'multishot', value: 1.0, isNegative: false },
        { stat: 'zoom', value: -0.55, isNegative: true },
      ],
    };

    const wpOpt = findAvailableSplices(riven, 'rifle').find(
      (o) => o.recipe.id === 'rng-wp-dmg-zoom',
    )!;
    expect(wpOpt.replacesNegative).toBe(true);

    const spliced = applyRivenSplice(
      riven,
      wpOpt.indexA,
      wpOpt.indexB,
      wpOpt.recipe,
      'weaponRecoil',
      0.8,
    );

    expect(spliced.stats).toHaveLength(4);
    expect(spliced.stats.filter((s) => !s.isNegative)).toHaveLength(3);
    expect(spliced.stats.filter((s) => s.isNegative)).toHaveLength(1);
    const wp = spliced.stats.find((s) => s.stat === 'weakpointDamage')!;
    expect(wp.isNegative).toBe(false);
    expect(wp.locked).toBe(true);
    expect(wp.value).toBeCloseTo(1.8, 5);
    const neg = spliced.stats.find((s) => s.isNegative)!;
    expect(neg.stat).toBe('weaponRecoil');
    expect(neg.value).toBeLessThan(0);
  });

  it('supports melee-specific splicing recipes only on melee/zaw', () => {
    expect(findSpliceRecipeByPair('attackSpeed', 'meleeRange', 'melee')?.output).toBe(
      'parryAngle',
    );
    expect(findSpliceRecipeByPair('attackSpeed', 'meleeRange', 'rifle')).toBeUndefined();
    expect(findSpliceRecipeByPair('damage', 'attackSpeed', 'zaw')?.output).toBe('slamDamage');
  });
});

describe('Riven Auto-Naming', () => {
  it('generates authentic Warframe names excluding negative stats', () => {
    expect(
      generateRivenName('Braton', [
        { stat: 'damage', value: 1.9, isNegative: false },
        { stat: 'critChance', value: 1.4, isNegative: false },
        { stat: 'zoom', value: -0.5, isNegative: true },
      ]),
    ).toBe('Braton Visicron');

    expect(
      generateRivenName('Rubico', [
        { stat: 'critChance', value: 1.8, isNegative: false },
        { stat: 'damage', value: 1.5, isNegative: false },
        { stat: 'critMultiplier', value: 1.2, isNegative: false },
        { stat: 'weaponRecoil', value: -0.8, isNegative: true },
      ]),
    ).toBe('Rubico Crita-visitis');
  });
});

describe('Combat Engine: New Riven & Spliced Stats', () => {
  it('caps ammo efficiency at 75% and boosts sustained DPS', () => {
    const weapon = makeTestWeapon();
    const riven: Riven = {
      id: 'r-ammo',
      name: 'Test Effi',
      weaponFamily: 'Test Rifle',
      polarity: 'naramon',
      rank: 8,
      drain: 18,
      masteryReq: 8,
      rerolls: 0,
      stats: [
        { stat: 'ammoEfficiency', value: 1.2, isNegative: false },
        { stat: 'damage', value: 0.5, isNegative: false },
      ],
    };

    const baseEval = evaluateWeapon(weapon, makeTestBuild(), {}, {});
    const effEval = evaluateWeapon(
      weapon,
      makeTestBuild([{ slotIndex: 0, kind: 'main', rivenId: riven.id }]),
      {},
      {},
      { [riven.id]: riven },
    );

    expect(effEval.stats.ammoEfficiency).toBe(MAX_AMMO_EFFICIENCY);
    expect(effEval.stats.ammoEfficiencyCapped).toBe(true);
    expect(effEval.stats.dps.rawSustainedDps).toBeGreaterThan(
      baseEval.stats.dps.rawSustainedDps * 1.5,
    );
  });

  it('scales weakpoint damage/crit with headshotRate and statusDamage across DoTs', () => {
    const weapon = makeTestWeapon();
    const baseRiven: Riven = {
      id: 'r-wp-base',
      name: 'Test Base',
      weaponFamily: 'Test Rifle',
      polarity: 'madurai',
      rank: 8,
      drain: 18,
      masteryReq: 8,
      rerolls: 0,
      stats: [
        { stat: 'weakpointDamage', value: 1.0, isNegative: false },
        { stat: 'weakpointCritChance', value: 1.0, isNegative: false },
        { stat: 'statusDamage', value: 1.0, isNegative: false },
      ],
    };
    const enemy: EnemyTarget = {
      name: 'Corrupted Heavy Gunner',
      faction: 'corrupted',
      level: 100,
      isSteelPath: false,
      baseHealth: 10000,
      baseShield: 0,
      baseArmor: 0,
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

    const bodyShot = evaluateWeapon(
      weapon,
      makeTestBuild([{ slotIndex: 0, kind: 'main', rivenId: baseRiven.id }], {
        conditionalSettings: {
          activeStatusCount: 0,
          meleeComboMultiplier: 1,
          headshotRate: 0,
          includeConditionalMods: true,
          activeArcaneStacks: true,
        },
      }),
      {},
      {},
      { [baseRiven.id]: baseRiven },
      enemy,
    );

    const headShot = evaluateWeapon(
      weapon,
      makeTestBuild([{ slotIndex: 0, kind: 'main', rivenId: baseRiven.id }], {
        conditionalSettings: {
          activeStatusCount: 0,
          meleeComboMultiplier: 1,
          headshotRate: 1,
          includeConditionalMods: true,
          activeArcaneStacks: true,
        },
      }),
      {},
      {},
      { [baseRiven.id]: baseRiven },
      enemy,
    );

    expect(headShot.stats.critChance).toBeGreaterThan(bodyShot.stats.critChance);
    expect(headShot.stats.dps.rawBurstDps).toBeGreaterThan(bodyShot.stats.dps.rawBurstDps * 2);

    // Status damage doubles Slash DoT at headshotRate=0
    const noStatusDmg = evaluateWeapon(weapon, makeTestBuild(), {}, {}, {}, enemy);
    expect(bodyShot.stats.dotSummary!.totalDotDps).toBeCloseTo(
      noStatusDmg.stats.dotSummary!.totalDotDps * 2,
      2,
    );
  });
});

describe('Tau + IPS Combining (Bind / Marrow / Rend)', () => {
  const sensateMod: Mod = {
    id: 'sensate-rounds',
    name: 'Sensate Rounds',
    rarity: 'rare',
    polarity: 'madurai',
    baseDrain: 6,
    maxRank: 5,
    compatibleWeaponTypes: ['primary'],
    effects: [{ stat: 'tau', operation: 'additive', baseValue: 0.15, valuePerRank: 0.15, condition: 'always' }],
  };
  const slashMod: Mod = {
    id: 'sawtooth',
    name: 'Sawtooth Clip',
    rarity: 'common',
    polarity: 'naramon',
    baseDrain: 4,
    maxRank: 5,
    compatibleWeaponTypes: ['primary'],
    effects: [{ stat: 'slash', operation: 'additive', baseValue: 0.15, valuePerRank: 0.15, condition: 'always' }],
  };
  const impactMod: Mod = {
    id: 'rupture',
    name: 'Rupture',
    rarity: 'common',
    polarity: 'naramon',
    baseDrain: 4,
    maxRank: 5,
    compatibleWeaponTypes: ['primary'],
    effects: [{ stat: 'impact', operation: 'additive', baseValue: 0.15, valuePerRank: 0.15, condition: 'always' }],
  };
  const punctureMod: Mod = {
    id: 'piercing-hit',
    name: 'Piercing Hit',
    rarity: 'common',
    polarity: 'naramon',
    baseDrain: 4,
    maxRank: 5,
    compatibleWeaponTypes: ['primary'],
    effects: [{ stat: 'puncture', operation: 'additive', baseValue: 0.15, valuePerRank: 0.15, condition: 'always' }],
  };
  const modsById = {
    [sensateMod.id]: sensateMod,
    [slashMod.id]: slashMod,
    [impactMod.id]: impactMod,
    [punctureMod.id]: punctureMod,
  };

  it('keeps Tau standalone when no IPS mod is equipped', () => {
    const weapon = makeTestWeapon();
    const res = evaluateWeapon(
      weapon,
      makeTestBuild([{ slotIndex: 0, kind: 'main', modId: sensateMod.id, modRank: 5 }]),
      modsById,
    );
    expect(res.stats.damageBreakdown.direct.tau).toBeCloseTo(180, 4);
    expect(res.stats.damageBreakdown.direct.rend).toBeUndefined();
    expect(res.stats.damageBreakdown.direct.slash).toBeCloseTo(100, 4);
  });

  it('combines Tau + Slash -> Rend absorbing full base+modded Slash and recording elementalOrder', () => {
    const weapon = makeTestWeapon(); // base: 50 impact, 50 puncture, 100 slash (total 200)
    const res = evaluateWeapon(
      weapon,
      makeTestBuild([
        { slotIndex: 0, kind: 'main', modId: sensateMod.id, modRank: 5 }, // +90% Tau = 180
        { slotIndex: 1, kind: 'main', modId: slashMod.id, modRank: 5 },   // +90% Slash -> 190
      ]),
      modsById,
    );
    expect(res.stats.damageBreakdown.direct.rend).toBeCloseTo(370, 4);
    expect(res.stats.damageBreakdown.direct.tau).toBeUndefined();
    expect(res.stats.damageBreakdown.direct.slash).toBeUndefined();
    expect(res.stats.damageBreakdown.direct.impact).toBeCloseTo(50, 4);
    expect(res.stats.damageBreakdown.direct.puncture).toBeCloseTo(50, 4);
    expect(res.stats.elementalOrder.some((s) => s.damageType === 'rend')).toBe(true);
  });

  it('respects slot 1->8 order when multiple IPS mods are equipped', () => {
    const weapon = makeTestWeapon();
    const resBind = evaluateWeapon(
      weapon,
      makeTestBuild([
        { slotIndex: 0, kind: 'main', modId: impactMod.id, modRank: 5 },
        { slotIndex: 1, kind: 'main', modId: slashMod.id, modRank: 5 },
        { slotIndex: 2, kind: 'main', modId: sensateMod.id, modRank: 5 },
      ]),
      modsById,
    );
    expect(resBind.stats.damageBreakdown.direct.bind).toBeCloseTo(180 + 50 * 1.9, 4);
    expect(resBind.stats.damageBreakdown.direct.impact).toBeUndefined();
    expect(resBind.stats.damageBreakdown.direct.slash).toBeCloseTo(100 * 1.9, 4);
  });

  it('skips IPS mod whose weapon base is 0 and combines with next matching IPS mod', () => {
    const slashOnlyWeapon = makeTestWeapon({
      attacks: [
        {
          id: 'primary',
          name: 'Primary',
          modeGroup: 'normal',
          damage: { slash: 100 },
          critChance: 0.25,
          critMultiplier: 2.0,
          statusChance: 0.5,
          multishot: 1,
          fireRate: 2,
        },
      ],
    });
    const res = evaluateWeapon(
      slashOnlyWeapon,
      makeTestBuild([
        { slotIndex: 0, kind: 'main', modId: punctureMod.id, modRank: 5 }, // base puncture = 0, skip
        { slotIndex: 1, kind: 'main', modId: slashMod.id, modRank: 5 },    // base slash = 100, match!
        { slotIndex: 2, kind: 'main', modId: sensateMod.id, modRank: 5 },
      ]),
      modsById,
    );
    expect(res.stats.damageBreakdown.direct.marrow).toBeUndefined();
    expect(res.stats.damageBreakdown.direct.rend).toBeCloseTo(90 + 190, 4);
  });

  it('triggers Tau+IPS combining from positive Riven IPS stats but ignores negative IPS stats', () => {
    const weapon = makeTestWeapon();
    const posPunctureRiven: Riven = {
      id: 'r-punc',
      name: 'Test Insi',
      weaponFamily: 'Test Rifle',
      polarity: 'naramon',
      rank: 8,
      drain: 18,
      masteryReq: 8,
      rerolls: 0,
      stats: [
        { stat: 'puncture', value: 1.0, isNegative: false },
        { stat: 'damage', value: 0.5, isNegative: false },
      ],
    };
    const resPos = evaluateWeapon(
      weapon,
      makeTestBuild([
        { slotIndex: 0, kind: 'main', rivenId: posPunctureRiven.id },
        { slotIndex: 1, kind: 'main', modId: sensateMod.id, modRank: 5 },
      ]),
      modsById,
      {},
      { [posPunctureRiven.id]: posPunctureRiven },
    );
    expect(resPos.stats.damageBreakdown.direct.marrow).toBeDefined();
    expect(resPos.stats.damageBreakdown.direct.puncture).toBeUndefined();

    const negImpactRiven: Riven = {
      id: 'r-neg-imp',
      name: 'Test Neg',
      weaponFamily: 'Test Rifle',
      polarity: 'naramon',
      rank: 8,
      drain: 18,
      masteryReq: 8,
      rerolls: 0,
      stats: [
        { stat: 'damage', value: 0.5, isNegative: false },
        { stat: 'critChance', value: 0.5, isNegative: false },
        { stat: 'impact', value: -0.5, isNegative: true },
      ],
    };
    const resNeg = evaluateWeapon(
      weapon,
      makeTestBuild([
        { slotIndex: 0, kind: 'main', rivenId: negImpactRiven.id },
        { slotIndex: 1, kind: 'main', modId: sensateMod.id, modRank: 5 },
      ]),
      modsById,
      {},
      { [negImpactRiven.id]: negImpactRiven },
    );
    expect(resNeg.stats.damageBreakdown.direct.bind).toBeUndefined();
    expect(resNeg.stats.damageBreakdown.direct.tau).toBeDefined();
  });
});
