import type {
  Arcane,
  Build,
  ExternalBuffs,
  Mod,
  StatModifier,
  WarframeCalculationResult,
  WarframeItem,
} from '@wf-builder/data';
import { getEffectiveModRank } from '../modding/capacity.js';
import {
  resolveConditionMultiplier,
  resolveModifierValue,
} from '../modding/modifiers.js';
import { computeSetBonuses } from '../modding/rules.js';
import {
  aggregateArchonShards,
  applyBuffType,
  resolveHelminthAbilities,
  type WarframePhase2Options,
} from '../warframe/loadout.js';
import {
  evaluateEnergyEconomy,
  evaluateSurvivability,
  hasShieldReductionEffect,
  isCatalyzingShieldsMod,
} from '../warframe/survivability.js';

function interpolateStat(base: number, rank30: number, rank: number): number {
  const t = Math.max(0, Math.min(1, rank / 30));
  return base + (rank30 - base) * t;
}

/**
 * Evaluates Phase 1 standalone Warframe stats:
 * - Health, Shield, Armor, Energy, Sprint Speed
 * - Ability Strength, Duration, Efficiency (capped at 1.75), Range
 * - Scaled ability values & energy costs / drains
 * - Survivability / EHP using Tenno armor DR: armor / (armor + 300)
 */
export function evaluateWarframe(
  warframe: WarframeItem,
  build: Build,
  modsById: Record<string, Mod>,
  arcanesById: Record<string, Arcane> = {},
  extraExternalBuffs: ExternalBuffs | undefined = undefined,
  phase2Options: WarframePhase2Options | undefined = undefined,
): WarframeCalculationResult {
  const rank = Math.max(0, Math.min(30, build.itemRank));
  const conditional = build.conditionalSettings;

  const baseHealth = interpolateStat(
    warframe.baseStats.health,
    warframe.rank30Stats.health,
    rank,
  );
  const baseShield = interpolateStat(
    warframe.baseStats.shield,
    warframe.rank30Stats.shield,
    rank,
  );
  const baseArmor = interpolateStat(
    warframe.baseStats.armor,
    warframe.rank30Stats.armor,
    rank,
  );
  const baseEnergy = interpolateStat(
    warframe.baseStats.energy,
    warframe.rank30Stats.energy,
    rank,
  );
  const baseSprint = warframe.rank30Stats.sprintSpeed;

  let addHealth = 0;
  let flatHealth = 0;
  let addShield = 0;
  let flatShield = 0;
  let addArmor = 0;
  let flatArmor = 0;
  let addEnergy = 0;
  let flatEnergy = 0;
  let addSprint = 0;
  let addStrength = 0;
  let addDuration = 0;
  let addEfficiency = 0;
  let addRange = 0;
  let extraDr = 0;

  const applyMod = (modifier: StatModifier, value: number): void => {
    if (value === 0) {
      return;
    }
    switch (modifier.stat) {
      case 'health':
        if (modifier.operation === 'flat') {
          flatHealth += value;
        } else {
          addHealth += value;
        }
        break;
      case 'shield':
        if (modifier.operation === 'flat') {
          flatShield += value;
        } else {
          addShield += value;
        }
        break;
      case 'armor':
        if (modifier.operation === 'flat') {
          flatArmor += value;
        } else {
          addArmor += value;
        }
        break;
      case 'energy':
        if (modifier.operation === 'flat') {
          flatEnergy += value;
        } else {
          addEnergy += value;
        }
        break;
      case 'sprintSpeed':
        addSprint += value;
        break;
      case 'abilityStrength':
        addStrength += value;
        break;
      case 'abilityDuration':
        addDuration += value;
        break;
      case 'abilityEfficiency':
        addEfficiency += value;
        break;
      case 'abilityRange':
        addRange += value;
        break;
      case 'damageReduction':
        extraDr = 1 - (1 - extraDr) * (1 - Math.max(0, Math.min(0.95, value)));
        break;
      default:
        break;
    }
  };

  // Equipped mods
  const equippedMods: Mod[] = [];
  let catalyzingEffectAlreadyApplied = false;
  for (const slot of build.slots) {
    if (!slot.modId) {
      continue;
    }
    const mod = modsById[slot.modId];
    if (!mod) {
      continue;
    }
    equippedMods.push(mod);
    const isAdaptation =
      mod.id.toLowerCase().includes('adaptation') ||
      mod.name.toLowerCase().includes('adaptation');
    if (isCatalyzingShieldsMod(mod) && hasShieldReductionEffect(mod)) {
      catalyzingEffectAlreadyApplied = true;
    }
    const modRank = getEffectiveModRank(mod, slot.modRank);
    for (const effect of mod.effects) {
      if (isAdaptation && effect.stat === 'damageReduction') {
        continue;
      }
      const stackMult = resolveConditionMultiplier(effect, conditional);
      if (stackMult === 0) {
        continue;
      }
      applyMod(effect, resolveModifierValue(effect, modRank) * stackMult);
    }
  }

  // Set bonuses
  const { activeSetBonusModifiers } = computeSetBonuses(equippedMods);
  for (const bonus of activeSetBonusModifiers) {
    const stackMult = resolveConditionMultiplier(bonus, conditional);
    if (stackMult === 0) {
      continue;
    }
    applyMod(bonus, resolveModifierValue(bonus, 0) * stackMult);
  }

  // Arcanes
  const equippedArcanes: Array<{
    arcane: Arcane;
    rank: number;
    activeStacks?: number;
  }> = [];
  for (const aSlot of build.arcanes) {
    if (!aSlot.arcaneId) {
      continue;
    }
    const arcane = arcanesById[aSlot.arcaneId];
    if (!arcane) {
      continue;
    }
    const aRank = Math.max(0, Math.min(arcane.maxRank, aSlot.rank));
    equippedArcanes.push({
      arcane,
      rank: aRank,
      activeStacks: aSlot.activeStacks,
    });
    for (const effect of arcane.effects) {
      const stackMult = resolveConditionMultiplier(
        effect,
        conditional,
        aSlot.activeStacks,
      );
      if (stackMult === 0) {
        continue;
      }
      applyMod(effect, resolveModifierValue(effect, aRank) * stackMult);
    }
  }

  // Archon Shards (all 6 colors, normal & Tauforged)
  const shardAgg = aggregateArchonShards(build, phase2Options?.archonShardBonusesById);
  flatHealth += shardAgg.warframeFlat.health ?? 0;
  flatShield += shardAgg.warframeFlat.shield ?? 0;
  flatArmor += shardAgg.warframeFlat.armor ?? 0;
  flatEnergy += shardAgg.warframeFlat.energy ?? 0;
  addSprint += shardAgg.warframeFlat.sprintSpeed ?? 0;
  addStrength += shardAgg.warframeFlat.abilityStrength ?? 0;
  addDuration += shardAgg.warframeFlat.abilityDuration ?? 0;
  addEfficiency += shardAgg.warframeFlat.abilityEfficiency ?? 0;
  addRange += shardAgg.warframeFlat.abilityRange ?? 0;

  // External DR / Strength buffs
  const extBuffs = extraExternalBuffs ?? build.standaloneBuffs;
  const flatStrengthBuff = extBuffs?.abilityStrengthFlat ?? 0;

  const health = Math.max(1, Math.round(baseHealth * (1 + addHealth) + flatHealth));
  const rawShield = catalyzingEffectAlreadyApplied
    ? Math.max(0, Math.round(baseShield * (1 + (addShield + 0.8)) + flatShield))
    : Math.max(0, Math.round(baseShield * (1 + addShield) + flatShield));
  const armor = Math.max(0, Math.round(baseArmor * (1 + addArmor) + flatArmor));
  const energy = Math.max(0, Math.round(baseEnergy * (1 + addEnergy) + flatEnergy));
  const sprintSpeed = Number((baseSprint * (1 + addSprint)).toFixed(4));

  const abilityStats = {
    strength: Math.max(0.1, 1 + addStrength + flatStrengthBuff),
    duration: Math.max(0.1, 1 + addDuration),
    efficiency: Math.min(1.75, Math.max(0.1, 1 + addEfficiency)),
    range: Math.max(0.1, 1 + addRange),
  };

  // Helminth subsume replacement
  const { abilities: effectiveAbilities, subsumedHelminth } = resolveHelminthAbilities(
    warframe.abilities,
    build,
    phase2Options?.helminthAbilitiesById,
  );

  const abilities = effectiveAbilities.map((ability) => {
    const costMult = Math.max(0.25, 2 - abilityStats.efficiency);
    const energyCost = Number((ability.energyCost * costMult).toFixed(2));
    const drainPerSecond =
      ability.drainPerSecond !== undefined
        ? Number(
            (
              ability.drainPerSecond *
              Math.max(0.25, (2 - abilityStats.efficiency) / abilityStats.duration)
            ).toFixed(2),
          )
        : undefined;

    const scaledValues: Record<string, number> = {};
    for (const [statKey, baseVal] of Object.entries(ability.baseStats)) {
      const scaleAxis = ability.scaling[statKey] ?? 'none';
      const mult =
        scaleAxis === 'strength'
          ? abilityStats.strength
          : scaleAxis === 'duration'
            ? abilityStats.duration
            : scaleAxis === 'efficiency'
              ? abilityStats.efficiency
              : scaleAxis === 'range'
                ? abilityStats.range
                : 1;
      scaledValues[statKey] = Number((baseVal * mult).toFixed(4));
    }

    return {
      id: ability.id,
      name: ability.name,
      energyCost,
      drainPerSecond,
      scaledValues,
    };
  });

  // Phase 3 Survivability & Energy Economy
  const { effectiveShield: shield, ...survivability } = evaluateSurvivability({
    health,
    shield: rawShield,
    armor,
    equippedMods,
    build,
    extraExternalBuffs: extBuffs,
    warframeName: warframe.name,
    extraModDr: extraDr,
  });

  const energyEconomy = evaluateEnergyEconomy({
    maxEnergy: energy,
    abilityStats,
    abilities,
    equippedMods,
    equippedArcanes,
    archonShards: build.archonShards,
    build,
    isAlreadyScaled: true,
  });

  // Derive weapon buffs from Helminth ability, active ability buffs, and shards
  const derivedWeaponBuffs: ExternalBuffs = { ...shardAgg.weaponBuffs };
  const activeBuffIds = phase2Options?.activeAbilityBuffs ?? [];
  const buffDefs = phase2Options?.warframeBuffsById;

  const DEFAULT_ABILITY_BUFFS: Record<
    string,
    { buffType: 'roar' | 'nourish' | 'eclipse' | 'vex_armor' | 'xata'; baseValue: number; scalesWithStrength: boolean }
  > = {
    roar: { buffType: 'roar', baseValue: 0.5, scalesWithStrength: true },
    roar_helminth: { buffType: 'roar', baseValue: 0.3, scalesWithStrength: true },
    nourish: { buffType: 'nourish', baseValue: 0.75, scalesWithStrength: true },
    nourish_helminth: { buffType: 'nourish', baseValue: 0.45, scalesWithStrength: true },
    eclipse: { buffType: 'eclipse', baseValue: 2.0, scalesWithStrength: true },
    eclipse_helminth: { buffType: 'eclipse', baseValue: 0.3, scalesWithStrength: true },
    vex_armor: { buffType: 'vex_armor', baseValue: 2.75, scalesWithStrength: true },
    xata: { buffType: 'xata', baseValue: 0.26, scalesWithStrength: true },
    xatas_whisper: { buffType: 'xata', baseValue: 0.26, scalesWithStrength: true },
  };

  // Auto-apply subsumed Helminth buff if it provides a weapon buff
  if (subsumedHelminth?.buffType && subsumedHelminth.baseBuffValue !== undefined) {
    const val = subsumedHelminth.scalesWithStrength
      ? subsumedHelminth.baseBuffValue * abilityStats.strength
      : subsumedHelminth.baseBuffValue;
    applyBuffType(derivedWeaponBuffs, subsumedHelminth.buffType, val);
  } else if (build.helminth) {
    const hid = build.helminth.abilityId.toLowerCase();
    const helminthFallback =
      hid.includes('roar')
        ? DEFAULT_ABILITY_BUFFS.roar_helminth
        : hid.includes('nourish')
          ? DEFAULT_ABILITY_BUFFS.nourish_helminth
          : hid.includes('eclipse')
            ? DEFAULT_ABILITY_BUFFS.eclipse_helminth
            : hid.includes('xata')
              ? DEFAULT_ABILITY_BUFFS.xata
              : undefined;
    if (helminthFallback) {
      const val = helminthFallback.scalesWithStrength
        ? helminthFallback.baseValue * abilityStats.strength
        : helminthFallback.baseValue;
      applyBuffType(derivedWeaponBuffs, helminthFallback.buffType, val);
    }
  }

  // Apply explicitly enabled active ability buffs
  for (const buffId of activeBuffIds) {
    const def = buffDefs?.[buffId];
    if (def) {
      const val = def.scalesWithStrength
        ? def.baseValue * abilityStats.strength
        : def.baseValue;
      applyBuffType(derivedWeaponBuffs, def.buffType, val);
      continue;
    }
    const fallback = DEFAULT_ABILITY_BUFFS[buffId.toLowerCase()];
    if (fallback) {
      const val = fallback.scalesWithStrength
        ? fallback.baseValue * abilityStats.strength
        : fallback.baseValue;
      applyBuffType(derivedWeaponBuffs, fallback.buffType, val);
    }
  }

  // Include Warframe arcane weapon buffs (e.g. Arcane Fury / Rage / Velocity / Avenger)
  for (const aSlot of build.arcanes) {
    if (!aSlot.arcaneId) {
      continue;
    }
    const arcane = arcanesById[aSlot.arcaneId];
    if (!arcane) {
      continue;
    }
    const aRank = Math.max(0, Math.min(arcane.maxRank, aSlot.rank));
    for (const effect of arcane.effects) {
      const stackMult = resolveConditionMultiplier(
        effect,
        conditional,
        aSlot.activeStacks,
      );
      if (stackMult === 0) {
        continue;
      }
      const val = resolveModifierValue(effect, aRank) * stackMult;
      if (effect.stat === 'damage') {
        derivedWeaponBuffs.baseDamagePercent =
          (derivedWeaponBuffs.baseDamagePercent ?? 0) + val;
      } else if (effect.stat === 'fireRate' || effect.stat === 'attackSpeed') {
        derivedWeaponBuffs.fireRatePercent =
          (derivedWeaponBuffs.fireRatePercent ?? 0) + val;
      } else if (effect.stat === 'critChance' && effect.operation === 'flat') {
        derivedWeaponBuffs.flatCritChance =
          (derivedWeaponBuffs.flatCritChance ?? 0) + val;
      } else if (effect.stat === 'critChance') {
        derivedWeaponBuffs.additiveCritChance =
          (derivedWeaponBuffs.additiveCritChance ?? 0) + val;
      } else if (effect.stat === 'critMultiplier') {
        derivedWeaponBuffs.critDamageAdditive =
          (derivedWeaponBuffs.critDamageAdditive ?? 0) + val;
      }
    }
  }

  return {
    health,
    shield,
    armor,
    energy,
    sprintSpeed,
    abilityStats,
    abilities,
    survivability,
    energyEconomy,
    derivedWeaponBuffs,
  };
}
