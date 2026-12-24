import { describe, expect, it } from 'vitest';
import {
  applySharedBuffToExternalBuffs,
  type Build,
  type Loadout,
  type Mod,
  type WarframeItem,
  type WeaponItem,
} from '@wf-builder/data';
import {
  combineElements,
  evaluateBuild,
  evaluateLoadout,
  resolveConditionMultiplier,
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
    subCategory: overrides.category === 'melee' ? 'Sword' : 'Rifle',
    masteryReq: 0,
    maxRank: 30,
    polarities: [],
    arcaneSlots: 1,
    i18nKey: `items.${overrides.id}`,
    gunCo: { directScaling: 'multiplicative', radialAffected: false },
    sourceRef: {},
    ...overrides,
  };
}

function makeWarframe(
  overrides: Partial<WarframeItem> & Pick<WarframeItem, 'id' | 'name'>,
): WarframeItem {
  return {
    uniqueName: `/Lotus/Powersuits/${overrides.id}`,
    category: 'warframe',
    subCategory: 'Warframe',
    masteryReq: 0,
    maxRank: 30,
    polarities: [],
    arcaneSlots: 2,
    i18nKey: `items.${overrides.id}`,
    sourceRef: {},
    baseStats: { health: 100, shield: 100, armor: 100, energy: 100, sprintSpeed: 1.0 },
    rank30Stats: { health: 300, shield: 300, armor: 100, energy: 150, sprintSpeed: 1.0 },
    passive: { description: '' },
    abilities: [
      {
        id: 'ab1',
        name: 'Ability 1',
        slot: 1,
        description: '',
        energyCost: 25,
        isHelminth: false,
        baseStats: {},
        scaling: {},
      },
    ],
    ...overrides,
  };
}

function makeBuild(overrides: Partial<Build> & Pick<Build, 'id' | 'itemId' | 'itemCategory'>): Build {
  return {
    schemaVersion: 1,
    name: overrides.id,
    updatedAt: 0,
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
    ...overrides,
  };
}

describe('Track 1 — Local Per-Mod Stacks', () => {
  it('supports independent activeStacks and clamping for Galvanized mods with different maxStacks', () => {
    const rifle = makeWeapon({
      id: 'rifle',
      name: 'Test Rifle',
      category: 'primary',
      attacks: [
        {
          id: 'main',
          name: 'Main',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0.2,
          critMultiplier: 2,
          statusChance: 0.1,
          multishot: 1,
          fireRate: 1,
        },
      ],
    });

    const galvAptitude = makeMod({
      id: 'galv_aptitude',
      name: 'Galvanized Aptitude',
      maxRank: 10,
      effects: [
        { stat: 'statusChance', operation: 'additive', baseValue: 0.8, condition: 'always' },
        {
          stat: 'directDamagePerStatus',
          operation: 'additive',
          baseValue: 0.4,
          condition: 'galvanized_stack',
          maxStacks: 2,
        },
      ],
    });

    const galvChamber = makeMod({
      id: 'galv_chamber',
      name: 'Galvanized Chamber',
      maxRank: 10,
      effects: [
        { stat: 'multishot', operation: 'additive', baseValue: 0.8, condition: 'always' },
        {
          stat: 'multishot',
          operation: 'additive',
          baseValue: 0.3,
          condition: 'galvanized_stack',
          maxStacks: 5,
        },
      ],
    });

    const build = makeBuild({
      id: 'b1',
      itemId: rifle.id,
      itemCategory: 'primary',
      slots: [
        // Clamp above maxStacks: 9 -> 2
        { slotIndex: 0, kind: 'main', modId: galvAptitude.id, modRank: 10, activeStacks: 9 },
        // Independent lower stack count: 3 of 5
        { slotIndex: 1, kind: 'main', modId: galvChamber.id, modRank: 10, activeStacks: 3 },
      ],
      conditionalSettings: {
        activeStatusCount: 2,
        meleeComboMultiplier: 1,
        headshotRate: 0,
        includeConditionalMods: true,
        activeArcaneStacks: true,
      },
    });

    const res = evaluateBuild({
      item: rifle,
      build,
      modsById: {
        [galvAptitude.id]: galvAptitude,
        [galvChamber.id]: galvChamber,
      },
    });

    // Aptitude clamped to 2 stacks * 0.4 * 2 active statuses = 1.6
    expect(res.weaponStats!.gunCoApplied.directBonus).toBeCloseTo(1.6, 5);
    // Chamber = 1 * (1 + 0.8 + 3 * 0.3) = 2.7
    expect(res.weaponStats!.multishot).toBeCloseTo(2.7, 5);
  });

  it('falls back to legacy conditionalSettings.galvanizedStacks only when slot activeStacks is undefined', () => {
    const modEffect = {
      stat: 'multishot' as const,
      operation: 'additive' as const,
      baseValue: 0.3,
      condition: 'galvanized_stack' as const,
      maxStacks: 5,
    };

    const conditional = {
      activeStatusCount: 0,
      galvanizedStacks: 1,
      meleeComboMultiplier: 1,
      headshotRate: 0,
      includeConditionalMods: true,
      activeArcaneStacks: true,
    };

    // Undefined slot stacks -> uses legacy galvanizedStacks (1)
    expect(resolveConditionMultiplier(modEffect, conditional, undefined)).toBe(1);
    // Explicit slot stacks (4) overrides legacy galvanizedStacks (1)
    expect(resolveConditionMultiplier(modEffect, conditional, 4)).toBe(4);
    // Explicit slot stacks (0) overrides legacy galvanizedStacks (1)
    expect(resolveConditionMultiplier(modEffect, conditional, 0)).toBe(0);
    // Legacy galvanizedStacks undefined -> defaults to maxStacks (5)
    expect(
      resolveConditionMultiplier(
        modEffect,
        { ...conditional, galvanizedStacks: undefined },
        undefined,
      ),
    ).toBe(5);
    // includeConditionalMods false -> always 0
    expect(
      resolveConditionMultiplier(
        modEffect,
        { ...conditional, includeConditionalMods: false },
        4,
      ),
    ).toBe(0);
  });

  it('resolves stacking on_reload mods (e.g. Clip Delegation maxStacks: 15) per slot', () => {
    const pistol = makeWeapon({
      id: 'pistol',
      name: 'Test Pistol',
      category: 'secondary',
      attacks: [
        {
          id: 'main',
          name: 'Main',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0.2,
          critMultiplier: 2,
          statusChance: 0.1,
          multishot: 1,
          fireRate: 1,
        },
      ],
    });

    const clipDelegation = makeMod({
      id: 'clip_delegation',
      name: 'Clip Delegation',
      category: 'secondary',
      maxRank: 5,
      effects: [
        {
          stat: 'multishot',
          operation: 'additive',
          baseValue: 0.1,
          condition: 'on_reload',
          maxStacks: 15,
        },
      ],
    });

    // Omitted activeStacks defaults to full stacks (15 * 0.1 = +1.5 => 2.5 multishot)
    const defaultRes = evaluateBuild({
      item: pistol,
      build: makeBuild({
        id: 'b_default',
        itemId: pistol.id,
        itemCategory: 'secondary',
        slots: [{ slotIndex: 0, kind: 'main', modId: clipDelegation.id, modRank: 5 }],
      }),
      modsById: { [clipDelegation.id]: clipDelegation },
    });
    expect(defaultRes.weaponStats!.multishot).toBeCloseTo(2.5, 5);

    // Explicit activeStacks = 6 -> 1 + 0.6 = 1.6
    const partialRes = evaluateBuild({
      item: pistol,
      build: makeBuild({
        id: 'b_partial',
        itemId: pistol.id,
        itemCategory: 'secondary',
        slots: [
          {
            slotIndex: 0,
            kind: 'main',
            modId: clipDelegation.id,
            modRank: 5,
            activeStacks: 6,
          },
        ],
      }),
      modsById: { [clipDelegation.id]: clipDelegation },
    });
    expect(partialRes.weaponStats!.multishot).toBeCloseTo(1.6, 5);

    // Clamping above maxStacks: 25 -> 15
    const clampedRes = evaluateBuild({
      item: pistol,
      build: makeBuild({
        id: 'b_clamped',
        itemId: pistol.id,
        itemCategory: 'secondary',
        slots: [
          {
            slotIndex: 0,
            kind: 'main',
            modId: clipDelegation.id,
            modRank: 5,
            activeStacks: 25,
          },
        ],
      }),
      modsById: { [clipDelegation.id]: clipDelegation },
    });
    expect(clampedRes.weaponStats!.multishot).toBeCloseTo(2.5, 5);
  });
});

describe('Track 3 — Elemental Buff Semantics & Shared Buff Registry', () => {
  it('combines Shock Trooper after mod slots, innate elements, and Valence', () => {
    // Toxin mod + Cold mod -> Viral; Valence Heat + Shock Trooper Electricity -> Radiation
    const res = combineElements(
      { impact: 100 },
      [
        { source: 'slot:1:Infected Clip', damageType: 'toxin', value: 90 },
        { source: 'slot:2:Cryo Rounds', damageType: 'cold', value: 90 },
      ],
      [],
      { source: 'valence:heat', damageType: 'heat', value: 60 },
      [],
      [{ source: 'buff:combining:electricity', damageType: 'electricity', value: 100 }],
    );

    expect(res.damageMap.viral).toBeCloseTo(180, 5);
    expect(res.damageMap.radiation).toBeCloseTo(160, 5);
    expect(res.damageMap.heat).toBeUndefined();
    expect(res.damageMap.electricity).toBeUndefined();
  });

  it('evaluates Heat mod + Shock Trooper as Radiation in both direct and radial attacks', () => {
    const launcher = makeWeapon({
      id: 'launcher',
      name: 'Test Launcher',
      category: 'primary',
      attacks: [
        {
          id: 'main',
          name: 'Direct + Radial',
          modeGroup: 'normal',
          damage: { impact: 100 },
          radialDamage: { impact: 50 },
          radialRadius: 5,
          critChance: 0,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
        },
      ],
    });

    const hellfire = makeMod({
      id: 'hellfire',
      name: 'Hellfire',
      effects: [{ stat: 'heat', operation: 'additive', baseValue: 0.9, condition: 'always' }],
    });

    const res = evaluateBuild({
      item: launcher,
      build: makeBuild({
        id: 'b_rad',
        itemId: launcher.id,
        itemCategory: 'primary',
        slots: [{ slotIndex: 0, kind: 'main', modId: hellfire.id, modRank: 5 }],
        standaloneBuffs: {
          combiningElementalBuffs: { electricity: 1.0 },
          standaloneElementalBuffs: { void: 0.26 },
        },
      }),
      modsById: { [hellfire.id]: hellfire },
    });

    // Direct: 100 impact + 90 heat + 100 electricity => 190 radiation + 26 standalone void
    expect(res.weaponStats!.damageBreakdown.direct.radiation).toBeCloseTo(190, 5);
    expect(res.weaponStats!.damageBreakdown.direct.void).toBeCloseTo(26, 5);
    expect(res.weaponStats!.damageBreakdown.direct.heat).toBeUndefined();
    expect(res.weaponStats!.damageBreakdown.direct.electricity).toBeUndefined();

    // Radial: 50 impact + 45 heat + 50 electricity => 95 radiation + 13 standalone void
    expect(res.weaponStats!.damageBreakdown.radial!.radiation).toBeCloseTo(95, 5);
    expect(res.weaponStats!.damageBreakdown.radial!.void).toBeCloseTo(13, 5);
  });

  it('keeps Venom Dose, Smite Infusion, Nourish, Toxic Lash, Thermal Transfer, and Xatas Whisper standalone', () => {
    const rifle = makeWeapon({
      id: 'rifle',
      name: 'Test Rifle',
      category: 'primary',
      attacks: [
        {
          id: 'main',
          name: 'Main',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
        },
      ],
    });

    const heatMod = makeMod({
      id: 'heat_mod',
      name: 'Hellfire',
      effects: [{ stat: 'heat', operation: 'additive', baseValue: 0.9, condition: 'always' }],
    });

    const buffs = {};
    applySharedBuffToExternalBuffs(buffs, 'venom-dose', { abilityStrength: 1.0 });
    applySharedBuffToExternalBuffs(buffs, 'smite-infusion', { abilityStrength: 1.0 });
    applySharedBuffToExternalBuffs(buffs, 'nourish', { abilityStrength: 1.0 });
    applySharedBuffToExternalBuffs(buffs, 'toxic-lash', {
      abilityStrength: 1.0,
      weaponCategory: 'primary',
    });
    applySharedBuffToExternalBuffs(buffs, 'thermal-transfer', {
      abilityStrength: 1.0,
      params: { thermalTransferElement: 'cold' },
    });
    applySharedBuffToExternalBuffs(buffs, 'xatas-whisper', { abilityStrength: 1.0 });

    const res = evaluateBuild({
      item: rifle,
      build: makeBuild({
        id: 'b_standalone',
        itemId: rifle.id,
        itemCategory: 'primary',
        slots: [{ slotIndex: 0, kind: 'main', modId: heatMod.id, modRank: 5 }],
        standaloneBuffs: buffs,
      }),
      modsById: { [heatMod.id]: heatMod },
    });

    const direct = res.weaponStats!.damageBreakdown.direct;
    // Heat mod does NOT combine with Thermal Transfer Cold or Toxic Lash Toxin!
    expect(direct.heat).toBeCloseTo(90, 5);
    expect(direct.cold).toBeCloseTo(75, 5);
    expect(direct.toxin).toBeCloseTo(30, 5);
    expect(direct.blast).toBeUndefined();
    expect(direct.gas).toBeUndefined();
    expect(direct.viral).toBeCloseTo(75, 5);
    expect(direct.corrosive).toBeCloseTo(100, 5);
    expect(direct.radiation).toBeCloseTo(100, 5);
    expect(direct.void).toBeCloseTo(26, 5);
  });

  it('fixes Xatas Whisper to emit standalone Void instead of baseDamagePercent in evaluateLoadout', () => {
    const wf = makeWarframe({ id: 'xaku', name: 'Xaku' });
    const rifle = makeWeapon({
      id: 'rifle',
      name: 'Rifle',
      category: 'primary',
      attacks: [
        {
          id: 'main',
          name: 'Main',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
        },
      ],
    });

    const intensify = makeMod({
      id: 'intensify',
      name: 'Intensify',
      category: 'warframe',
      effects: [
        {
          stat: 'abilityStrength',
          operation: 'additive',
          valuesByRank: [0.05, 0.1, 0.15, 0.2, 0.25, 0.3],
          condition: 'always',
        },
      ],
    });

    const wfBuild = makeBuild({
      id: 'wf_b',
      itemId: wf.id,
      itemCategory: 'warframe',
      slots: [{ slotIndex: 0, kind: 'main', modId: intensify.id, modRank: 5 }],
      helminth: { replacedSlot: 1, abilityId: 'xatas_whisper' },
    });
    const rBuild = makeBuild({ id: 'r_b', itemId: rifle.id, itemCategory: 'primary' });

    const loadout: Loadout = {
      id: 'l_xata',
      schemaVersion: 1,
      name: 'Xata Loadout',
      updatedAt: 0,
      warframeBuildId: wfBuild.id,
      primaryBuildId: rBuild.id,
      activeAbilityBuffs: ['xata'], // alias must NOT double-count!
    };

    const res = evaluateLoadout({
      loadout,
      buildsById: { [wfBuild.id]: wfBuild, [rBuild.id]: rBuild },
      itemsById: { [wf.id]: wf, [rifle.id]: rifle },
      modsById: { [intensify.id]: intensify },
    });

    expect(res.abilityStrength).toBeCloseTo(1.3, 5);
    expect(res.derivedWeaponBuffs.baseDamagePercent ?? 0).toBeCloseTo(0, 5);
    expect(res.derivedWeaponBuffs.standaloneElementalBuffs?.void).toBeCloseTo(
      0.26 * 1.3,
      5,
    );
    // Impact remains 100 (NOT scaled by baseDamagePercent), standalone Void is 33.8
    expect(res.primary!.weaponStats!.damageBreakdown.direct.impact).toBeCloseTo(100, 5);
    expect(res.primary!.weaponStats!.damageBreakdown.direct.void).toBeCloseTo(
      100 * 0.26 * 1.3,
      5,
    );
  });

  it('scales Toxic Lash (0.3 guns / 0.6 melee), caps Critical Surge at 2.5 (primary only), and scopes Furious Javelin (melee only)', () => {
    const wf = makeWarframe({ id: 'wf_multi', name: 'Multi WF' });
    const intensify = makeMod({
      id: 'intensify',
      name: 'Intensify',
      category: 'warframe',
      effects: [
        {
          stat: 'abilityStrength',
          operation: 'additive',
          baseValue: 0.5,
          condition: 'always',
        },
      ],
    });

    const primary = makeWeapon({
      id: 'primary',
      name: 'Primary',
      category: 'primary',
      attacks: [
        {
          id: 'main',
          name: 'Main',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0.2,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
        },
      ],
    });
    const secondary = makeWeapon({
      id: 'secondary',
      name: 'Secondary',
      category: 'secondary',
      attacks: [
        {
          id: 'main',
          name: 'Main',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0.2,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
        },
      ],
    });
    const melee = makeWeapon({
      id: 'melee',
      name: 'Melee',
      category: 'melee',
      attacks: [
        {
          id: 'main',
          name: 'Main',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0.2,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
          melee: { range: 2.5, followThrough: 0.7 },
        },
      ],
    });

    const wfBuild = makeBuild({
      id: 'wf_b',
      itemId: wf.id,
      itemCategory: 'warframe',
      slots: [{ slotIndex: 0, kind: 'main', modId: intensify.id, modRank: 5 }],
    });
    const pBuild = makeBuild({ id: 'p_b', itemId: primary.id, itemCategory: 'primary' });
    const sBuild = makeBuild({
      id: 's_b',
      itemId: secondary.id,
      itemCategory: 'secondary',
    });
    const mBuild = makeBuild({ id: 'm_b', itemId: melee.id, itemCategory: 'melee' });

    const res = evaluateLoadout({
      loadout: {
        id: 'l_scoped',
        schemaVersion: 1,
        name: 'Scoped Loadout',
        updatedAt: 0,
        warframeBuildId: wfBuild.id,
        primaryBuildId: pBuild.id,
        secondaryBuildId: sBuild.id,
        meleeBuildId: mBuild.id,
        activeAbilityBuffs: ['toxic-lash', 'critical-surge', 'furious-javelin'],
        extraExternalBuffs: {
          params: {
            criticalSurgeMeters: 40, // 0.1 * 40 * 1.5 = 6.0 -> capped at 2.5!
            furiousJavelinEnemies: 4, // 0.15 * 4 * 1.5 = 0.9
          },
        },
      },
      buildsById: {
        [wfBuild.id]: wfBuild,
        [pBuild.id]: pBuild,
        [sBuild.id]: sBuild,
        [mBuild.id]: mBuild,
      },
      itemsById: {
        [wf.id]: wf,
        [primary.id]: primary,
        [secondary.id]: secondary,
        [melee.id]: melee,
      },
      modsById: { [intensify.id]: intensify },
    });

    expect(res.abilityStrength).toBeCloseTo(1.5, 5);

    // Primary: Toxic Lash = 0.3 * 1.5 = 45 toxin; Critical Surge capped at 2.5 => 0.2 * (1 + 2.5) = 0.7; NO Furious Javelin
    expect(res.primary!.weaponStats!.damageBreakdown.direct.impact).toBeCloseTo(100, 5);
    expect(res.primary!.weaponStats!.damageBreakdown.direct.toxin).toBeCloseTo(45, 5);
    expect(res.primary!.weaponStats!.critChance).toBeCloseTo(0.7, 5);

    // Secondary: Toxic Lash = 45 toxin; NO Critical Surge; NO Furious Javelin
    expect(res.secondary!.weaponStats!.damageBreakdown.direct.impact).toBeCloseTo(100, 5);
    expect(res.secondary!.weaponStats!.damageBreakdown.direct.toxin).toBeCloseTo(45, 5);
    expect(res.secondary!.weaponStats!.critChance).toBeCloseTo(0.2, 5);

    // Melee: Furious Javelin = +0.9 base dmg => 190 impact; Toxic Lash = 0.6 * 1.5 = 0.9 * 190 = 171 toxin; NO Critical Surge
    expect(res.melee!.weaponStats!.damageBreakdown.direct.impact).toBeCloseTo(190, 5);
    expect(res.melee!.weaponStats!.damageBreakdown.direct.toxin).toBeCloseTo(171, 5);
    expect(res.melee!.weaponStats!.critChance).toBeCloseTo(0.2, 5);
  });

  it('auto-enables equipped augment buff Shock Trooper on Loadout Warframe and supports !shock-trooper opt-out', () => {
    const volt = makeWarframe({ id: 'volt', name: 'Volt' });
    const shockTrooper = makeMod({
      id: 'shock_trooper',
      name: 'Shock Trooper',
      category: 'warframe',
      exclusiveWarframeIds: ['volt'],
      effects: [],
    });
    const intensify = makeMod({
      id: 'intensify',
      name: 'Intensify',
      category: 'warframe',
      effects: [
        {
          stat: 'abilityStrength',
          operation: 'additive',
          baseValue: 0.3,
          condition: 'always',
        },
      ],
    });
    const heatRifle = makeWeapon({
      id: 'heat_rifle',
      name: 'Heat Rifle',
      category: 'primary',
      attacks: [
        {
          id: 'main',
          name: 'Main',
          modeGroup: 'normal',
          damage: { heat: 100 },
          critChance: 0,
          critMultiplier: 2,
          statusChance: 0,
          multishot: 1,
          fireRate: 1,
        },
      ],
    });

    const wfBuild = makeBuild({
      id: 'volt_b',
      itemId: volt.id,
      itemCategory: 'warframe',
      slots: [
        { slotIndex: 0, kind: 'main', modId: shockTrooper.id, modRank: 3 },
        { slotIndex: 1, kind: 'main', modId: intensify.id, modRank: 5 },
      ],
    });
    const rBuild = makeBuild({ id: 'r_b', itemId: heatRifle.id, itemCategory: 'primary' });

    const common = {
      buildsById: { [wfBuild.id]: wfBuild, [rBuild.id]: rBuild },
      itemsById: { [volt.id]: volt, [heatRifle.id]: heatRifle },
      modsById: { [shockTrooper.id]: shockTrooper, [intensify.id]: intensify },
    };

    // Auto-enabled with empty activeAbilityBuffs!
    const enabledRes = evaluateLoadout({
      ...common,
      loadout: {
        id: 'l_auto',
        schemaVersion: 1,
        name: 'Auto Shock Trooper',
        updatedAt: 0,
        warframeBuildId: wfBuild.id,
        primaryBuildId: rBuild.id,
        activeAbilityBuffs: [],
      },
    });
    expect(enabledRes.abilityStrength).toBeCloseTo(1.3, 5);
    expect(enabledRes.derivedWeaponBuffs.combiningElementalBuffs?.electricity).toBeCloseTo(
      1.3,
      5,
    );
    // Innate 100 Heat + 130 Electricity from Shock Trooper => 230 Radiation
    expect(enabledRes.primary!.weaponStats!.damageBreakdown.direct.radiation).toBeCloseTo(
      230,
      5,
    );

    // Explicitly toggled off with '!shock-trooper'
    const disabledRes = evaluateLoadout({
      ...common,
      loadout: {
        id: 'l_off',
        schemaVersion: 1,
        name: 'Disabled Shock Trooper',
        updatedAt: 0,
        warframeBuildId: wfBuild.id,
        primaryBuildId: rBuild.id,
        activeAbilityBuffs: ['!shock-trooper'],
      },
    });
    expect(
      disabledRes.derivedWeaponBuffs.combiningElementalBuffs?.electricity ?? 0,
    ).toBeCloseTo(0, 5);
    expect(disabledRes.primary!.weaponStats!.damageBreakdown.direct.heat).toBeCloseTo(100, 5);
    expect(disabledRes.primary!.weaponStats!.damageBreakdown.direct.radiation).toBeUndefined();
  });

  it('applies Biting Frost, Covenant, Shadow Haze, and Haste Mote with authentic Strength scaling', () => {
    const frost = makeWarframe({ id: 'frost', name: 'Frost' });
    const intensify = makeMod({
      id: 'intensify',
      name: 'Intensify',
      category: 'warframe',
      effects: [
        {
          stat: 'abilityStrength',
          operation: 'additive',
          baseValue: 1.0,
          condition: 'always',
        },
      ],
    });
    const wfBuild = makeBuild({
      id: 'frost_b',
      itemId: frost.id,
      itemCategory: 'warframe',
      slots: [{ slotIndex: 0, kind: 'main', modId: intensify.id, modRank: 5 }],
    });
    const rifle = makeWeapon({
      id: 'rifle',
      name: 'Rifle',
      category: 'primary',
      attacks: [
        {
          id: 'main',
          name: 'Main',
          modeGroup: 'normal',
          damage: { impact: 100 },
          critChance: 0.2,
          critMultiplier: 2.0,
          statusChance: 0,
          multishot: 1,
          fireRate: 2.0,
        },
      ],
    });
    const rBuild = makeBuild({ id: 'r_b', itemId: rifle.id, itemCategory: 'primary' });

    const res = evaluateLoadout({
      loadout: {
        id: 'l_crit',
        schemaVersion: 1,
        name: 'Crit Buffs',
        updatedAt: 0,
        warframeBuildId: wfBuild.id,
        primaryBuildId: rBuild.id,
        activeAbilityBuffs: ['biting-frost', 'covenant', 'shadow-haze', 'haste-mote'],
      },
      buildsById: { [wfBuild.id]: wfBuild, [rBuild.id]: rBuild },
      itemsById: { [frost.id]: frost, [rifle.id]: rifle },
      modsById: { [intensify.id]: intensify },
    });

    // Strength = 2.0
    // Biting Frost: +2.0 additive CC, +2.0 CD (NO strength scaling)
    // Covenant: +0.5 flat CC (NO strength scaling)
    // Shadow Haze: +0.5 * 2.0 = +1.0 flat CC
    // Haste Mote: +0.3 * 2.0 = +0.6 fireRate
    expect(res.primary!.weaponStats!.critChance).toBeCloseTo(
      0.2 * (1 + 2.0) + (0.5 + 1.0),
      5,
    );
    expect(res.primary!.weaponStats!.critMultiplier).toBeCloseTo(2.0 + 2.0, 5);
    expect(res.primary!.weaponStats!.fireRate).toBeCloseTo(2.0 * (1 + 0.6), 5);
  });
});
