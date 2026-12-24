import {
  applySharedBuffToExternalBuffs,
  getBuffDef,
  getBuffForAugmentModName,
  mergeExternalBuffs,
  normalizeBuffId,
  type SharedBuffDef,
} from '@wf-builder/data';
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
  ItemCategory,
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
  /**
   * When true (used by `evaluateLoadout`), buffs whose value or applicability depends
   * on weapon category (`Toxic Lash`, `Furious Javelin`, `Critical Surge`) are deferred
   * so the loadout evaluator can apply them per weapon slot.
   */
  deferCategoryScopedBuffs?: boolean;
}

export function isCategoryScopedBuff(def: SharedBuffDef): boolean {
  return (def.scope !== undefined && def.scope !== 'all') || def.meleeBaseValue !== undefined;
}

/**
 * Resolves effective active Warframe ability/augment buff IDs.
 * - Entries starting with `!` (e.g. `!shock-trooper`) act as explicit opt-out tombstones
 *   so auto-enabled augment buffs (or Helminth buffs) can be toggled off without schema changes.
 * - Equipped augment mods whose `name` maps in `BUFF_REGISTRY` auto-enable unless suppressed.
 */
export function resolveActiveWarframeBuffIds(
  equippedMods: Mod[],
  rawActiveAbilityBuffs: string[] = [],
): {
  activeBuffIds: string[];
  disabledBuffIds: Set<string>;
} {
  const disabledBuffIds = new Set<string>();
  const activeBuffIds: string[] = [];
  const seenNormalized = new Set<string>();

  for (const raw of rawActiveAbilityBuffs) {
    if (raw.startsWith('!')) {
      disabledBuffIds.add(normalizeBuffId(raw.slice(1)));
      continue;
    }
    const norm = normalizeBuffId(raw);
    if (!seenNormalized.has(norm)) {
      seenNormalized.add(norm);
      activeBuffIds.push(raw);
    }
  }

  for (const mod of equippedMods) {
    const augDef = getBuffForAugmentModName(mod.name);
    if (!augDef) {
      continue;
    }
    if (!disabledBuffIds.has(augDef.id) && !seenNormalized.has(augDef.id)) {
      seenNormalized.add(augDef.id);
      activeBuffIds.push(augDef.id);
    }
  }

  return { activeBuffIds, disabledBuffIds };
}

function inferExaltedWeaponCategory(exItem: WeaponItem): ItemCategory {
  if (exItem.attacks.some((a) => Boolean(a.melee))) {
    return 'melee';
  }
  const sub = exItem.subCategory.toLowerCase();
  if (
    sub.includes('pistol') ||
    sub.includes('secondary') ||
    exItem.exaltedStrengthMode === 'additive_regulators'
  ) {
    return 'secondary';
  }
  return 'primary';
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
  healthRegenPerSec: number;
  startingEnergyPercent: number;
  healthOrbEffectiveness: number;
  energyOrbEffectiveness: number;
  equilibriumConversion: number;
  blastShieldRegen: number;
  blastHealthPerKillTotal: number;
  toxinHealthRegen: number;
  abilityDmgOnRadiation: number;
  abilityDmgOnCorrosive: number;
  abilityDmgOnElectricity: number;
  emeraldCorrosiveMaxStacksBonus: number;
  primaryStatusChanceBonus: number;
  primaryElectricityBonus: number;
  secondaryCritChanceBonus: number;
  secondaryCritPerHeatKillBonus: number;
  meleeCritDamageBonus: number;
  violetMeleeCritDamageBase: number;
  toxinStatusDamageBonus: number;
  /** @deprecated Kept empty so weapon-scoped shard bonuses never leak across slots. */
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
    healthRegenPerSec: 0,
    startingEnergyPercent: 0,
    healthOrbEffectiveness: 0,
    energyOrbEffectiveness: 0,
    equilibriumConversion: 0,
    blastShieldRegen: 0,
    blastHealthPerKillTotal: 0,
    toxinHealthRegen: 0,
    abilityDmgOnRadiation: 0,
    abilityDmgOnCorrosive: 0,
    abilityDmgOnElectricity: 0,
    emeraldCorrosiveMaxStacksBonus: 0,
    primaryStatusChanceBonus: 0,
    primaryElectricityBonus: 0,
    secondaryCritChanceBonus: 0,
    secondaryCritPerHeatKillBonus: 0,
    meleeCritDamageBonus: 0,
    violetMeleeCritDamageBase: 0,
    toxinStatusDamageBonus: 0,
    weaponBuffs: {},
  };

  if (!build.archonShards || build.archonShards.length === 0) {
    return result;
  }

  // Self-inclusive count of equipped Crimson, Azure, and Violet shards for Violet Primary Electricity
  const cavShardCount = build.archonShards.filter(
    (s) => s.color === 'crimson' || s.color === 'azure' || s.color === 'violet',
  ).length;

  for (const shard of build.archonShards) {
    const def = archonShardBonusesById?.[shard.bonusId];
    if (def) {
      // Catalog percent values are already stored as decimal fractions (e.g. 0.1 = 10%)
      const val = shard.tauforged ? def.tauforgedValue : def.normalValue;
      switch (def.stat) {
        case 'corrosiveMaxStacks':
          result.emeraldCorrosiveMaxStacksBonus += Math.round(val);
          break;
        case 'meleeCritDamageDoubleOver500Energy':
          result.violetMeleeCritDamageBase += val;
          break;
        case 'primaryElectricity': {
          const perCav = shard.tauforged ? 0.15 : 0.1;
          result.primaryElectricityBonus += val + perCav * cavShardCount;
          break;
        }
        case 'secondaryCritPerHeatKill': {
          const maxStacks = def.maxStacks ?? 50;
          result.secondaryCritPerHeatKillBonus += val * maxStacks;
          break;
        }
        case 'blastHealthPerKill': {
          const maxStacks = def.maxStacks ?? 300;
          result.blastHealthPerKillTotal += val * maxStacks;
          break;
        }
        case 'healthRegen':
          result.healthRegenPerSec += val;
          break;
        case 'startingEnergy':
          result.startingEnergyPercent += val;
          break;
        case 'healthOrbEffectiveness':
          result.healthOrbEffectiveness += val;
          break;
        case 'energyOrbEffectiveness':
          result.energyOrbEffectiveness += val;
          break;
        case 'equilibriumConversion':
          result.equilibriumConversion += val;
          break;
        case 'blastShieldRegen':
          result.blastShieldRegen += val;
          break;
        case 'toxinStatusDamage':
        case 'toxin':
          result.toxinStatusDamageBonus += val;
          break;
        case 'toxinHealthRegen':
          result.toxinHealthRegen += val;
          break;
        case 'abilityDmgOnRadiation':
          result.abilityDmgOnRadiation += val;
          break;
        case 'abilityDmgOnCorrosive':
          result.abilityDmgOnCorrosive += val;
          break;
        case 'abilityDmgOnElectricity':
          result.abilityDmgOnElectricity += val;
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
        case 'statusChance':
          if (def.scope === 'primary') {
            result.primaryStatusChanceBonus += val;
          }
          break;
        case 'critChance':
          if (def.scope === 'secondary') {
            result.secondaryCritChanceBonus += val;
          }
          break;
        case 'critMultiplier':
          if (def.scope === 'melee') {
            result.meleeCritDamageBonus += val;
          }
          break;
        default:
          break;
      }
      continue;
    }

    // Legacy fallback resolution when catalog isn't passed (preserves saved builds/share links)
    const id = shard.bonusId.toLowerCase();
    const isTau = shard.tauforged;
    if (shard.color === 'emerald' && id.includes('corrosive') && !id.includes('ability')) {
      result.emeraldCorrosiveMaxStacksBonus += isTau ? 3 : 2;
    } else if (shard.color === 'emerald' && id.includes('toxin') && id.includes('health')) {
      result.toxinHealthRegen += isTau ? 3 : 2;
    } else if (shard.color === 'emerald' && id.includes('toxin')) {
      result.toxinStatusDamageBonus += isTau ? 0.45 : 0.3;
    } else if (shard.color === 'emerald' && id.includes('corrosive') && id.includes('ability')) {
      result.abilityDmgOnCorrosive += isTau ? 0.15 : 0.1;
    } else if (shard.color === 'violet' && id.includes('melee') && id.includes('crit')) {
      result.violetMeleeCritDamageBase += isTau ? 0.375 : 0.25;
    } else if (shard.color === 'violet' && id.includes('electricity') && id.includes('ability')) {
      result.abilityDmgOnElectricity += isTau ? 0.15 : 0.1;
    } else if (shard.color === 'violet' && id.includes('electricity')) {
      result.primaryElectricityBonus +=
        (isTau ? 0.45 : 0.3) + (isTau ? 0.15 : 0.1) * cavShardCount;
    } else if (shard.color === 'violet' && id.includes('equilibrium')) {
      result.equilibriumConversion += isTau ? 0.3 : 0.2;
    } else if (
      shard.color === 'crimson' &&
      (id.includes('strength') || id.endsWith('_str') || id.endsWith('-str'))
    ) {
      result.warframeFlat.abilityStrength =
        (result.warframeFlat.abilityStrength ?? 0) + (isTau ? 0.15 : 0.1);
    } else if (shard.color === 'crimson' && id.includes('duration')) {
      result.warframeFlat.abilityDuration =
        (result.warframeFlat.abilityDuration ?? 0) + (isTau ? 0.15 : 0.1);
    } else if (shard.color === 'crimson' && id.includes('primary') && id.includes('status')) {
      result.primaryStatusChanceBonus += isTau ? 0.375 : 0.25;
    } else if (shard.color === 'crimson' && id.includes('secondary') && id.includes('crit')) {
      result.secondaryCritChanceBonus += isTau ? 0.375 : 0.25;
    } else if (shard.color === 'crimson' && id.includes('melee') && id.includes('crit')) {
      result.meleeCritDamageBonus += isTau ? 0.375 : 0.25;
    } else if (shard.color === 'azure' && id.includes('energy')) {
      result.warframeFlat.energy =
        (result.warframeFlat.energy ?? 0) + (isTau ? 75 : 50);
    } else if (shard.color === 'azure' && id.includes('armor')) {
      result.warframeFlat.armor =
        (result.warframeFlat.armor ?? 0) + (isTau ? 225 : 150);
    } else if (shard.color === 'azure' && id.includes('regen')) {
      result.healthRegenPerSec += isTau ? 7.5 : 5;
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
    } else if (shard.color === 'amber' && id.includes('health') && id.includes('orb')) {
      result.healthOrbEffectiveness += isTau ? 1.5 : 1.0;
    } else if (
      shard.color === 'amber' &&
      (id.includes('energy_orb') ||
        id.includes('energy-orb') ||
        (id.includes('orb') && !id.includes('health')))
    ) {
      result.energyOrbEffectiveness += isTau ? 0.75 : 0.5;
    } else if (shard.color === 'amber' && (id.includes('starting') || id.includes('spawn'))) {
      result.startingEnergyPercent += isTau ? 0.45 : 0.3;
    } else if (shard.color === 'topaz' && id.includes('secondary') && id.includes('crit')) {
      result.secondaryCritPerHeatKillBonus += isTau ? 0.75 : 0.5;
    } else if (shard.color === 'topaz' && id.includes('blast') && id.includes('health')) {
      result.blastHealthPerKillTotal += isTau ? 450 : 300;
    } else if (shard.color === 'topaz' && id.includes('blast') && id.includes('shield')) {
      result.blastShieldRegen += isTau ? 7.5 : 5;
    } else if (shard.color === 'topaz' && id.includes('radiation')) {
      result.abilityDmgOnRadiation += isTau ? 0.15 : 0.1;
    }
  }

  return result;
}

const mergeBuffs = mergeExternalBuffs;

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
      target.baseDamagePercent = (target.baseDamagePercent ?? 0) + value;
      break;
    case 'xata':
      target.standaloneElementalBuffs = {
        ...target.standaloneElementalBuffs,
        void: (target.standaloneElementalBuffs?.void ?? 0) + value,
      };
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
  let allWeaponShardBuffs: ExternalBuffs = {};
  let primaryShardBuffs: ExternalBuffs = {};
  let secondaryShardBuffs: ExternalBuffs = {};
  let meleeShardBuffs: ExternalBuffs = {};
  let activeWarframeBuffIds: string[] = [];
  let disabledWarframeBuffIds = new Set<string>();
  let buffParams = loadout.extraExternalBuffs?.params;

  if (loadout.warframeBuildId) {
    const wfBuild = buildsById[loadout.warframeBuildId];
    const wfItem = wfBuild ? itemsById[wfBuild.itemId] : undefined;
    if (wfBuild && wfItem && wfItem.category === 'warframe') {
      buffParams =
        wfBuild.standaloneBuffs?.params || loadout.extraExternalBuffs?.params
          ? {
              ...wfBuild.standaloneBuffs?.params,
              ...loadout.extraExternalBuffs?.params,
            }
          : undefined;

      const equippedWfMods: Mod[] = [];
      for (const slot of wfBuild.slots) {
        if (slot.modId && modsById[slot.modId]) {
          equippedWfMods.push(modsById[slot.modId]!);
        }
      }
      const resolvedIds = resolveActiveWarframeBuffIds(
        equippedWfMods,
        loadout.activeAbilityBuffs,
      );
      activeWarframeBuffIds = resolvedIds.activeBuffIds;
      disabledWarframeBuffIds = resolvedIds.disabledBuffIds;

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
          deferCategoryScopedBuffs: true,
        },
      );

      const wfCap = evaluateBuild({
        item: wfItem,
        build: wfBuild,
        modsById,
        arcanesById,
        rivensById,
        extraExternalBuffs: loadout.extraExternalBuffs,
        phase2Catalog,
      });

      warframeResult = {
        ...wfCap,
        warframeStats: wfStats,
      };

      abilityStrength = wfStats.abilityStats.strength;
      derivedWeaponBuffs = mergeBuffs(derivedWeaponBuffs, wfStats.derivedWeaponBuffs);

      // Strictly scoped Archon Shard weapon bonuses (never leaked across slots)
      const shardAgg = aggregateArchonShards(wfBuild, archonShardBonusesById);
      corrosiveMaxStacks = Math.min(
        14,
        damage30.corrosiveMaxStacksDefault + shardAgg.emeraldCorrosiveMaxStacksBonus,
      );

      if (shardAgg.toxinStatusDamageBonus > 0) {
        allWeaponShardBuffs = {
          toxinStatusDamagePercent: shardAgg.toxinStatusDamageBonus,
        };
      }
      if (shardAgg.primaryStatusChanceBonus > 0 || shardAgg.primaryElectricityBonus > 0) {
        primaryShardBuffs = {
          ...(shardAgg.primaryStatusChanceBonus > 0
            ? { statusChancePercent: shardAgg.primaryStatusChanceBonus }
            : {}),
          ...(shardAgg.primaryElectricityBonus > 0
            ? { combiningElementalBuffs: { electricity: shardAgg.primaryElectricityBonus } }
            : {}),
        };
      }
      const totalSecondaryCrit =
        shardAgg.secondaryCritChanceBonus + shardAgg.secondaryCritPerHeatKillBonus;
      if (totalSecondaryCrit > 0) {
        secondaryShardBuffs = {
          additiveCritChance: totalSecondaryCrit,
        };
      }
      const violetMult = wfStats.energy >= 500 ? 2 : 1;
      const totalMeleeCritDmg =
        shardAgg.meleeCritDamageBonus + shardAgg.violetMeleeCritDamageBase * violetMult;
      if (totalMeleeCritDmg > 0) {
        meleeShardBuffs = {
          critDamageAdditive: totalMeleeCritDmg,
        };
      }
    }
  }

  const resolveScopedBuffsForCategory = (category: ItemCategory): ExternalBuffs => {
    const out: ExternalBuffs = {};
    const seen = new Set<string>();
    for (const rawId of activeWarframeBuffIds) {
      const def = getBuffDef(rawId);
      if (!def || !isCategoryScopedBuff(def)) {
        continue;
      }
      if (seen.has(def.id) || disabledWarframeBuffIds.has(def.id)) {
        continue;
      }
      seen.add(def.id);
      applySharedBuffToExternalBuffs(out, rawId, {
        abilityStrength,
        isHelminth: rawId.toLowerCase().includes('helminth'),
        weaponCategory: category,
        params: buffParams,
      });
    }
    return out;
  };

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
    slotCategory: ItemCategory,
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
    const scopedBuffs = resolveScopedBuffsForCategory(slotCategory);
    return evaluateBuild({
      item: wItem,
      build: wBuild,
      modsById,
      arcanesById,
      rivensById,
      enemy: adjustedEnemy,
      damage30,
      extraExternalBuffs: mergeBuffs(
        mergeBuffs(derivedWeaponBuffs, scopedBuffs),
        extraBuffs,
      ),
    });
  };

  const getShardBuffsForCategory = (category: ItemCategory): ExternalBuffs => {
    const slotBuff =
      category === 'primary'
        ? primaryShardBuffs
        : category === 'secondary'
          ? secondaryShardBuffs
          : category === 'melee'
            ? meleeShardBuffs
            : undefined;
    return mergeBuffs(allWeaponShardBuffs, slotBuff);
  };

  const primary = evalWeaponSlot(
    loadout.primaryBuildId,
    'primary',
    getShardBuffsForCategory('primary'),
  );
  const secondary = evalWeaponSlot(
    loadout.secondaryBuildId,
    'secondary',
    getShardBuffsForCategory('secondary'),
  );
  const melee = evalWeaponSlot(
    loadout.meleeBuildId,
    'melee',
    getShardBuffsForCategory('melee'),
  );

  const exalted: Record<string, CalculationResult> = {};
  if (loadout.exaltedBuildIds) {
    for (const [exaltedId, buildId] of Object.entries(loadout.exaltedBuildIds)) {
      const exBuild = buildsById[buildId];
      const exItem = exBuild ? itemsById[exBuild.itemId] : undefined;
      if (!exBuild || !exItem || exItem.category === 'warframe') {
        continue;
      }

      const inferredCategory = inferExaltedWeaponCategory(exItem);
      const scopedBuffs = resolveScopedBuffsForCategory(inferredCategory);
      const exaltedShardBuffs = getShardBuffsForCategory(inferredCategory);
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
          extraExternalBuffs: mergeBuffs(
            mergeBuffs(derivedWeaponBuffs, scopedBuffs),
            mergeBuffs(exaltedShardBuffs, regulatorsBuff),
          ),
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
          extraExternalBuffs: mergeBuffs(
            mergeBuffs(derivedWeaponBuffs, scopedBuffs),
            exaltedShardBuffs,
          ),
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
