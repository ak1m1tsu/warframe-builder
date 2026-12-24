import type {
  AbilityDefinition,
  Arcane,
  ArchonShardBonus,
  Build,
  CalculationResult,
  Damage30Config,
  DamageMap,
  DamageType,
  EnemyTarget,
  ExternalBuffs,
  HelminthAbility,
  Loadout,
  Mod,
  Phase2Catalog,
  Riven,
  WarframeBuffDef,
  WarframeItem,
  WeaponItem,
} from '@wf-builder/data';
import { DEFAULT_DAMAGE30_CONFIG } from '../defaults.js';
import { evaluateBuild } from '../evaluate.js';
import { evaluateWarframe } from '../combat/warframe.js';

export interface WarframePhase2Options {
  helminthAbilitiesById?: Record<string, HelminthAbility>;
  archonShardBonusesById?: Record<string, ArchonShardBonus>;
  warframeBuffsById?: Record<string, WarframeBuffDef>;
  activeAbilityBuffs?: string[];
}

export interface ArchonShardAggregate {
  warframeFlat: Partial<
    Record<
      | 'health'
      | 'shield'
      | 'armor'
      | 'energy'
      | 'sprintSpeed'
      | 'abilityStrength'
      | 'abilityDuration'
      | 'abilityEfficiency'
      | 'abilityRange'
      | 'castingSpeed'
      | 'parkourVelocity',
      number
    >
  >;
  emeraldCorrosiveMaxStacksBonus: number;
  violetMeleeCritDamageBase: number;
  primaryElectricityBonus: number;
  secondaryCritPerHeatKillBonus: number;
  weaponBuffs: ExternalBuffs;
}

export function resolveHelminthAbilities(
  abilities: AbilityDefinition[],
  build: Build,
  helminthAbilitiesById?: Record<string, HelminthAbility>,
): {
  abilities: AbilityDefinition[];
  subsumedHelminth?: HelminthAbility;
} {
  if (!build.helminth) {
    return { abilities };
  }
  const subsumed = helminthAbilitiesById?.[build.helminth.abilityId];
  const replacedSlot = build.helminth.replacedSlot;

  const replacementDef: AbilityDefinition = subsumed
    ? {
        id: subsumed.id,
        name: subsumed.name,
        slot: replacedSlot,
        description: subsumed.description,
        energyCost: subsumed.energyCost,
        isHelminth: true,
        baseStats:
          subsumed.baseBuffValue !== undefined
            ? { buffValue: subsumed.baseBuffValue }
            : {},
        scaling:
          subsumed.baseBuffValue !== undefined
            ? { buffValue: subsumed.scalesWithStrength ? 'strength' : 'none' }
            : {},
      }
    : {
        id: build.helminth.abilityId,
        name: build.helminth.abilityId,
        slot: replacedSlot,
        description: '',
        energyCost: 50,
        isHelminth: true,
        baseStats: {},
        scaling: {},
      };

  let replaced = false;
  const next = abilities.map((ab) => {
    if (ab.slot === replacedSlot) {
      replaced = true;
      return replacementDef;
    }
    return ab;
  });

  if (!replaced) {
    next.push(replacementDef);
  }

  return {
    abilities: next,
    subsumedHelminth: subsumed,
  };
}

/**
 * Aggregates all 6 Archon Shard colors (normal & Tauforged) across a Warframe build.
 * Supports catalog lookup via `archonShardBonusesById` plus standard fallback IDs.
 */
export function aggregateArchonShards(
  build: Build,
  archonShardBonusesById?: Record<string, ArchonShardBonus>,
): ArchonShardAggregate {
  const result: ArchonShardAggregate = {
    warframeFlat: {},
    emeraldCorrosiveMaxStacksBonus: 0,
    violetMeleeCritDamageBase: 0,
    primaryElectricityBonus: 0,
    secondaryCritPerHeatKillBonus: 0,
    weaponBuffs: {},
  };

  if (!build.archonShards || build.archonShards.length === 0) {
    return result;
  }

  for (const shard of build.archonShards) {
    const def = archonShardBonusesById?.[shard.bonusId];
    if (def) {
      const rawVal = shard.tauforged ? def.tauforgedValue : def.normalValue;
      const val = def.unit === 'percent' ? rawVal / 100 : rawVal;
      switch (def.stat) {
        case 'corrosiveMaxStacks':
          result.emeraldCorrosiveMaxStacksBonus += Math.round(rawVal);
          break;
        case 'meleeCritDamageDoubleOver500Energy':
          result.violetMeleeCritDamageBase += val;
          break;
        case 'primaryElectricity':
          result.primaryElectricityBonus += val;
          break;
        case 'secondaryCritPerHeatKill':
          result.secondaryCritPerHeatKillBonus += val;
          break;
        case 'health':
        case 'shield':
        case 'armor':
        case 'energy':
        case 'sprintSpeed':
        case 'abilityStrength':
        case 'abilityDuration':
        case 'abilityEfficiency':
        case 'abilityRange':
        case 'castingSpeed':
        case 'parkourVelocity':
          result.warframeFlat[def.stat] = (result.warframeFlat[def.stat] ?? 0) + val;
          break;
        case 'critMultiplier':
          result.weaponBuffs.critDamageAdditive =
            (result.weaponBuffs.critDamageAdditive ?? 0) + val;
          break;
        case 'critChance':
          result.weaponBuffs.additiveCritChance =
            (result.weaponBuffs.additiveCritChance ?? 0) + val;
          break;
        default:
          break;
      }
      continue;
    }

    // Standard fallback resolution for well-known shard bonus IDs when catalog isn't passed
    const id = shard.bonusId.toLowerCase();
    const isTau = shard.tauforged;
    if (shard.color === 'emerald' && id.includes('corrosive')) {
      result.emeraldCorrosiveMaxStacksBonus += isTau ? 3 : 2;
    } else if (shard.color === 'violet' && id.includes('melee') && id.includes('crit')) {
      result.violetMeleeCritDamageBase += isTau ? 0.37 : 0.25;
    } else if (shard.color === 'crimson' && id.includes('strength')) {
      result.warframeFlat.abilityStrength =
        (result.warframeFlat.abilityStrength ?? 0) + (isTau ? 0.15 : 0.1);
    } else if (shard.color === 'crimson' && id.includes('duration')) {
      result.warframeFlat.abilityDuration =
        (result.warframeFlat.abilityDuration ?? 0) + (isTau ? 0.15 : 0.1);
    } else if (shard.color === 'azure' && id.includes('energy')) {
      result.warframeFlat.energy =
        (result.warframeFlat.energy ?? 0) + (isTau ? 75 : 50);
    } else if (shard.color === 'azure' && id.includes('armor')) {
      result.warframeFlat.armor =
        (result.warframeFlat.armor ?? 0) + (isTau ? 225 : 150);
    } else if (shard.color === 'azure' && id.includes('health')) {
      result.warframeFlat.health =
        (result.warframeFlat.health ?? 0) + (isTau ? 225 : 150);
    } else if (shard.color === 'azure' && id.includes('shield')) {
      result.warframeFlat.shield =
        (result.warframeFlat.shield ?? 0) + (isTau ? 225 : 150);
    } else if (shard.color === 'amber' && id.includes('casting')) {
      result.warframeFlat.castingSpeed =
        (result.warframeFlat.castingSpeed ?? 0) + (isTau ? 0.375 : 0.25);
    } else if (shard.color === 'amber' && id.includes('parkour')) {
      result.warframeFlat.parkourVelocity =
        (result.warframeFlat.parkourVelocity ?? 0) + (isTau ? 0.225 : 0.15);
    } else if (shard.color === 'topaz' && id.includes('secondary') && id.includes('crit')) {
      result.secondaryCritPerHeatKillBonus += isTau ? 0.75 : 0.5;
    } else if (shard.color === 'violet' && id.includes('electricity')) {
      result.primaryElectricityBonus += isTau ? 0.45 : 0.3;
    }
  }

  return result;
}

function mergeBuffs(a: ExternalBuffs | undefined, b: ExternalBuffs | undefined): ExternalBuffs {
  if (!a && !b) {
    return {};
  }
  if (!a) {
    return { ...b };
  }
  if (!b) {
    return { ...a };
  }
  return {
    roarPercent: (a.roarPercent ?? 0) + (b.roarPercent ?? 0),
    nourishViralPercent: (a.nourishViralPercent ?? 0) + (b.nourishViralPercent ?? 0),
    eclipsePercent: (a.eclipsePercent ?? 0) + (b.eclipsePercent ?? 0),
    flatCritChance: (a.flatCritChance ?? 0) + (b.flatCritChance ?? 0),
    additiveCritChance: (a.additiveCritChance ?? 0) + (b.additiveCritChance ?? 0),
    critDamageAdditive: (a.critDamageAdditive ?? 0) + (b.critDamageAdditive ?? 0),
    baseDamagePercent: (a.baseDamagePercent ?? 0) + (b.baseDamagePercent ?? 0),
    fireRatePercent: (a.fireRatePercent ?? 0) + (b.fireRatePercent ?? 0),
    reloadSpeedPercent: (a.reloadSpeedPercent ?? 0) + (b.reloadSpeedPercent ?? 0),
    multishotPercent: (a.multishotPercent ?? 0) + (b.multishotPercent ?? 0),
    abilityStrengthFlat: (a.abilityStrengthFlat ?? 0) + (b.abilityStrengthFlat ?? 0),
    damageReductionSources: [
      ...(a.damageReductionSources ?? []),
      ...(b.damageReductionSources ?? []),
    ],
  };
}

function applyBuffType(
  target: ExternalBuffs,
  buffType: 'roar' | 'nourish' | 'eclipse' | 'vex_armor' | 'xata' | 'other',
  value: number,
): void {
  switch (buffType) {
    case 'roar':
      target.roarPercent = (target.roarPercent ?? 0) + value;
      break;
    case 'nourish':
      target.nourishViralPercent = (target.nourishViralPercent ?? 0) + value;
      break;
    case 'eclipse':
      target.eclipsePercent = (target.eclipsePercent ?? 0) + value;
      break;
    case 'vex_armor':
    case 'xata':
      target.baseDamagePercent = (target.baseDamagePercent ?? 0) + value;
      break;
    default:
      break;
  }
}

export interface LoadoutEvaluationInput {
  loadout: Loadout;
  buildsById: Record<string, Build>;
  itemsById: Record<string, WarframeItem | WeaponItem>;
  modsById: Record<string, Mod>;
  arcanesById?: Record<string, Arcane>;
  rivensById?: Record<string, Riven>;
  enemy?: EnemyTarget;
  damage30?: Damage30Config;
  phase2Catalog?: Partial<Phase2Catalog>;
}

export interface LoadoutEvaluationResult {
  warframe?: CalculationResult;
  primary?: CalculationResult;
  secondary?: CalculationResult;
  melee?: CalculationResult;
  exalted: Record<string, CalculationResult>;
  derivedWeaponBuffs: ExternalBuffs;
  abilityStrength: number;
  corrosiveMaxStacks: number;
}

/**
 * Scales an Exalted weapon's base attack damage map by Ability Strength
 * for standard multiplicative Exalted weapons (e.g. Exalted Blade).
 */
function scaleWeaponForMultiplicativeExalted(
  weapon: WeaponItem,
  abilityStrength: number,
): WeaponItem {
  return {
    ...weapon,
    attacks: weapon.attacks.map((atk) => {
      const scaledDamage: DamageMap = {};
      for (const [k, v] of Object.entries(atk.damage)) {
        if (v !== undefined && v > 0) {
          scaledDamage[k as DamageType] = v * abilityStrength;
        }
      }
      const scaledRadial: DamageMap | undefined = atk.radialDamage
        ? Object.fromEntries(
            Object.entries(atk.radialDamage).map(([k, v]) => [
              k,
              v !== undefined ? v * abilityStrength : v,
            ]),
          )
        : undefined;
      return {
        ...atk,
        damage: scaledDamage,
        radialDamage: scaledRadial,
      };
    }),
  };
}

/**
 * Evaluates a full linked Warframe Loadout:
 * 1. Evaluates the Warframe first (with Helminth subsume, all 6 Archon Shards, and active buffs).
 * 2. Auto-flows `derivedWeaponBuffs`, `abilityStrength`, Emerald Corrosive stack cap, and
 *    Violet melee crit damage (doubled when Warframe energy >= 500) into Primary, Secondary,
 *    Melee, and linked Exalted weapons.
 * 3. For Exalted weapons:
 *    - `multiplicative` (default): multiplies base weapon damage by `abilityStrength`.
 *    - `additive_regulators` (Mesa's Regulators): adds `1.5 * abilityStrength` to `baseDamagePercent`.
 */
export function evaluateLoadout(input: LoadoutEvaluationInput): LoadoutEvaluationResult {
  const {
    loadout,
    buildsById,
    itemsById,
    modsById,
    arcanesById = {},
    rivensById = {},
    enemy,
    damage30 = DEFAULT_DAMAGE30_CONFIG,
    phase2Catalog,
  } = input;

  const helminthAbilitiesById = phase2Catalog?.helminthAbilities
    ? Object.fromEntries(phase2Catalog.helminthAbilities.map((h) => [h.id, h]))
    : undefined;
  const archonShardBonusesById = phase2Catalog?.archonShards
    ? Object.fromEntries(phase2Catalog.archonShards.map((s) => [s.id, s]))
    : undefined;
  const warframeBuffsById = phase2Catalog?.warframeBuffs;

  let warframeResult: CalculationResult | undefined;
  let derivedWeaponBuffs: ExternalBuffs = mergeBuffs(undefined, loadout.extraExternalBuffs);
  let abilityStrength = 1.0;
  let corrosiveMaxStacks = damage30.corrosiveMaxStacksDefault;
  let meleeShardBuffs: ExternalBuffs = {};
  let secondaryShardBuffs: ExternalBuffs = {};

  if (loadout.warframeBuildId) {
    const wfBuild = buildsById[loadout.warframeBuildId];
    const wfItem = wfBuild ? itemsById[wfBuild.itemId] : undefined;
    if (wfBuild && wfItem && wfItem.category === 'warframe') {
      const wfStats = evaluateWarframe(
        wfItem,
        wfBuild,
        modsById,
        arcanesById,
        loadout.extraExternalBuffs,
        {
          helminthAbilitiesById,
          archonShardBonusesById,
          warframeBuffsById,
          activeAbilityBuffs: loadout.activeAbilityBuffs,
        },
      );

      const wfCap = evaluateBuild({
        item: wfItem,
        build: wfBuild,
        modsById,
        arcanesById,
        rivensById,
        extraExternalBuffs: loadout.extraExternalBuffs,
      });

      warframeResult = {
        ...wfCap,
        warframeStats: wfStats,
      };

      abilityStrength = wfStats.abilityStats.strength;
      derivedWeaponBuffs = mergeBuffs(derivedWeaponBuffs, wfStats.derivedWeaponBuffs);

      // Shard cross-slot bonuses
      const shardAgg = aggregateArchonShards(wfBuild, archonShardBonusesById);
      corrosiveMaxStacks = Math.min(
        14,
        damage30.corrosiveMaxStacksDefault + shardAgg.emeraldCorrosiveMaxStacksBonus,
      );

      if (shardAgg.violetMeleeCritDamageBase > 0) {
        const violetMult = wfStats.energy >= 500 ? 2 : 1;
        meleeShardBuffs = {
          critDamageAdditive: shardAgg.violetMeleeCritDamageBase * violetMult,
        };
      }
      if (shardAgg.secondaryCritPerHeatKillBonus > 0) {
        secondaryShardBuffs = {
          additiveCritChance: shardAgg.secondaryCritPerHeatKillBonus,
        };
      }
    }
  }

  // Apply Emerald Corrosive max stacks cap to the enemy target if present
  const adjustedEnemy: EnemyTarget | undefined = enemy
    ? {
        ...enemy,
        debuffs: {
          ...enemy.debuffs,
          corrosiveStacks: Math.min(corrosiveMaxStacks, enemy.debuffs.corrosiveStacks),
        },
      }
    : undefined;

  const evalWeaponSlot = (
    buildId: string | undefined,
    extraBuffs?: ExternalBuffs,
  ): CalculationResult | undefined => {
    if (!buildId) {
      return undefined;
    }
    const wBuild = buildsById[buildId];
    const wItem = wBuild ? itemsById[wBuild.itemId] : undefined;
    if (!wBuild || !wItem || wItem.category === 'warframe') {
      return undefined;
    }
    return evaluateBuild({
      item: wItem,
      build: wBuild,
      modsById,
      arcanesById,
      rivensById,
      enemy: adjustedEnemy,
      damage30,
      extraExternalBuffs: mergeBuffs(derivedWeaponBuffs, extraBuffs),
    });
  };

  const primary = evalWeaponSlot(loadout.primaryBuildId);
  const secondary = evalWeaponSlot(loadout.secondaryBuildId, secondaryShardBuffs);
  const melee = evalWeaponSlot(loadout.meleeBuildId, meleeShardBuffs);

  const exalted: Record<string, CalculationResult> = {};
  if (loadout.exaltedBuildIds) {
    for (const [exaltedId, buildId] of Object.entries(loadout.exaltedBuildIds)) {
      const exBuild = buildsById[buildId];
      const exItem = exBuild ? itemsById[exBuild.itemId] : undefined;
      if (!exBuild || !exItem || exItem.category === 'warframe') {
        continue;
      }

      const mode = exItem.exaltedStrengthMode ?? 'multiplicative';
      if (mode === 'additive_regulators') {
        // Mesa's Regulators: +150% * Ability Strength additive with base damage mods (Hornet Strike)
        const regulatorsBuff: ExternalBuffs = {
          baseDamagePercent: 1.5 * abilityStrength,
        };
        exalted[exaltedId] = evaluateBuild({
          item: exItem,
          build: exBuild,
          modsById,
          arcanesById,
          rivensById,
          enemy: adjustedEnemy,
          damage30,
          extraExternalBuffs: mergeBuffs(derivedWeaponBuffs, regulatorsBuff),
        });
      } else {
        // Standard Exalted (e.g. Exalted Blade): multiplicative base damage scaling
        const scaledItem = scaleWeaponForMultiplicativeExalted(exItem, abilityStrength);
        exalted[exaltedId] = evaluateBuild({
          item: scaledItem,
          build: exBuild,
          modsById,
          arcanesById,
          rivensById,
          enemy: adjustedEnemy,
          damage30,
          extraExternalBuffs: derivedWeaponBuffs,
        });
      }
    }
  }

  return {
    warframe: warframeResult,
    primary,
    secondary,
    melee,
    exalted,
    derivedWeaponBuffs,
    abilityStrength,
    corrosiveMaxStacks,
  };
}

export { applyBuffType, mergeBuffs };
