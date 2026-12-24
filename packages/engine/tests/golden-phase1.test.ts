import { describe, expect, it } from 'vitest';
import type { Build, EnemyTarget, Mod, WeaponItem } from '@wf-builder/data';
import {
  DEFAULT_DAMAGE30_CONFIG,
  computeCorrosiveStrip,
  computeEnemyArmorDr,
  computeMagneticMultiplier,
  computeViralMultiplier,
  evaluateBuild,
  evaluateEnemyDefenses,
} from '../src/index.js';

function makeMod(overrides: Partial<Mod> & Pick<Mod, 'id' | 'name'>): Mod {
  return {
    uniqueName: `/Lotus/Upgrades/Mods/${overrides.id}`,
    category: 'rifle',
    compatibleWeaponTypes: ['rifle'],
    polarity: 'madurai',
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

const serration = makeMod({
  id: 'serration',
  name: 'Serration',
  baseDrain: 4,
  maxRank: 10,
  effects: [
    { stat: 'damage', operation: 'additive', valuePerRank: 0.15, condition: 'always' },
  ],
});

const galvanizedAptitude = makeMod({
  id: 'galvanized-aptitude',
  name: 'Galvanized Aptitude',
  rarity: 'galvanized',
  polarity: 'vazarin',
  baseDrain: 2,
  maxRank: 10,
  effects: [
    {
      stat: 'directDamagePerStatus',
      operation: 'additive',
      baseValue: 0.8,
      condition: 'always',
    },
  ],
});

const cryoRounds = makeMod({
  id: 'cryo-rounds',
  name: 'Cryo Rounds',
  polarity: 'vazarin',
  baseDrain: 6,
  maxRank: 5,
  effects: [{ stat: 'cold', operation: 'additive', valuePerRank: 0.15, condition: 'always' }],
});

const infectedClip = makeMod({
  id: 'infected-clip',
  name: 'Infected Clip',
  polarity: 'naramon',
  baseDrain: 6,
  maxRank: 5,
  effects: [{ stat: 'toxin', operation: 'additive', valuePerRank: 0.15, condition: 'always' }],
});

const hellfire = makeMod({
  id: 'hellfire',
  name: 'Hellfire',
  polarity: 'naramon',
  baseDrain: 6,
  maxRank: 5,
  effects: [{ stat: 'heat', operation: 'additive', valuePerRank: 0.15, condition: 'always' }],
});

const stormbringer = makeMod({
  id: 'stormbringer',
  name: 'Stormbringer',
  polarity: 'naramon',
  baseDrain: 6,
  maxRank: 5,
  effects: [
    { stat: 'electricity', operation: 'additive', valuePerRank: 0.15, condition: 'always' },
  ],
});

function baseBuild(overrides: Partial<Build> = {}): Build {
  return {
    id: 'golden-build',
    schemaVersion: 1,
    name: 'Golden Fixture Build',
    updatedAt: 0,
    itemId: 'w1',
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

const modsById: Record<string, Mod> = {
  [serration.id]: serration,
  [galvanizedAptitude.id]: galvanizedAptitude,
  [cryoRounds.id]: cryoRounds,
  [infectedClip.id]: infectedClip,
  [hellfire.id]: hellfire,
  [stormbringer.id]: stormbringer,
};

describe('Phase 1 Golden Fixtures', () => {
  it('Fixture 1: Hitscan additive GunCO vs Projectile multiplicative GunCO + Radial exclusion', () => {
    const hitscanWeapon: WeaponItem = {
      id: 'hitscan-rifle',
      uniqueName: '/Lotus/Weapons/HitscanRifle',
      name: 'Hitscan Rifle',
      category: 'primary',
      subCategory: 'rifle',
      masteryReq: 0,
      maxRank: 30,
      polarities: ['madurai', 'vazarin'],
      arcaneSlots: 1,
      i18nKey: 'weapon.hitscan',
      sourceRef: {},
      gunCo: {
        directScaling: 'additive',
        radialAffected: false,
        source: 'wiki:ConditionOverload',
      },
      attacks: [
        {
          id: 'normal',
          name: 'Primary',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 0.2,
          multishot: 1,
          fireRate: 1,
          triggerType: 'auto',
        },
      ],
    };

    const projectileRadialWeapon: WeaponItem = {
      ...hitscanWeapon,
      id: 'projectile-launcher',
      name: 'Projectile Launcher',
      gunCo: {
        directScaling: 'multiplicative',
        radialAffected: false,
        source: 'wiki:ConditionOverload',
      },
      attacks: [
        {
          id: 'normal',
          name: 'Primary',
          modeGroup: 'normal',
          damage: { impact: 100 },
          radialDamage: { blast: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 0.2,
          multishot: 1,
          fireRate: 1,
          triggerType: 'auto',
        },
      ],
    };

    const build = baseBuild({
      slots: [
        { slotIndex: 0, kind: 'main', modId: serration.id, modRank: 10 }, // +165%
        { slotIndex: 1, kind: 'main', modId: galvanizedAptitude.id, modRank: 10 }, // +80%/status
      ],
      conditionalSettings: {
        activeStatusCount: 3, // +240% GunCO
        galvanizedStacks: 0,
        meleeComboMultiplier: 1,
        headshotRate: 0,
        includeConditionalMods: true,
        activeArcaneStacks: true,
      },
    });

    // Hitscan additive: 100 * (1 + 1.65 + 2.40) = 505
    const hitscanRes = evaluateBuild({ item: hitscanWeapon, build, modsById });
    expect(hitscanRes.weaponStats?.gunCoApplied.mode).toBe('additive');
    expect(hitscanRes.weaponStats?.gunCoApplied.directBonus).toBeCloseTo(2.4, 5);
    expect(hitscanRes.weaponStats?.damageBreakdown.direct.impact).toBeCloseTo(505, 5);

    // Projectile multiplicative: direct = 100 * (1 + 1.65) * (1 + 2.40) = 901
    // Radial excluded from GunCO: radial = 100 * (1 + 1.65) = 265
    const projRes = evaluateBuild({ item: projectileRadialWeapon, build, modsById });
    expect(projRes.weaponStats?.gunCoApplied.mode).toBe('multiplicative');
    expect(projRes.weaponStats?.gunCoApplied.directBonus).toBeCloseTo(2.4, 5);
    expect(projRes.weaponStats?.gunCoApplied.radialBonus).toBe(0);
    expect(projRes.weaponStats?.damageBreakdown.direct.impact).toBeCloseTo(901, 5);
    expect(projRes.weaponStats?.damageBreakdown.radial?.blast).toBeCloseTo(265, 5);
    expect(projRes.warnings.some((w) => w.code === 'RADIAL_GUNCO_EXCLUDED')).toBe(true);
  });

  it('Fixture 2: Incarnon Genesis Tier 1-4 evolution perks + Normal <-> Incarnon Form switch', () => {
    const toridIncarnon: WeaponItem = {
      id: 'torid-incarnon',
      uniqueName: '/Lotus/Weapons/Torid',
      name: 'Torid',
      category: 'primary',
      subCategory: 'rifle',
      masteryReq: 4,
      maxRank: 30,
      polarities: [],
      arcaneSlots: 1,
      i18nKey: 'weapon.torid',
      sourceRef: {},
      gunCo: {
        directScaling: 'additive',
        radialAffected: false,
        source: 'wiki:Torid',
      },
      attacks: [
        {
          id: 'torid-normal',
          name: 'Normal Grenade',
          modeGroup: 'normal',
          damage: { toxin: 100 },
          critChance: 0.15,
          critMultiplier: 2.0,
          statusChance: 0.4,
          multishot: 1,
          fireRate: 1.5,
          triggerType: 'semi',
        },
        {
          id: 'torid-incarnon',
          name: 'Incarnon Beam',
          modeGroup: 'incarnon',
          damage: { toxin: 60 },
          critChance: 0.35,
          critMultiplier: 2.4,
          statusChance: 0.4,
          multishot: 1,
          fireRate: 8,
          triggerType: 'held',
        },
      ],
      incarnon: {
        incarnonFormAttackIds: ['torid-incarnon'],
        evolutions: [
          {
            tier: 1,
            perks: [
              {
                id: 'evo1',
                name: 'Incarnon Form',
                description: 'Unlocks Incarnon beam.',
                modifiers: [],
              },
            ],
          },
          {
            tier: 2,
            perks: [
              {
                id: 'final-volley',
                name: 'Final Volley',
                description: '+30 base damage.',
                modifiers: [
                  { stat: 'damage', operation: 'flat', baseValue: 30, condition: 'always' },
                ],
              },
            ],
          },
          {
            tier: 3,
            perks: [
              {
                id: 'swift-deliverance',
                name: 'Swift Deliverance',
                description: '+20% fire rate.',
                modifiers: [
                  { stat: 'fireRate', operation: 'additive', baseValue: 0.2, condition: 'always' },
                ],
              },
            ],
          },
          {
            tier: 4,
            perks: [
              {
                id: 'commodores-fortune',
                name: "Commodore's Fortune",
                description: '+13% flat crit chance.',
                modifiers: [
                  { stat: 'critChance', operation: 'flat', baseValue: 0.13, condition: 'always' },
                ],
              },
            ],
          },
        ],
      },
    };

    const normalRes = evaluateBuild({
      item: toridIncarnon,
      build: baseBuild({
        incarnonChoices: {
          tier1: 0,
          tier2: 0,
          tier3: 0,
          tier4: 0,
          activeForm: 'normal',
        },
      }),
      modsById,
    });

    const incarnonRes = evaluateBuild({
      item: toridIncarnon,
      build: baseBuild({
        incarnonChoices: {
          tier1: 0,
          tier2: 0,
          tier3: 0,
          tier4: 0,
          activeForm: 'incarnon',
        },
      }),
      modsById,
    });

    expect(normalRes.weaponStats?.activeAttackId).toBe('torid-normal');
    expect(normalRes.weaponStats?.damageBreakdown.direct.toxin).toBeCloseTo(130, 5); // 100 + 30
    expect(normalRes.weaponStats?.critChance).toBeCloseTo(0.28, 5); // 0.15 + 0.13

    expect(incarnonRes.weaponStats?.activeAttackId).toBe('torid-incarnon');
    expect(incarnonRes.weaponStats?.damageBreakdown.direct.toxin).toBeCloseTo(90, 5); // 60 + 30
    expect(incarnonRes.weaponStats?.critChance).toBeCloseTo(0.48, 5); // 0.35 + 0.13
    expect(incarnonRes.weaponStats?.fireRate).toBeCloseTo(9.6, 5); // 8 * 1.2
    expect(incarnonRes.weaponStats!.dps.rawBurstDps).toBeGreaterThan(
      normalRes.weaponStats!.dps.rawBurstDps,
    );
  });

  it('Fixture 3: Kuva/Tenet Valence bonus (25-60%) + slot reordering changing elemental combinations', () => {
    const kuvaWeapon: WeaponItem = {
      id: 'kuva-rifle',
      uniqueName: '/Lotus/Weapons/KuvaRifle',
      name: 'Kuva Rifle',
      category: 'primary',
      subCategory: 'rifle',
      masteryReq: 15,
      maxRank: 40,
      isAdversary: true,
      polarities: [],
      arcaneSlots: 1,
      i18nKey: 'weapon.kuva',
      sourceRef: {},
      gunCo: { directScaling: 'additive', radialAffected: false, source: 'test' },
      attacks: [
        {
          id: 'normal',
          name: 'Primary',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0.2,
          critMultiplier: 2.0,
          statusChance: 0.2,
          multishot: 1,
          fireRate: 5,
          triggerType: 'auto',
        },
      ],
    };

    // Order A: slot 0 Heat, slot 1 Cold + Valence 60% Toxin => Blast + Toxin
    const resOrderA = evaluateBuild({
      item: kuvaWeapon,
      build: baseBuild({
        valence: { element: 'toxin', bonusPercent: 60 },
        slots: [
          { slotIndex: 0, kind: 'main', modId: hellfire.id, modRank: 5 }, // +90% heat
          { slotIndex: 1, kind: 'main', modId: cryoRounds.id, modRank: 5 }, // +90% cold
        ],
      }),
      modsById,
    });

    // Base damage scaled with 60% Valence = 100 + 60 = 160
    expect(resOrderA.weaponStats?.damageBreakdown.direct.impact).toBeCloseTo(100, 5);
    expect(resOrderA.weaponStats?.damageBreakdown.direct.blast).toBeCloseTo(160 * 1.8, 5);
    expect(resOrderA.weaponStats?.damageBreakdown.direct.toxin).toBeCloseTo(60, 5);

    // Order B: slot 0 Cold, slot 1 Electricity + Valence 60% Toxin => Magnetic + Toxin
    const resOrderB = evaluateBuild({
      item: kuvaWeapon,
      build: baseBuild({
        valence: { element: 'toxin', bonusPercent: 60 },
        slots: [
          { slotIndex: 0, kind: 'main', modId: cryoRounds.id, modRank: 5 },
          { slotIndex: 1, kind: 'main', modId: stormbringer.id, modRank: 5 },
        ],
      }),
      modsById,
    });

    expect(resOrderB.weaponStats?.damageBreakdown.direct.magnetic).toBeCloseTo(160 * 1.8, 5);
    expect(resOrderB.weaponStats?.damageBreakdown.direct.toxin).toBeCloseTo(60, 5);

    // Order C: single mod Cold + Valence 25% Toxin => Viral!
    const resOrderC = evaluateBuild({
      item: kuvaWeapon,
      build: baseBuild({
        valence: { element: 'toxin', bonusPercent: 25 },
        slots: [{ slotIndex: 0, kind: 'main', modId: cryoRounds.id, modRank: 5 }],
      }),
      modsById,
    });
    // Base = 125, Cold = 125 * 0.9 = 112.5, Valence Toxin = 25 => Viral = 137.5
    expect(resOrderC.weaponStats?.damageBreakdown.direct.viral).toBeCloseTo(137.5, 5);
  });

  it('Fixture 4: Damage 3.0 2700 armor cap (90% DR), Corrosive+Heat strip, Viral, Murmur/Scaldra/Techrot', () => {
    // 2,700 armor cap & 90% DR curve
    expect(computeEnemyArmorDr(0).armorDr).toBe(0);
    expect(computeEnemyArmorDr(2700).armorDr).toBeCloseTo(0.9, 6);
    expect(computeEnemyArmorDr(2700).effectiveArmor).toBe(2700);
    expect(computeEnemyArmorDr(10000).effectiveArmor).toBe(2700);
    expect(computeEnemyArmorDr(10000).armorDr).toBeCloseTo(0.9, 6);
    // Mid-curve check: 675 = 2700 / 4 => sqrt(1/4) = 0.5 => 0.9 * 0.5 = 0.45 (45% DR)
    expect(computeEnemyArmorDr(675).armorDr).toBeCloseTo(0.45, 6);

    // Corrosive strip curve
    expect(computeCorrosiveStrip(0)).toBe(0);
    expect(computeCorrosiveStrip(1)).toBeCloseTo(0.26, 6);
    expect(computeCorrosiveStrip(10)).toBeCloseTo(0.8, 6);
    expect(computeCorrosiveStrip(14)).toBeCloseTo(1.0, 6);

    // Viral & Magnetic amps
    expect(computeViralMultiplier(0)).toBe(1);
    expect(computeViralMultiplier(1)).toBeCloseTo(2.0, 6);
    expect(computeViralMultiplier(10)).toBeCloseTo(4.25, 6);
    expect(computeMagneticMultiplier(10)).toBeCloseTo(4.25, 6);

    // Combined Corrosive (10 stacks = 80%) + Heat (50% of remaining) = 90% strip
    const heavyGunner: EnemyTarget = {
      name: 'Corrupted Heavy Gunner',
      faction: 'grineer',
      level: 150,
      isSteelPath: false,
      baseHealth: 100000,
      baseShield: 0,
      baseArmor: 2700,
      debuffs: {
        viralStacks: 10,
        corrosiveStacks: 10,
        heatProcActive: true,
        magneticStacks: 0,
        punctureStacks: 0,
        coldStacks: 0,
        armorStripPercent: 0,
      },
    };
    const def = evaluateEnemyDefenses(heavyGunner, DEFAULT_DAMAGE30_CONFIG);
    expect(def.effectiveArmor).toBeCloseTo(270, 5); // 2700 * 0.2 * 0.5 = 270
    expect(def.armorDr).toBeCloseTo(0.9 * Math.sqrt(270 / 2700), 6);
    expect(def.viralMultiplier).toBeCloseTo(4.25, 6);

    // Murmur / Scaldra / Techrot faction resistances
    expect(DEFAULT_DAMAGE30_CONFIG.factions.murmur.multipliers.electricity).toBe(1.5);
    expect(DEFAULT_DAMAGE30_CONFIG.factions.murmur.multipliers.radiation).toBe(1.5);
    expect(DEFAULT_DAMAGE30_CONFIG.factions.murmur.multipliers.viral).toBe(0.5);

    expect(DEFAULT_DAMAGE30_CONFIG.factions.scaldra.multipliers.corrosive).toBe(1.5);
    expect(DEFAULT_DAMAGE30_CONFIG.factions.scaldra.multipliers.gas).toBe(0.5);

    expect(DEFAULT_DAMAGE30_CONFIG.factions.techrot.multipliers.gas).toBe(1.5);
    expect(DEFAULT_DAMAGE30_CONFIG.factions.techrot.multipliers.magnetic).toBe(1.5);
    expect(DEFAULT_DAMAGE30_CONFIG.factions.techrot.multipliers.cold).toBe(0.5);
  });
});
