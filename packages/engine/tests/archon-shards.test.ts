import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  Build,
  Loadout,
  Mod,
  Phase2Catalog,
  WarframeItem,
  WeaponItem,
} from '@wf-builder/data';
import {
  DEFAULT_DAMAGE30_CONFIG,
  aggregateArchonShards,
  computeDotSummary,
  evaluateBuild,
  evaluateEnergyEconomy,
  evaluateLoadout,
} from '../src/index.js';

const phase2Catalog: Phase2Catalog = JSON.parse(
  readFileSync(join(__dirname, '../../data/snapshot/phase2-catalog.json'), 'utf8'),
) as Phase2Catalog;

const shardBonusesById = Object.fromEntries(
  phase2Catalog.archonShards.map((s) => [s.id, s]),
);

const TEST_WF: WarframeItem = {
  id: 'shard_frame',
  uniqueName: '/Lotus/Powersuits/ShardFrame',
  name: 'ShardFrame',
  category: 'warframe',
  subCategory: 'Warframe',
  masteryReq: 0,
  maxRank: 30,
  polarities: [],
  arcaneSlots: 2,
  i18nKey: 'frame.shard',
  sourceRef: {},
  baseStats: { health: 100, shield: 100, armor: 100, energy: 200, sprintSpeed: 1.0 },
  rank30Stats: { health: 300, shield: 300, armor: 200, energy: 300, sprintSpeed: 1.0 },
  passive: { description: '' },
  abilities: [],
};

const makeWeapon = (
  id: string,
  category: WeaponItem['category'],
  damage: WeaponItem['attacks'][number]['damage'],
  extra?: Partial<WeaponItem>,
): WeaponItem => ({
  id,
  uniqueName: `/Lotus/Weapons/${id}`,
  name: id,
  category,
  subCategory:
    category === 'secondary' ? 'Pistol' : category === 'melee' ? 'Nikana' : 'Rifle',
  masteryReq: 0,
  maxRank: 30,
  polarities: [],
  arcaneSlots: 1,
  i18nKey: `item.${id}`,
  sourceRef: {},
  gunCo: { directScaling: 'additive', radialAffected: false, source: 'test' },
  attacks: [
    {
      id: 'normal',
      name: 'Primary',
      modeGroup: 'normal',
      damage,
      critChance: 0.25,
      critMultiplier: 2.0,
      statusChance: 0.2,
      multishot: 1,
      fireRate: 1,
      triggerType: category === 'melee' ? 'melee' : 'auto',
    },
  ],
  ...extra,
});

const makeBuild = (item: WarframeItem | WeaponItem, extra?: Partial<Build>): Build => ({
  id: `b_${item.id}`,
  schemaVersion: 1,
  name: `${item.name} Build`,
  updatedAt: 0,
  itemId: item.id,
  itemCategory: item.category,
  itemRank: 30,
  hasReactorOrCatalyst: true,
  slots: [],
  arcanes: [],
  conditionalSettings: {
    activeStatusCount: 0,
    meleeComboMultiplier: 1,
    headshotRate: 0,
    includeConditionalMods: true,
    activeArcaneStacks: true,
  },
  ...extra,
});

describe('Archon Shards Rework', () => {
  it('fixes /100 decimal scaling bug for catalog percent shards in solo evaluateBuild', () => {
    const wfBuild = makeBuild(TEST_WF, {
      archonShards: [
        { slotIndex: 0, color: 'crimson', tauforged: true, bonusId: 'crimson-ability-strength' },
        { slotIndex: 1, color: 'crimson', tauforged: false, bonusId: 'crimson-ability-duration' },
        { slotIndex: 2, color: 'amber', tauforged: true, bonusId: 'amber-casting-speed' },
        { slotIndex: 3, color: 'amber', tauforged: false, bonusId: 'amber-parkour-velocity' },
      ],
    });

    const res = evaluateBuild({
      item: TEST_WF,
      build: wfBuild,
      modsById: {},
      phase2Catalog,
    });

    // 1 Tau Crimson STR = +15% (1.15), NOT +0.15% (1.0015)!
    expect(res.warframeStats!.abilityStats.strength).toBeCloseTo(1.15, 6);
    expect(res.warframeStats!.abilityStats.duration).toBeCloseTo(1.1, 6);
    expect(res.warframeStats!.castingSpeed).toBeCloseTo(0.375, 6);
    expect(res.warframeStats!.parkourVelocity).toBeCloseTo(0.15, 6);
  });

  it('populates all new utility/conditional Warframe summary fields and Topaz Blast max-stack HP', () => {
    const wfBuild = makeBuild(TEST_WF, {
      archonShards: [
        { slotIndex: 0, color: 'azure', tauforged: true, bonusId: 'azure-health-regen' },
        { slotIndex: 1, color: 'topaz', tauforged: true, bonusId: 'topaz-blast-health-per-kill' },
        { slotIndex: 2, color: 'topaz', tauforged: false, bonusId: 'topaz-blast-shield-regen' },
        { slotIndex: 3, color: 'emerald', tauforged: true, bonusId: 'emerald-toxin-health-regen' },
        { slotIndex: 4, color: 'violet', tauforged: true, bonusId: 'violet-electricity-ability-damage' },
      ],
    });

    const res = evaluateBuild({
      item: TEST_WF,
      build: wfBuild,
      modsById: {},
      phase2Catalog,
    });
    const wf = res.warframeStats!;

    // Base HP 300 + Tau Topaz Blast max stacks (+450) = 750
    expect(wf.health).toBe(750);
    expect(wf.healthRegenPerSec).toBeCloseTo(7.5, 6);
    expect(wf.blastShieldRegen).toBeCloseTo(5, 6);
    expect(wf.toxinHealthRegen).toBeCloseTo(3, 6);
    expect(wf.abilityDmgOnElectricity).toBeCloseTo(0.15, 6);
    // Conditional ability dmg shards must NOT inflate global abilityStrength
    expect(wf.abilityStats.strength).toBeCloseTo(1.0, 6);
    // Shield regen shard must NOT inflate max shield
    expect(wf.shield).toBe(300);
  });

  it('routes weapon-scoped shards strictly to matching slots (incl. Exalted) with zero cross-slot leakage', () => {
    const primary = makeWeapon('pri', 'primary', { impact: 100 });
    const secondary = makeWeapon('sec', 'secondary', { impact: 100 });
    const melee = makeWeapon('mel', 'melee', { impact: 100 });
    const exSec = makeWeapon('ex_sec', 'exalted', { impact: 100 }, {
      exaltedStrengthMode: 'additive_regulators',
    });

    const wfBuild = makeBuild(TEST_WF, {
      archonShards: [
        { slotIndex: 0, color: 'crimson', tauforged: true, bonusId: 'crimson-primary-status' }, // +37.5% Primary SC
        { slotIndex: 1, color: 'crimson', tauforged: false, bonusId: 'crimson-secondary-crit' }, // +25% Sec CC
        { slotIndex: 2, color: 'topaz', tauforged: true, bonusId: 'topaz-secondary-crit-per-heat-kill' }, // +75% Sec CC (max)
        { slotIndex: 3, color: 'crimson', tauforged: true, bonusId: 'crimson-melee-crit-damage' }, // +37.5% Mel CD
        { slotIndex: 4, color: 'violet', tauforged: false, bonusId: 'violet-melee-crit-damage' }, // +25% Mel CD (energy 300 < 500)
      ],
    });

    const pBuild = makeBuild(primary);
    const sBuild = makeBuild(secondary);
    const mBuild = makeBuild(melee);
    const exSecBuild = makeBuild(exSec);

    const loadout: Loadout = {
      id: 'l_scope',
      schemaVersion: 1,
      name: 'Scope Test',
      updatedAt: 0,
      warframeBuildId: wfBuild.id,
      primaryBuildId: pBuild.id,
      secondaryBuildId: sBuild.id,
      meleeBuildId: mBuild.id,
      exaltedBuildIds: { ex_sec: exSecBuild.id },
      activeAbilityBuffs: [],
    };

    const res = evaluateLoadout({
      loadout,
      buildsById: {
        [wfBuild.id]: wfBuild,
        [pBuild.id]: pBuild,
        [sBuild.id]: sBuild,
        [mBuild.id]: mBuild,
        [exSecBuild.id]: exSecBuild,
      },
      itemsById: {
        [TEST_WF.id]: TEST_WF,
        [primary.id]: primary,
        [secondary.id]: secondary,
        [melee.id]: melee,
        [exSec.id]: exSec,
      },
      modsById: {},
      phase2Catalog,
      damage30: DEFAULT_DAMAGE30_CONFIG,
    });

    // Zero cross-slot leakage via derivedWeaponBuffs
    expect(res.derivedWeaponBuffs.additiveCritChance ?? 0).toBe(0);
    expect(res.derivedWeaponBuffs.critDamageAdditive ?? 0).toBe(0);
    expect(res.derivedWeaponBuffs.statusChancePercent ?? 0).toBe(0);

    // Primary gets ONLY Primary SC (+37.5%): 0.20 * 1.375 = 0.275
    expect(res.primary!.weaponStats!.statusChancePerProjectile).toBeCloseTo(0.275, 6);
    expect(res.primary!.weaponStats!.critChance).toBeCloseTo(0.25, 6);
    expect(res.primary!.weaponStats!.critMultiplier).toBeCloseTo(2.0, 6);

    // Secondary gets Crimson Sec CC (+25%) + Topaz Heat-kill max (+75%) = +100%: 0.25 * 2.0 = 0.50
    expect(res.secondary!.weaponStats!.critChance).toBeCloseTo(0.5, 6);
    expect(res.secondary!.weaponStats!.statusChancePerProjectile).toBeCloseTo(0.2, 6);
    expect(res.secondary!.weaponStats!.critMultiplier).toBeCloseTo(2.0, 6);

    // Secondary Exalted (Regulators) also receives Secondary shard bonuses
    expect(res.exalted.ex_sec!.weaponStats!.critChance).toBeCloseTo(0.5, 6);
    expect(res.exalted.ex_sec!.weaponStats!.statusChancePerProjectile).toBeCloseTo(0.2, 6);

    // Melee gets Crimson Mel CD (+37.5%) + Violet Mel CD (+25%, energy < 500) = +0.625 -> 2.625x
    expect(res.melee!.weaponStats!.critMultiplier).toBeCloseTo(2.625, 6);
    expect(res.melee!.weaponStats!.critChance).toBeCloseTo(0.25, 6);
    expect(res.melee!.weaponStats!.statusChancePerProjectile).toBeCloseTo(0.2, 6);
  });

  it('computes Violet Primary Electricity with self-inclusive C/A/V count (5 Tau Violet = +600%)', () => {
    const primary = makeWeapon('pri_elec', 'primary', { impact: 100 });
    const secondary = makeWeapon('sec_no_elec', 'secondary', { impact: 100 });

    const wfBuild = makeBuild(TEST_WF, {
      archonShards: [0, 1, 2, 3, 4].map((slotIndex) => ({
        slotIndex: slotIndex as 0 | 1 | 2 | 3 | 4,
        color: 'violet' as const,
        tauforged: true,
        bonusId: 'violet-primary-electricity',
      })),
    });

    const agg = aggregateArchonShards(wfBuild, shardBonusesById);
    // 5 * (0.45 + 0.15 * 5) = 5 * 1.20 = 6.00 (+600%)
    expect(agg.primaryElectricityBonus).toBeCloseTo(6.0, 6);

    const pBuild = makeBuild(primary);
    const sBuild = makeBuild(secondary);
    const res = evaluateLoadout({
      loadout: {
        id: 'l_violet',
        schemaVersion: 1,
        name: 'Violet Elec',
        updatedAt: 0,
        warframeBuildId: wfBuild.id,
        primaryBuildId: pBuild.id,
        secondaryBuildId: sBuild.id,
        activeAbilityBuffs: [],
      },
      buildsById: {
        [wfBuild.id]: wfBuild,
        [pBuild.id]: pBuild,
        [sBuild.id]: sBuild,
      },
      itemsById: {
        [TEST_WF.id]: TEST_WF,
        [primary.id]: primary,
        [secondary.id]: secondary,
      },
      modsById: {},
      phase2Catalog,
    });

    // Primary receives +600% combining Electricity = 600 Electricity on 100 Impact
    expect(res.primary!.weaponStats!.damageBreakdown.direct.electricity).toBeCloseTo(600, 4);
    // Secondary receives zero Electricity
    expect(res.secondary!.weaponStats!.damageBreakdown.direct.electricity ?? 0).toBe(0);
  });

  it('applies Emerald Toxin Status Damage as a separate multiplicative factor on Toxin DoT ticks', () => {
    const baseDot = computeDotSummary({
      moddedBaseDamage: 100,
      factionBonus: 0,
      effectiveCritMult: 1,
      headshotRate: 0,
      viralMult: 1,
      armorDr: 0,
      heatModBonus: 0,
      toxinModBonus: 0.9,
      electricModBonus: 0,
      statusDurationMult: 1,
      procsPerSecondByType: { toxin: 1 },
    });

    const emeraldDot = computeDotSummary({
      moddedBaseDamage: 100,
      factionBonus: 0,
      effectiveCritMult: 1,
      headshotRate: 0,
      viralMult: 1,
      armorDr: 0,
      heatModBonus: 0,
      toxinModBonus: 0.9,
      toxinStatusDamageBonus: 0.9, // 2x Tau Emerald = +90%
      electricModBonus: 0,
      statusDurationMult: 1,
      procsPerSecondByType: { toxin: 1 },
    });

    // Must be multiplicative with (1 + toxinModBonus): 1.9 * 1.9 = 3.61 (ratio = 1.9), NOT 1 + 1.8 = 2.8
    expect(emeraldDot.byType.toxin! / baseDot.byType.toxin!).toBeCloseTo(1.9, 6);

    // End-to-end via evaluateLoadout with 2 Tau Emerald shards on a Toxin weapon
    const toxWeapon = makeWeapon('tox_pri', 'primary', { toxin: 100 });
    const wfBuild = makeBuild(TEST_WF, {
      archonShards: [
        { slotIndex: 0, color: 'emerald', tauforged: true, bonusId: 'emerald-toxin-status-damage' },
        { slotIndex: 1, color: 'emerald', tauforged: true, bonusId: 'emerald-toxin-status-damage' },
      ],
    });
    const wBuild = makeBuild(toxWeapon);
    const baseline = evaluateLoadout({
      loadout: {
        id: 'l_base',
        schemaVersion: 1,
        name: 'Base',
        updatedAt: 0,
        primaryBuildId: wBuild.id,
        activeAbilityBuffs: [],
      },
      buildsById: { [wBuild.id]: wBuild },
      itemsById: { [toxWeapon.id]: toxWeapon },
      modsById: {},
      phase2Catalog,
    });
    const boosted = evaluateLoadout({
      loadout: {
        id: 'l_boost',
        schemaVersion: 1,
        name: 'Boosted',
        updatedAt: 0,
        warframeBuildId: wfBuild.id,
        primaryBuildId: wBuild.id,
        activeAbilityBuffs: [],
      },
      buildsById: { [wfBuild.id]: wfBuild, [wBuild.id]: wBuild },
      itemsById: { [TEST_WF.id]: TEST_WF, [toxWeapon.id]: toxWeapon },
      modsById: {},
      phase2Catalog,
    });

    expect(
      boosted.primary!.weaponStats!.dotSummary!.byType.toxin! /
        baseline.primary!.weaponStats!.dotSummary!.byType.toxin!,
    ).toBeCloseTo(1.9, 5);
  });

  it('isolates Amber Starting Energy from Energy Orb Effectiveness and wires Violet Equilibrium', () => {
    const eqMod: Mod = {
      id: 'equilibrium',
      uniqueName: '/Lotus/Upgrades/Mods/Warframe/Equilibrium',
      name: 'Equilibrium',
      category: 'warframe',
      compatibleWeaponTypes: ['warframe'],
      polarity: 'naramon',
      rarity: 'uncommon',
      baseDrain: 4,
      maxRank: 10,
      isAura: false,
      isStance: false,
      isExilus: false,
      effects: [],
      rawDescription: '',
      i18nKey: 'mod.equilibrium',
    };

    const econ = evaluateEnergyEconomy({
      maxEnergy: 300,
      abilityStats: { strength: 1, duration: 1, efficiency: 1, range: 1 },
      abilities: [],
      equippedMods: [eqMod],
      archonShards: [
        { slotIndex: 0, color: 'amber', tauforged: true, bonusId: 'amber-starting-energy' },
        { slotIndex: 1, color: 'amber', tauforged: false, bonusId: 'amber-health-orb-efficiency' },
        { slotIndex: 2, color: 'violet', tauforged: true, bonusId: 'violet-equilibrium-conversion' },
      ],
      archonShardBonusesById: shardBonusesById,
    });

    // Starting Energy must NOT inflate Energy Orb gain (stays at base 25!)
    expect(econ.effectiveOrbGain).toBe(25);
    // Equilibrium mod (1.10) + Tau Violet Equilibrium (0.30) = 1.40
    expect(econ.equilibriumConversion).toBeCloseTo(1.4, 6);
    expect(econ.notes.some((n) => n.includes('Starting Energy'))).toBe(true);
    expect(econ.notes.some((n) => n.includes('Health Orb Effectiveness'))).toBe(true);
    expect(econ.notes.some((n) => n.includes('Violet Shard Equilibrium'))).toBe(true);

    // Same isolation must hold even WITHOUT catalog lookup (legacy fallback)
    const fallbackEcon = evaluateEnergyEconomy({
      maxEnergy: 300,
      abilityStats: { strength: 1, duration: 1, efficiency: 1, range: 1 },
      abilities: [],
      equippedMods: [],
      archonShards: [
        { slotIndex: 0, color: 'amber', tauforged: true, bonusId: 'amber-starting-energy' },
        { slotIndex: 1, color: 'amber', tauforged: false, bonusId: 'amber_energy_orb' },
      ],
    });
    // Only amber_energy_orb (+50% => 37.5), NOT amber-starting-energy
    expect(fallbackEcon.effectiveOrbGain).toBeCloseTo(37.5, 4);
  });

  it('keeps legacy fallback shard IDs working without phase2Catalog', () => {
    const wfBuild = makeBuild(TEST_WF, {
      archonShards: [
        { slotIndex: 0, color: 'crimson', tauforged: false, bonusId: 'crimson_strength' },
        { slotIndex: 1, color: 'crimson', tauforged: true, bonusId: 'crimson_str' },
        { slotIndex: 2, color: 'emerald', tauforged: true, bonusId: 'emerald_corrosive_stacks' },
        { slotIndex: 3, color: 'azure', tauforged: true, bonusId: 'azure_energy' },
        { slotIndex: 4, color: 'violet', tauforged: false, bonusId: 'violet_melee_crit_damage' },
      ],
    });

    const agg = aggregateArchonShards(wfBuild);
    expect(agg.warframeFlat.abilityStrength).toBeCloseTo(0.25, 6);
    expect(agg.emeraldCorrosiveMaxStacksBonus).toBe(3);
    expect(agg.warframeFlat.energy).toBe(75);
    expect(agg.violetMeleeCritDamageBase).toBeCloseTo(0.25, 6);
  });
});
