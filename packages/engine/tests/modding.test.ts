import { describe, expect, it } from 'vitest';
import type { Build, Mod, WarframeItem, WeaponItem } from '@wf-builder/data';
import {
  calculateCapacity,
  combineElements,
  computeSetBonuses,
  countAppliedForma,
  evaluateBuild,
  evaluateDeltaPreview,
  evaluateEnemyDefenses,
  getNativeSlotPolarity,
  getUmbralSetMultiplier,
  resolvePolarityMatch,
  validateBuildRules,
} from '../src/index.js';
import {
  combineTauWithPhysical,
  isTauCombinedElement,
} from '../src/modding/elements.js';

function makeMod(overrides: Partial<Mod> & Pick<Mod, 'id' | 'name'>): Mod {
  return {
    uniqueName: `/Lotus/Upgrades/Mods/${overrides.id}`,
    category: 'rifle',
    compatibleWeaponTypes: ['rifle'],
    polarity: 'none',
    rarity: 'rare',
    baseDrain: 4,
    maxRank: 5,
    isAura: false,
    isStance: false,
    isExilus: false,
    effects: [],
    rawDescription: '',
    i18nKey: `mod.${overrides.id}`,
    ...overrides,
  };
}

function makeWeapon(overrides: Partial<WeaponItem> = {}): WeaponItem {
  return {
    id: 'test-rifle',
    uniqueName: '/Lotus/Weapons/TestRifle',
    name: 'Test Rifle',
    category: 'primary',
    subCategory: 'rifle',
    masteryReq: 0,
    maxRank: 30,
    polarities: ['madurai', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
    arcaneSlots: 1,
    i18nKey: 'weapon.testRifle',
    sourceRef: {},
    gunCo: {
      directScaling: 'additive',
      radialAffected: false,
      source: 'test',
    },
    attacks: [
      {
        id: 'normal',
        name: 'Primary',
        modeGroup: 'normal',
        damage: { impact: 20, puncture: 30, slash: 50 },
        critChance: 0.25,
        critMultiplier: 2.0,
        statusChance: 0.2,
        multishot: 1,
        fireRate: 10,
        magazineSize: 40,
        reloadTime: 2.0,
        triggerType: 'auto',
      },
    ],
    ...overrides,
  };
}

function makeWarframe(overrides: Partial<WarframeItem> = {}): WarframeItem {
  return {
    id: 'excalibur',
    uniqueName: '/Lotus/Powersuits/Excalibur',
    name: 'Excalibur',
    category: 'warframe',
    subCategory: 'warframe',
    masteryReq: 0,
    maxRank: 30,
    polarities: ['madurai', 'vazarin', 'none', 'none', 'none', 'none', 'none', 'none'],
    auraOrStancePolarity: 'madurai',
    exilusPolarity: 'naramon',
    arcaneSlots: 2,
    i18nKey: 'warframe.excalibur',
    sourceRef: {},
    baseStats: { health: 100, shield: 100, armor: 225, energy: 100, sprintSpeed: 1.0 },
    rank30Stats: { health: 370, shield: 370, armor: 240, energy: 150, sprintSpeed: 1.0 },
    passive: { description: 'Sword damage +10%' },
    abilities: [
      {
        id: 'slash-dash',
        name: 'Slash Dash',
        slot: 1,
        description: '',
        energyCost: 25,
        isHelminth: false,
        baseStats: { damage: 250, range: 12 },
        scaling: { damage: 'strength', range: 'range' },
      },
    ],
    ...overrides,
  };
}

function makeBuild(overrides: Partial<Build> = {}): Build {
  return {
    id: 'b1',
    schemaVersion: 1,
    name: 'Test Build',
    updatedAt: 0,
    itemId: 'test-rifle',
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
    ...overrides,
  };
}

describe('capacity & polarities', () => {
  it('supports rank 0-30 standard, Reactor/Catalyst x2 (60), and rank 40 adversary (80)', () => {
    const std = makeWeapon({ maxRank: 30 });
    expect(
      calculateCapacity(std, makeBuild({ itemRank: 30, hasReactorOrCatalyst: false }), {}).max,
    ).toBe(30);
    expect(
      calculateCapacity(std, makeBuild({ itemRank: 30, hasReactorOrCatalyst: true }), {}).max,
    ).toBe(60);
    expect(
      calculateCapacity(std, makeBuild({ itemRank: 15, hasReactorOrCatalyst: true }), {}).max,
    ).toBe(30);

    const kuva = makeWeapon({ maxRank: 40, isAdversary: true });
    expect(
      calculateCapacity(kuva, makeBuild({ itemRank: 40, hasReactorOrCatalyst: false }), {}).max,
    ).toBe(40);
    expect(
      calculateCapacity(kuva, makeBuild({ itemRank: 40, hasReactorOrCatalyst: true }), {}).max,
    ).toBe(80);
  });

  it('matches Omni against all non-Umbra polarities and mismatches Umbra', () => {
    expect(resolvePolarityMatch('omni', 'madurai')).toBe('omni');
    expect(resolvePolarityMatch('omni', 'vazarin')).toBe('omni');
    expect(resolvePolarityMatch('omni', 'naramon')).toBe('omni');
    expect(resolvePolarityMatch('omni', 'zenurik')).toBe('omni');
    expect(resolvePolarityMatch('omni', 'umbra')).toBe('mismatch');
    expect(resolvePolarityMatch('omni', 'none')).toBe('neutral');
  });

  it('matches Umbra only with Umbra and mismatches non-Umbra', () => {
    expect(resolvePolarityMatch('umbra', 'umbra')).toBe('match');
    expect(resolvePolarityMatch('umbra', 'madurai')).toBe('mismatch');
    expect(resolvePolarityMatch('umbra', 'vazarin')).toBe('mismatch');
    expect(resolvePolarityMatch('umbra', 'none')).toBe('neutral');
  });

  it('applies Aura/Stance capacity bonus (match x2, neutral x1, mismatch round*0.8)', () => {
    const frame = makeWarframe({ auraOrStancePolarity: 'madurai' });
    const auraMatch = makeMod({
      id: 'steel-charge',
      name: 'Steel Charge',
      isAura: true,
      polarity: 'madurai',
      baseDrain: 4,
      maxRank: 5,
    });
    const auraMismatch = makeMod({
      id: 'corrosive-projection',
      name: 'Corrosive Projection',
      isAura: true,
      polarity: 'naramon',
      baseDrain: 2,
      maxRank: 5,
    });
    const auraNeutral = makeMod({
      id: 'corrosive-projection-n',
      name: 'Corrosive Projection',
      isAura: true,
      polarity: 'naramon',
      baseDrain: 2,
      maxRank: 5,
    });

    const capMatch = calculateCapacity(
      frame,
      makeBuild({
        itemCategory: 'warframe',
        slots: [{ slotIndex: 8, kind: 'aura', modId: auraMatch.id, modRank: 5 }],
      }),
      { [auraMatch.id]: auraMatch },
    );
    // raw 9 * 2 = +18 -> 60 + 18 = 78
    expect(capMatch.max).toBe(78);

    const capMismatch = calculateCapacity(
      frame,
      makeBuild({
        itemCategory: 'warframe',
        slots: [{ slotIndex: 8, kind: 'aura', modId: auraMismatch.id, modRank: 5 }],
      }),
      { [auraMismatch.id]: auraMismatch },
    );
    // raw 7 * 0.8 = 5.6 -> round = +6 -> 60 + 6 = 66
    expect(capMismatch.max).toBe(66);

    const frameNoAuraPol = makeWarframe({ auraOrStancePolarity: 'none' });
    const capNeutral = calculateCapacity(
      frameNoAuraPol,
      makeBuild({
        itemCategory: 'warframe',
        slots: [{ slotIndex: 8, kind: 'aura', modId: auraNeutral.id, modRank: 5 }],
      }),
      { [auraNeutral.id]: auraNeutral },
    );
    expect(capNeutral.max).toBe(67);
  });

  it('applies slot polarity drain (match ceil/2, mismatch round*1.25) and rank slider', () => {
    const weapon = makeWeapon({
      polarities: ['madurai', 'vazarin', 'none'],
    });
    const mod = makeMod({
      id: 'serration',
      name: 'Serration',
      polarity: 'madurai',
      baseDrain: 4,
      maxRank: 10,
    });

    // Rank 10 -> raw 14
    const capMatch = calculateCapacity(
      weapon,
      makeBuild({ slots: [{ slotIndex: 0, kind: 'main', modId: mod.id, modRank: 10 }] }),
      { [mod.id]: mod },
    );
    expect(capMatch.used).toBe(7); // ceil(14/2)

    // Rank 9 -> raw 13 -> ceil(13/2) = 7
    const capOddMatch = calculateCapacity(
      weapon,
      makeBuild({ slots: [{ slotIndex: 0, kind: 'main', modId: mod.id, modRank: 9 }] }),
      { [mod.id]: mod },
    );
    expect(capOddMatch.used).toBe(7);

    // Mismatch on slot 1 (vazarin vs madurai): round(14 * 1.25) = 18
    const capMismatch = calculateCapacity(
      weapon,
      makeBuild({ slots: [{ slotIndex: 1, kind: 'main', modId: mod.id, modRank: 10 }] }),
      { [mod.id]: mod },
    );
    expect(capMismatch.used).toBe(18);
  });

  it('estimates minimum Forma required when over capacity', () => {
    const weapon = makeWeapon({ polarities: ['none', 'none', 'none', 'none'] });
    const bigMod = makeMod({
      id: 'primed-m',
      name: 'Primed Mod',
      polarity: 'madurai',
      baseDrain: 6,
      maxRank: 10, // raw 16, neutral 16, polarized 8 (saves 8)
    });
    const build = makeBuild({
      itemRank: 30,
      hasReactorOrCatalyst: false, // max 30
      slots: [
        { slotIndex: 0, kind: 'main', modId: 'm1', modRank: 10 },
        { slotIndex: 1, kind: 'main', modId: 'm2', modRank: 10 },
        { slotIndex: 2, kind: 'main', modId: 'm3', modRank: 10 }, // used 48 vs 30 (deficit 18)
      ],
    });
    const mods = {
      m1: { ...bigMod, id: 'm1' },
      m2: { ...bigMod, id: 'm2' },
      m3: { ...bigMod, id: 'm3' },
    };
    const cap = calculateCapacity(weapon, build, mods);
    expect(cap.isOverCapacity).toBe(true);
    expect(cap.used).toBe(48);
    expect(cap.max).toBe(30);
    // Polarizing 1 slot saves 8 (deficit 10), 2 saves 16 (deficit 2), 3 saves 24 (deficit -6)
    expect(cap.formaRequiredEstimate).toBe(3);
  });

  it('excludes unpolarized (none) mods from formaRequiredEstimate and counts applied Forma accurately', () => {
    const weapon = makeWeapon({
      polarities: ['madurai', 'none', 'none'],
      exilusPolarity: 'none',
    });
    const unpolarizedMod = makeMod({
      id: 'm-none',
      name: 'Unpolarized Mod',
      polarity: 'none',
      baseDrain: 6,
      maxRank: 10, // raw 16
    });
    const maduraiMod = makeMod({
      id: 'm-madurai',
      name: 'Madurai Mod',
      polarity: 'madurai',
      baseDrain: 6,
      maxRank: 10, // raw 16, neutral 16, matched 8 (saves 8)
    });

    const overCapBuild = makeBuild({
      itemRank: 30,
      hasReactorOrCatalyst: false, // max 30
      slots: [
        { slotIndex: 0, kind: 'main', modId: 'm-none', modRank: 10 }, // 16 (cannot be forma'd)
        { slotIndex: 1, kind: 'main', modId: 'm-madurai', modRank: 10 }, // 16 (saves 8)
      ],
    });
    const cap = calculateCapacity(weapon, overCapBuild, {
      'm-none': unpolarizedMod,
      'm-madurai': maduraiMod,
    });
    expect(cap.used).toBe(32);
    expect(cap.max).toBe(30);
    expect(cap.formaRequiredEstimate).toBe(1);

    // Only the Madurai mod can save drain; an unpolarized mod alone yields 0 forma candidates
    const onlyUnpolarized = calculateCapacity(
      weapon,
      makeBuild({
        itemRank: 30,
        hasReactorOrCatalyst: false,
        slots: [
          { slotIndex: 0, kind: 'main', modId: 'm-none-1', modRank: 10 },
          { slotIndex: 1, kind: 'main', modId: 'm-none-2', modRank: 10 },
        ],
      }),
      {
        'm-none-1': { ...unpolarizedMod, id: 'm-none-1' },
        'm-none-2': { ...unpolarizedMod, id: 'm-none-2' },
      },
    );
    expect(onlyUnpolarized.isOverCapacity).toBe(true);
    expect(onlyUnpolarized.formaRequiredEstimate).toBe(0);

    // Native polarity helper & applied Forma counter
    expect(getNativeSlotPolarity(weapon, { slotIndex: 0, kind: 'main' })).toBe('madurai');
    expect(getNativeSlotPolarity(weapon, { slotIndex: 1, kind: 'main' })).toBe('none');
    expect(
      countAppliedForma(
        weapon,
        makeBuild({
          slots: [
            { slotIndex: 0, kind: 'main', polarityOverride: 'madurai' }, // same as native -> 0
            { slotIndex: 1, kind: 'main', polarityOverride: 'vazarin' }, // changed -> +1
            { slotIndex: 8, kind: 'exilus', polarityOverride: 'naramon' }, // changed -> +1
            { slotIndex: 2, kind: 'main' }, // no override -> 0
          ],
        }),
      ),
    ).toBe(2);
  });
});

describe('elemental combining (slot 1->8 + Valence-last)', () => {
  it('combines all 6 base element pairs correctly', () => {
    const pairs: Array<['heat' | 'cold' | 'electricity' | 'toxin', 'heat' | 'cold' | 'electricity' | 'toxin', string]> = [
      ['heat', 'cold', 'blast'],
      ['heat', 'electricity', 'radiation'],
      ['heat', 'toxin', 'gas'],
      ['cold', 'electricity', 'magnetic'],
      ['cold', 'toxin', 'viral'],
      ['electricity', 'toxin', 'corrosive'],
    ];
    for (const [a, b, expected] of pairs) {
      const res = combineElements(
        {},
        [
          { source: 'slot:0', damageType: a, value: 60 },
          { source: 'slot:1', damageType: b, value: 60 },
        ],
        [],
        undefined,
      );
      expect(res.damageMap[expected as keyof typeof res.damageMap]).toBe(120);
      expect(res.elementalOrder).toHaveLength(2);
    }
  });

  it('applies innate base & Valence last while keeping innate combined independent', () => {
    const res = combineElements(
      {},
      [
        { source: 'slot:0:CryoRounds', damageType: 'cold', value: 90 },
        { source: 'slot:1:Hellfire', damageType: 'heat', value: 90 },
      ],
      [{ source: 'innate:electricity', damageType: 'electricity', value: 50 }],
      { source: 'valence:toxin', damageType: 'toxin', value: 60 },
      [{ source: 'innate:radiation', damageType: 'radiation', value: 40, standalone: true }],
    );

    // Cold + Heat (slot 0 + 1) => Blast (180)
    // Innate Electricity + Valence Toxin => Corrosive (110)
    // Innate Radiation stays independent (40)
    expect(res.damageMap.blast).toBe(180);
    expect(res.damageMap.corrosive).toBe(110);
    expect(res.damageMap.radiation).toBe(40);
    expect(res.elementalOrder.map((s) => s.source)).toEqual([
      'slot:0:CryoRounds',
      'slot:1:Hellfire',
      'innate:electricity',
      'valence:toxin',
      'innate:radiation',
    ]);
  });

  it('merges repeated base elements into their first-seen combined pair', () => {
    const res = combineElements(
      {},
      [
        { source: 'slot:0', damageType: 'electricity', value: 90 },
        { source: 'slot:1', damageType: 'toxin', value: 90 },
        { source: 'slot:2', damageType: 'electricity', value: 60 },
      ],
      [],
      undefined,
    );
    expect(res.damageMap.corrosive).toBe(240);
    expect(res.damageMap.electricity).toBeUndefined();
  });
});

describe('set mods & rule validation', () => {
  it('scales set bonuses and Umbral set multiplier', () => {
    const umbralIntensify = makeMod({
      id: 'umbral-intensify',
      name: 'Umbral Intensify',
      isUmbra: true,
      setId: 'umbral',
      setBonuses: [
        [{ stat: 'abilityStrength', operation: 'additive', baseValue: 0.11, condition: 'always' }],
        [{ stat: 'abilityStrength', operation: 'additive', baseValue: 0.22, condition: 'always' }],
        [{ stat: 'abilityStrength', operation: 'additive', baseValue: 0.33, condition: 'always' }],
      ],
    });
    const umbralVitality = makeMod({
      id: 'umbral-vitality',
      name: 'Umbral Vitality',
      isUmbra: true,
      setId: 'umbral',
      setBonuses: umbralIntensify.setBonuses,
    });
    const umbralFiber = makeMod({
      id: 'umbral-fiber',
      name: 'Umbral Fiber',
      isUmbra: true,
      setId: 'umbral',
      setBonuses: umbralIntensify.setBonuses,
    });

    const res2 = computeSetBonuses([umbralIntensify, umbralVitality]);
    expect(res2.setCounts.umbral).toBe(2);
    expect(res2.activeSetBonusModifiers[0]?.baseValue).toBe(0.22);

    const res3 = computeSetBonuses([umbralIntensify, umbralVitality, umbralFiber]);
    expect(res3.setCounts.umbral).toBe(3);
    expect(res3.activeSetBonusModifiers[0]?.baseValue).toBe(0.33);

    expect(getUmbralSetMultiplier(1)).toBe(1.0);
    expect(getUmbralSetMultiplier(2)).toBe(1.25);
    expect(getUmbralSetMultiplier(3)).toBe(1.75);
  });

  it('emits duplicate, incompatibilityGroup, slot compatibility, and over-capacity errors', () => {
    const weapon = makeWeapon();
    const serration = makeMod({
      id: 'serration',
      name: 'Serration',
      incompatibilityGroup: 'base-damage',
      baseDrain: 10,
      maxRank: 5,
    });
    const amalgamSerration = makeMod({
      id: 'amalgam-serration',
      name: 'Amalgam Serration',
      incompatibilityGroup: 'base-damage',
      baseDrain: 10,
      maxRank: 5,
    });
    const nonExilus = makeMod({
      id: 'heavy-caliber',
      name: 'Heavy Caliber',
      isExilus: false,
      baseDrain: 10,
      maxRank: 5,
    });
    const build = makeBuild({
      hasReactorOrCatalyst: false, // max 30
      slots: [
        { slotIndex: 0, kind: 'main', modId: serration.id, modRank: 5 },
        { slotIndex: 1, kind: 'main', modId: serration.id, modRank: 5 }, // duplicate + incompat
        { slotIndex: 2, kind: 'main', modId: amalgamSerration.id, modRank: 5 }, // incompat
        { slotIndex: 9, kind: 'exilus', modId: nonExilus.id, modRank: 5 }, // non-exilus
      ],
    });
    const mods = {
      [serration.id]: serration,
      [amalgamSerration.id]: amalgamSerration,
      [nonExilus.id]: nonExilus,
    };
    const cap = calculateCapacity(weapon, build, mods);
    const warnings = validateBuildRules(build, mods, cap);
    const codes = warnings.map((w) => w.code);

    expect(codes).toContain('DUPLICATE_MOD');
    expect(codes).toContain('INCOMPATIBLE_MODS');
    expect(codes).toContain('INVALID_EXILUS_SLOT');
    expect(codes).toContain('OVER_CAPACITY');
  });
});

describe('evaluateBuild (Warframe) & evaluateDeltaPreview', () => {
  it('evaluates Warframe stats and ability scaling', () => {
    const frame = makeWarframe();
    const intensify = makeMod({
      id: 'intensify',
      name: 'Intensify',
      polarity: 'madurai',
      baseDrain: 6,
      maxRank: 5,
      effects: [
        { stat: 'abilityStrength', operation: 'additive', valuePerRank: 0.05, condition: 'always' },
      ],
    });
    const build = makeBuild({
      itemId: frame.id,
      itemCategory: 'warframe',
      slots: [{ slotIndex: 0, kind: 'main', modId: intensify.id, modRank: 5 }],
    });
    const res = evaluateBuild({
      item: frame,
      build,
      modsById: { [intensify.id]: intensify },
    });

    expect(res.warframeStats).toBeDefined();
    expect(res.warframeStats?.abilityStats.strength).toBeCloseTo(1.3, 5);
    expect(res.warframeStats?.abilities[0]?.scaledValues.damage).toBeCloseTo(325, 2);
    expect(res.warframeStats?.survivability?.totalEhp).toBeGreaterThan(370 + 370);
  });

  it('computes accurate delta previews on mod swap/add', () => {
    const weapon = makeWeapon();
    const serration = makeMod({
      id: 'serration',
      name: 'Serration',
      polarity: 'madurai',
      baseDrain: 4,
      maxRank: 10,
      effects: [
        { stat: 'damage', operation: 'additive', valuePerRank: 0.15, condition: 'always' },
      ],
    });
    const baseBuild = makeBuild({ slots: [] });
    const nextBuild = makeBuild({
      slots: [{ slotIndex: 0, kind: 'main', modId: serration.id, modRank: 10 }],
    });

    const delta = evaluateDeltaPreview(
      { item: weapon, build: baseBuild, modsById: { [serration.id]: serration } },
      nextBuild,
    );

    expect(delta.dpsDelta).toBeGreaterThan(0);
    // +165% additive base damage on unmodded weapon => +165% DPS delta
    expect(delta.dpsDeltaPercent).toBeCloseTo(165, 2);
    expect(delta.capacityDelta).toBe(7); // ceil(14/2) on matching madurai slot 0
  });
});

describe('E2E regression fixes', () => {
  it('applies Steel Path 2.5x defense scaling and level health/shield scaling while respecting customArmor', () => {
    const weapon = makeWeapon();
    const build = makeBuild();
    const baseEnemy = {
      name: 'Grineer Heavy Gunner',
      faction: 'grineer' as const,
      level: 150,
      isSteelPath: false,
      baseHealth: 700,
      baseShield: 100,
      baseArmor: 500,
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

    const normalDef = evaluateEnemyDefenses(baseEnemy);
    const spDef = evaluateEnemyDefenses({ ...baseEnemy, isSteelPath: true });
    expect(spDef.rawArmor).toBeCloseTo(normalDef.rawArmor * 2.5, 5);
    expect(spDef.armorDrPercent).toBeGreaterThan(normalDef.armorDrPercent);
    expect(spDef.scaledHealth).toBeCloseTo(normalDef.scaledHealth * 2.5, 3);
    expect(spDef.scaledShield).toBeCloseTo(normalDef.scaledShield * 2.5, 3);
    expect(normalDef.scaledHealth).toBeGreaterThan(baseEnemy.baseHealth);

    const customDef = evaluateEnemyDefenses({
      ...baseEnemy,
      isSteelPath: true,
      customArmor: 300,
    });
    expect(customDef.rawArmor).toBe(300);

    const normalEval = evaluateBuild({ item: weapon, build, modsById: {}, enemy: baseEnemy });
    const spEval = evaluateBuild({
      item: weapon,
      build,
      modsById: {},
      enemy: { ...baseEnemy, isSteelPath: true },
    });
    expect(spEval.weaponStats!.dps.totalEffectiveDps).toBeLessThan(
      normalEval.weaponStats!.dps.totalEffectiveDps,
    );
  });

  it('excludes GunCO and warns on standalone radial attacks (radial-attack / radialRadius > 0)', () => {
    const brammaLike = makeWeapon({
      id: 'kuva-bramma',
      name: 'Kuva Bramma',
      subCategory: 'Bow',
      gunCo: { directScaling: 'additive', radialAffected: false, source: 'test' },
      attacks: [
        {
          id: 'radial-attack',
          name: 'Radial Attack',
          modeGroup: 'normal',
          damage: { blast: 839 },
          radialRadius: 8.3,
          critChance: 0.35,
          critMultiplier: 2.1,
          statusChance: 0.21,
          multishot: 1,
          fireRate: 0.667,
          triggerType: 'charge',
        },
      ],
    });
    const galvApt = makeMod({
      id: 'galvanized-aptitude',
      name: 'Galvanized Aptitude',
      effects: [{ stat: 'directDamagePerStatus', operation: 'additive', baseValue: 0.8, condition: 'always' }],
    });
    const build = makeBuild({
      selectedAttackId: 'radial-attack',
      slots: [{ slotIndex: 0, kind: 'main', modId: galvApt.id, modRank: 5 }],
      conditionalSettings: {
        activeStatusCount: 3,
        galvanizedStacks: 0,
        meleeComboMultiplier: 1,
        headshotRate: 0,
        includeConditionalMods: true,
        activeArcaneStacks: true,
      },
    });
    const res = evaluateBuild({ item: brammaLike, build, modsById: { [galvApt.id]: galvApt } });
    expect(res.weaponStats?.gunCoApplied.directBonus).toBe(0);
    expect(res.weaponStats?.gunCoApplied.radialBonus).toBe(0);
    expect(res.warnings.some((w) => w.code === 'RADIAL_GUNCO_EXCLUDED')).toBe(true);
  });

  it('activates Tennokai on heavy slam attacks and emits 1-based slot source labels', () => {
    const melee = makeWeapon({
      category: 'melee',
      subCategory: 'Sword and Shield',
      attacks: [
        {
          id: 'heavy-slam-attack',
          name: 'Heavy Slam Attack',
          modeGroup: 'slam',
          damage: { impact: 200 },
          critChance: 0.2,
          critMultiplier: 2,
          statusChance: 0.2,
          multishot: 1,
          fireRate: 1,
          triggerType: 'melee',
          melee: { range: 2.5, followThrough: 0.6, heavyDamageMultiplier: 5 },
        },
      ],
    });
    const heatMod = makeMod({
      id: 'hellfire',
      name: 'Hellfire',
      effects: [{ stat: 'heat', operation: 'additive', baseValue: 0.9, condition: 'always' }],
    });
    const build = makeBuild({
      itemCategory: 'melee',
      selectedAttackId: 'heavy-slam-attack',
      slots: [{ slotIndex: 0, kind: 'main', modId: heatMod.id, modRank: 5 }],
      conditionalSettings: {
        activeStatusCount: 0,
        galvanizedStacks: 0,
        meleeComboMultiplier: 4,
        isTennokai: true,
        headshotRate: 0,
        includeConditionalMods: true,
        activeArcaneStacks: true,
      },
    });
    const res = evaluateBuild({ item: melee, build, modsById: { [heatMod.id]: heatMod } });
    expect(res.weaponStats?.meleeSummary?.isHeavyAttack).toBe(true);
    expect(res.weaponStats?.meleeSummary?.isTennokai).toBe(true);
    expect(res.weaponStats?.elementalOrder[0]?.source).toBe('slot:1:Hellfire');
  });
});

describe('Update 45 Tau, Tau+IPS types, and factionSentient', () => {
  it('applies Sensate Tau damage mods to physical and innate-Tau (Haalvu) weapons', () => {
    const sensateRounds = makeMod({
      id: 'sensate-rounds',
      name: 'Sensate Rounds',
      polarity: 'naramon',
      baseDrain: 6,
      maxRank: 5,
      effects: [
        { stat: 'tau', operation: 'additive', baseValue: 0.15, valuePerRank: 0.15, condition: 'always' },
      ],
    });

    const physicalWeapon = makeWeapon();
    const withoutTau = evaluateBuild({
      item: physicalWeapon,
      build: makeBuild(),
      modsById: {},
    });
    const withTau = evaluateBuild({
      item: physicalWeapon,
      build: makeBuild({
        slots: [{ slotIndex: 0, kind: 'main', modId: sensateRounds.id, modRank: 5 }],
      }),
      modsById: { [sensateRounds.id]: sensateRounds },
    });

    // Base physical damage stays intact and Tau adds +90% (90) without altering IPS-only builds
    expect(withoutTau.weaponStats?.damageBreakdown.direct).toEqual({
      impact: 20,
      puncture: 30,
      slash: 50,
    });
    expect(withTau.weaponStats?.damageBreakdown.direct.tau).toBeCloseTo(90, 4);
    expect(withTau.weaponStats?.damageBreakdown.totalPerProjectile).toBeCloseTo(190, 4);
    expect(withTau.weaponStats?.statusWeighting.tau).toBeCloseTo(90 / 190, 4);

    // Haalvu (innate Tau = 33) + Sensate Rounds (+90%) -> 62.7 Tau
    const haalvu = makeWeapon({
      id: 'haalvu',
      name: 'Haalvu',
      attacks: [
        {
          id: 'normal-attack',
          name: 'Normal Attack',
          modeGroup: 'normal',
          damage: { tau: 33 },
          critChance: 0.25,
          critMultiplier: 2.5,
          statusChance: 0.19,
          multishot: 1,
          fireRate: 13,
          magazineSize: 150,
          reloadTime: 1,
          triggerType: 'auto',
        },
      ],
    });
    const haalvuWithTau = evaluateBuild({
      item: haalvu,
      build: makeBuild({
        itemId: 'haalvu',
        slots: [{ slotIndex: 0, kind: 'main', modId: sensateRounds.id, modRank: 5 }],
      }),
      modsById: { [sensateRounds.id]: sensateRounds },
    });
    expect(haalvuWithTau.weaponStats?.damageBreakdown.direct.tau).toBeCloseTo(62.7, 4);
    expect(haalvuWithTau.weaponStats?.statusWeighting.tau).toBeCloseTo(1, 5);
  });

  it('applies Kinbound factionSentient multiplier only against sentient targets', () => {
    const kinboundHornet = makeMod({
      id: 'kinbound-hornet-strike',
      name: 'Kinbound Hornet Strike',
      polarity: 'umbra',
      baseDrain: 6,
      maxRank: 10,
      effects: [
        { stat: 'damage', operation: 'additive', baseValue: 0.2, valuePerRank: 0.2, condition: 'always' },
        {
          stat: 'factionSentient',
          operation: 'multiplicative',
          baseValue: 0.03,
          valuePerRank: 0.03,
          condition: 'always',
        },
      ],
    });
    const baseDebuffs = {
      viralStacks: 0,
      corrosiveStacks: 0,
      heatProcActive: false,
      magneticStacks: 0,
      punctureStacks: 0,
      coldStacks: 0,
      armorStripPercent: 0,
    };
    const weapon = makeWeapon({ category: 'secondary', subCategory: 'Pistol' });
    const buildWithMod = makeBuild({
      itemCategory: 'secondary',
      slots: [{ slotIndex: 0, kind: 'main', modId: kinboundHornet.id, modRank: 10 }],
    });
    const buildNoFaction = makeBuild({
      itemCategory: 'secondary',
      slots: [{ slotIndex: 0, kind: 'main', modId: 'hornet-no-faction', modRank: 10 }],
    });
    const hornetNoFaction = makeMod({
      ...kinboundHornet,
      id: 'hornet-no-faction',
      effects: [{ stat: 'damage', operation: 'additive', baseValue: 0.2, valuePerRank: 0.2, condition: 'always' }],
    });

    const sentientEnemy = {
      name: 'Battalyst',
      faction: 'sentient' as const,
      level: 100,
      isSteelPath: false,
      baseHealth: 1000,
      baseShield: 0,
      baseArmor: 0,
      debuffs: baseDebuffs,
    };
    const grineerEnemy = {
      ...sentientEnemy,
      name: 'Lancer',
      faction: 'grineer' as const,
    };

    const vsSentientWith = evaluateBuild({
      item: weapon,
      build: buildWithMod,
      modsById: { [kinboundHornet.id]: kinboundHornet },
      enemy: sentientEnemy,
    });
    const vsSentientBase = evaluateBuild({
      item: weapon,
      build: buildNoFaction,
      modsById: { [hornetNoFaction.id]: hornetNoFaction },
      enemy: sentientEnemy,
    });
    expect(
      vsSentientWith.weaponStats!.dps.enemyAdjustedBurstDps /
        vsSentientBase.weaponStats!.dps.enemyAdjustedBurstDps,
    ).toBeCloseTo(1.33, 4);

    const vsGrineerWith = evaluateBuild({
      item: weapon,
      build: buildWithMod,
      modsById: { [kinboundHornet.id]: kinboundHornet },
      enemy: grineerEnemy,
    });
    const vsGrineerBase = evaluateBuild({
      item: weapon,
      build: buildNoFaction,
      modsById: { [hornetNoFaction.id]: hornetNoFaction },
      enemy: grineerEnemy,
    });
    expect(vsGrineerWith.weaponStats!.dps.enemyAdjustedBurstDps).toBeCloseTo(
      vsGrineerBase.weaponStats!.dps.enemyAdjustedBurstDps,
      4,
    );
  });

  it('exposes Tau+IPS recipes and keeps bind/marrow/rend standalone', () => {
    expect(isTauCombinedElement('bind')).toBe(true);
    expect(isTauCombinedElement('marrow')).toBe(true);
    expect(isTauCombinedElement('rend')).toBe(true);
    expect(isTauCombinedElement('tau')).toBe(false);
    expect(combineTauWithPhysical('impact')).toBe('bind');
    expect(combineTauWithPhysical('puncture')).toBe('marrow');
    expect(combineTauWithPhysical('slash')).toBe('rend');

    const res = combineElements(
      { impact: 20, puncture: 30, slash: 50 },
      [
        { source: 'slot:0', damageType: 'bind', value: 40, standalone: true },
        { source: 'slot:1', damageType: 'marrow', value: 50, standalone: true },
        { source: 'slot:2', damageType: 'rend', value: 60, standalone: true },
      ],
      [],
      undefined,
    );
    expect(res.damageMap).toEqual({
      impact: 20,
      puncture: 30,
      slash: 50,
      bind: 40,
      marrow: 50,
      rend: 60,
    });
  });
});
