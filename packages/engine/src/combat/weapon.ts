import { mergeExternalBuffs } from '@wf-builder/data';
import type {
  Build,
  BuildWarning,
  Damage30Config,
  DamageMap,
  DamageType,
  EnemyTarget,
  ExternalBuffs,
  Mod,
  Riven,
  StatKey,
  StatModifier,
  WeaponAttack,
  WeaponCalculationResult,
  WeaponItem,
} from '@wf-builder/data';
import { DEFAULT_DAMAGE30_CONFIG } from '../defaults.js';
import {
  applyEnemyDefensesToDamage,
  computeWeightedFactionMultiplier,
  evaluateEnemyDefenses,
} from '../damage30/enemy.js';
import {
  combineElements,
  combineTauWithPhysical,
  isBaseElement,
  isCombinedElement,
  isTauCombinedElement,
  type ElementalContribution,
} from '../modding/elements.js';
import { getEffectiveModRank } from '../modding/capacity.js';
import {
  resolveConditionMultiplier,
  resolveModifierValue,
} from '../modding/modifiers.js';
import { computeSetBonuses } from '../modding/rules.js';
import { evaluateMeleeState } from '../melee/melee.js';
import { computeDotSummary } from '../status/dots.js';
import type { Arcane } from '@wf-builder/data';

const PHYSICAL_TYPES = new Set<DamageType>(['impact', 'puncture', 'slash']);

const ELEMENTAL_STAT_KEYS = new Set<StatKey>([
  'heat',
  'cold',
  'electricity',
  'toxin',
  'blast',
  'corrosive',
  'gas',
  'magnetic',
  'radiation',
  'viral',
  'void',
  'tau',
  'bind',
  'marrow',
  'rend',
]);

function sumDamageMap(map: DamageMap | undefined): number {
  if (!map) {
    return 0;
  }
  let total = 0;
  for (const val of Object.values(map)) {
    if (val !== undefined && val > 0) {
      total += val;
    }
  }
  return total;
}

export function selectActiveAttack(weapon: WeaponItem, build: Build): WeaponAttack {
  if (build.selectedAttackId) {
    const found = weapon.attacks.find((a) => a.id === build.selectedAttackId);
    if (found) {
      return found;
    }
  }

  if (weapon.incarnon && build.incarnonChoices?.activeForm === 'incarnon') {
    for (const id of weapon.incarnon.incarnonFormAttackIds) {
      const found = weapon.attacks.find((a) => a.id === id);
      if (found) {
        return found;
      }
    }
    const incarnonMode = weapon.attacks.find((a) => a.modeGroup === 'incarnon');
    if (incarnonMode) {
      return incarnonMode;
    }
  }

  const normal = weapon.attacks.find((a) => a.modeGroup === 'normal');
  return normal ?? weapon.attacks[0]!;
}

export function collectIncarnonPerkModifiers(
  weapon: WeaponItem,
  build: Build,
): StatModifier[] {
  if (!weapon.incarnon || !build.incarnonChoices) {
    return [];
  }
  const choices = build.incarnonChoices;
  const tierChoices: Record<number, number | undefined> = {
    1: choices.tier1,
    2: choices.tier2,
    3: choices.tier3,
    4: choices.tier4,
  };

  const modifiers: StatModifier[] = [];
  for (const tierDef of weapon.incarnon.evolutions) {
    const selectedIdx = tierChoices[tierDef.tier];
    if (selectedIdx === undefined) {
      continue;
    }
    const perk = tierDef.perks[selectedIdx];
    if (perk) {
      modifiers.push(...perk.modifiers);
    }
  }
  return modifiers;
}

function getFactionStatKeyForTarget(faction: EnemyTarget['faction']): StatKey | undefined {
  switch (faction) {
    case 'grineer':
    case 'kuva_grineer':
      return 'factionGrineer';
    case 'corpus':
    case 'corpus_amalgam':
      return 'factionCorpus';
    case 'infested':
    case 'infested_deimos':
      return 'factionInfested';
    case 'corrupted':
      return 'factionCorrupted';
    case 'murmur':
      return 'factionMurmur';
    case 'scaldra':
      return 'factionScaldra';
    case 'techrot':
      return 'factionTechrot';
    case 'sentient':
      return 'factionSentient';
    default:
      return undefined;
  }
}

export interface WeaponEvalResult {
  stats: WeaponCalculationResult;
  warnings: BuildWarning[];
}

interface OrderedElementMod {
  source: string;
  damageType: DamageType;
  percent: number;
  standalone?: boolean;
}

/**
 * Splits a base damage map into physical/other, innate single base elements,
 * and innate combined elements. Also adds Kuva/Tenet/Coda Valence bonus.
 */
function splitBaseDamageWithValence(
  baseMap: DamageMap,
  valence: Build['valence'] | undefined,
): {
  baseTotal: number;
  physicalAndOther: DamageMap;
  innateBase: Array<{ source: string; damageType: DamageType; value: number }>;
  innateCombined: Array<{ source: string; damageType: DamageType; value: number }>;
  valenceBase: { source: string; damageType: DamageType; value: number } | undefined;
} {
  const originalSum = sumDamageMap(baseMap);
  const physicalAndOther: DamageMap = {};
  const innateBase: Array<{ source: string; damageType: DamageType; value: number }> = [];
  const innateCombined: Array<{ source: string; damageType: DamageType; value: number }> = [];
  let valenceBase: { source: string; damageType: DamageType; value: number } | undefined;

  for (const [key, val] of Object.entries(baseMap)) {
    if (val === undefined || val <= 0) {
      continue;
    }
    const dtype = key as DamageType;
    if (isBaseElement(dtype)) {
      innateBase.push({ source: `innate:${dtype}`, damageType: dtype, value: val });
    } else if (isCombinedElement(dtype) || isTauCombinedElement(dtype)) {
      innateCombined.push({ source: `innate:${dtype}`, damageType: dtype, value: val });
    } else {
      physicalAndOther[dtype] = (physicalAndOther[dtype] ?? 0) + val;
    }
  }

  let valenceBonusAmount = 0;
  if (valence && originalSum > 0) {
    valenceBonusAmount = originalSum * (valence.bonusPercent / 100);
    const vEl = valence.element as DamageType;
    if (isBaseElement(vEl)) {
      valenceBase = {
        source: `valence:${vEl}`,
        damageType: vEl,
        value: valenceBonusAmount,
      };
    } else if (isCombinedElement(vEl)) {
      innateCombined.push({
        source: `valence:${vEl}`,
        damageType: vEl,
        value: valenceBonusAmount,
      });
    } else {
      physicalAndOther[vEl] = (physicalAndOther[vEl] ?? 0) + valenceBonusAmount;
    }
  }

  return {
    baseTotal: originalSum + valenceBonusAmount,
    physicalAndOther,
    innateBase,
    innateCombined,
    valenceBase,
  };
}

export const MAX_AMMO_EFFICIENCY = 0.75;

function buildScaledDamageMap(
  baseMap: DamageMap,
  valence: Build['valence'] | undefined,
  damageMultiplier: number,
  physicalBonuses: Partial<Record<'impact' | 'puncture' | 'slash', number>>,
  elementalModEntries: OrderedElementMod[],
  standaloneExtraEntries: ElementalContribution[],
  combiningBuffEntries: ElementalContribution[] = [],
  physicalModOrder: Array<'impact' | 'puncture' | 'slash'> = [],
): {
  damageMap: DamageMap;
  elementalOrder: WeaponCalculationResult['elementalOrder'];
} {
  const split = splitBaseDamageWithValence(baseMap, valence);
  const scaledBaseTotal = split.baseTotal * damageMultiplier;

  const scaledPhysicalAndOther: DamageMap = {};
  for (const [key, val] of Object.entries(split.physicalAndOther)) {
    if (val === undefined || val <= 0) {
      continue;
    }
    const dtype = key as DamageType;
    const ipsBonus = PHYSICAL_TYPES.has(dtype)
      ? (physicalBonuses[dtype as 'impact' | 'puncture' | 'slash'] ?? 0)
      : 0;
    scaledPhysicalAndOther[dtype] = val * damageMultiplier * (1 + ipsBonus);
  }

  // Update 45 Tau + IPS combining:
  // Requires both a positive Tau mod and a positive IPS mod (slot 1->8 order).
  // First IPS type whose weapon base > 0 combines with all Tau% and removes
  // that entire base+modded IPS type from standalone damage.
  let matchedTauIps: 'impact' | 'puncture' | 'slash' | undefined;
  const tauEntries = elementalModEntries.filter(
    (entry) => entry.damageType === 'tau' && entry.percent > 0,
  );
  if (tauEntries.length > 0 && physicalModOrder.length > 0) {
    for (const ipsType of physicalModOrder) {
      if ((split.physicalAndOther[ipsType] ?? 0) > 0) {
        matchedTauIps = ipsType;
        break;
      }
    }
  }

  const modContributions: ElementalContribution[] = [];
  const tauCombinedExtras: ElementalContribution[] = [];

  if (matchedTauIps) {
    let absorbedTauValue = 0;
    for (const entry of elementalModEntries) {
      if (entry.damageType === 'tau' && entry.percent > 0) {
        absorbedTauValue += scaledBaseTotal * entry.percent;
      } else {
        modContributions.push({
          source: entry.source,
          damageType: entry.damageType,
          value: scaledBaseTotal * entry.percent,
          standalone: entry.standalone,
        });
      }
    }
    const absorbedIpsValue = scaledPhysicalAndOther[matchedTauIps] ?? 0;
    delete scaledPhysicalAndOther[matchedTauIps];

    const combinedType = combineTauWithPhysical(matchedTauIps);
    const totalCombined = absorbedTauValue + absorbedIpsValue;
    if (totalCombined > 0) {
      tauCombinedExtras.push({
        source: `tau_combine:${matchedTauIps}+tau->${combinedType}`,
        damageType: combinedType,
        value: totalCombined,
        standalone: true,
      });
    }
  } else {
    for (const entry of elementalModEntries) {
      modContributions.push({
        source: entry.source,
        damageType: entry.damageType,
        value: scaledBaseTotal * entry.percent,
        standalone: entry.standalone,
      });
    }
  }

  const innateBaseContributions: ElementalContribution[] = split.innateBase.map((entry) => ({
    source: entry.source,
    damageType: entry.damageType,
    value: entry.value * damageMultiplier,
  }));

  const valenceBaseContribution: ElementalContribution | undefined = split.valenceBase
    ? {
        source: split.valenceBase.source,
        damageType: split.valenceBase.damageType,
        value: split.valenceBase.value * damageMultiplier,
      }
    : undefined;

  const combiningBuffContributions: ElementalContribution[] = combiningBuffEntries.map(
    (entry) => ({
      ...entry,
      value: scaledBaseTotal * entry.value,
      standalone: false,
    }),
  );

  const standaloneCombinedContributions: ElementalContribution[] = [
    ...split.innateCombined.map((entry) => ({
      source: entry.source,
      damageType: entry.damageType,
      value: entry.value * damageMultiplier,
      standalone: true,
    })),
    ...tauCombinedExtras,
    ...standaloneExtraEntries.map((entry) => ({
      ...entry,
      value: scaledBaseTotal * entry.value,
      standalone: true,
    })),
  ];

  return combineElements(
    scaledPhysicalAndOther,
    modContributions,
    innateBaseContributions,
    valenceBaseContribution,
    standaloneCombinedContributions,
    combiningBuffContributions,
  );
}

export function evaluateWeapon(
  weapon: WeaponItem,
  build: Build,
  modsById: Record<string, Mod>,
  arcanesById: Record<string, Arcane> = {},
  rivensById: Record<string, Riven> = {},
  enemy: EnemyTarget | undefined = undefined,
  damage30: Damage30Config = DEFAULT_DAMAGE30_CONFIG,
  extraExternalBuffs: ExternalBuffs | undefined = undefined,
): WeaponEvalResult {
  const warnings: BuildWarning[] = [];
  const attack = selectActiveAttack(weapon, build);
  const conditional = build.conditionalSettings;
  const externalBuffs = mergeExternalBuffs(build.standaloneBuffs, extraExternalBuffs);

  // Additive/flat accumulator pools
  let additiveDamage = 0;
  let flatBaseDamage = 0;
  let directDamagePerStatus = 0;
  let additiveCritChance = 0;
  let flatCritChance = 0;
  let additiveCritMultiplier = 0;
  let flatCritMultiplier = 0;
  let additiveStatusChance = 0;
  let flatStatusChance = 0;
  let additiveStatusDuration = 0;
  let additiveStatusDamage = 0;
  let additiveWeakpointDamage = 0;
  let additiveWeakpointCritChance = 0;
  let additiveHeavyAttackDamage = 0;
  let additiveSlamDamage = 0;
  let additiveAmmoEfficiency = 0;
  let additiveMultishot = 0;
  let flatMultishot = 0;
  let additiveFireRate = 0;
  let additiveHeavyWindUp = 0;
  let additiveMagazine = 0;
  let additiveReloadSpeed = 0;
  let additiveFactionDamage = 0;
  const specificFactionDamage: Partial<Record<StatKey, number>> = {};
  const physicalBonuses: Record<'impact' | 'puncture' | 'slash', number> = {
    impact: 0,
    puncture: 0,
    slash: 0,
  };
  const physicalModOrder: Array<'impact' | 'puncture' | 'slash'> = [];
  const elementalModBonuses: Partial<Record<'heat' | 'toxin' | 'electricity', number>> = {};
  const elementalModEntries: OrderedElementMod[] = [];

  // Track mod-level non-combo, non-flat critChance bonuses (for Heavy Attack x2 doubling)
  let heavyDoublingCritChance = 0;

  const applyModifier = (
    modifier: StatModifier,
    value: number,
    sourceLabel: string,
  ): void => {
    if (value === 0) {
      return;
    }

    if (ELEMENTAL_STAT_KEYS.has(modifier.stat)) {
      const dtype = modifier.stat as DamageType;
      if (dtype === 'heat' || dtype === 'toxin' || dtype === 'electricity') {
        elementalModBonuses[dtype] = (elementalModBonuses[dtype] ?? 0) + value;
      }
      elementalModEntries.push({
        source: sourceLabel,
        damageType: dtype,
        percent: value,
        standalone:
          isCombinedElement(dtype) ||
          isTauCombinedElement(dtype) ||
          dtype === 'tau' ||
          dtype === 'void',
      });
      return;
    }

    switch (modifier.stat) {
      case 'damage':
        if (modifier.operation === 'flat') {
          flatBaseDamage += value;
        } else {
          additiveDamage += value;
        }
        break;
      case 'directDamagePerStatus':
        directDamagePerStatus += value;
        break;
      case 'impact':
      case 'puncture':
      case 'slash':
        physicalBonuses[modifier.stat] += value;
        if (value > 0 && !physicalModOrder.includes(modifier.stat)) {
          physicalModOrder.push(modifier.stat);
        }
        break;
      case 'critChance':
        if (modifier.operation === 'flat') {
          flatCritChance += value;
        } else {
          additiveCritChance += value;
          if (modifier.condition !== 'combo_multiplier') {
            heavyDoublingCritChance += value;
          }
        }
        break;
      case 'critMultiplier':
        if (modifier.operation === 'flat') {
          flatCritMultiplier += value;
        } else {
          additiveCritMultiplier += value;
        }
        break;
      case 'statusChance':
        if (modifier.operation === 'flat') {
          flatStatusChance += value;
        } else {
          additiveStatusChance += value;
        }
        break;
      case 'statusDuration':
        additiveStatusDuration += value;
        break;
      case 'statusDamage':
        additiveStatusDamage += value;
        break;
      case 'weakpointDamage':
        additiveWeakpointDamage += value;
        break;
      case 'weakpointCritChance':
        additiveWeakpointCritChance += value;
        break;
      case 'heavyAttackDamage':
        additiveHeavyAttackDamage += value;
        break;
      case 'slamDamage':
        additiveSlamDamage += value;
        break;
      case 'ammoEfficiency':
        additiveAmmoEfficiency += value;
        break;
      case 'multishot':
        if (modifier.operation === 'flat') {
          flatMultishot += value;
        } else {
          additiveMultishot += value;
        }
        break;
      case 'fireRate':
      case 'attackSpeed':
        additiveFireRate += value;
        break;
      case 'heavyWindUp':
        additiveHeavyWindUp += value;
        break;
      case 'magazineCapacity':
        additiveMagazine += value;
        break;
      case 'reloadSpeed':
        additiveReloadSpeed += value;
        break;
      case 'factionDamage':
        additiveFactionDamage += value;
        break;
      case 'factionGrineer':
      case 'factionCorpus':
      case 'factionInfested':
      case 'factionCorrupted':
      case 'factionMurmur':
      case 'factionScaldra':
      case 'factionTechrot':
      case 'factionSentient':
        specificFactionDamage[modifier.stat] =
          (specificFactionDamage[modifier.stat] ?? 0) + value;
        break;
      default:
        break;
    }
  };

  // Process mods in slot order 1 -> 8 (slotIndex ascending)
  const sortedSlots = [...build.slots].sort((a, b) => a.slotIndex - b.slotIndex);
  const equippedMods: Mod[] = [];

  for (const slot of sortedSlots) {
    if (slot.modId) {
      const mod = modsById[slot.modId];
      if (mod) {
        equippedMods.push(mod);
        const rank = getEffectiveModRank(mod, slot.modRank);
        for (const modEffect of mod.effects) {
          const stackMult = resolveConditionMultiplier(
            modEffect,
            conditional,
            slot.activeStacks,
          );
          if (stackMult === 0) {
            continue;
          }
          const val = resolveModifierValue(modEffect, rank) * stackMult;
          applyModifier(modEffect, val, `slot:${slot.slotIndex + 1}:${mod.name}`);
        }
      }
    }

    if (slot.rivenId) {
      const riven = rivensById[slot.rivenId];
      if (riven) {
        for (const rStat of riven.stats) {
          applyModifier(
            {
              stat: rStat.stat,
              operation: 'additive',
              baseValue: rStat.value,
              condition: 'always',
            },
            rStat.value,
            `slot:${slot.slotIndex + 1}:${riven.name}`,
          );
        }
      }
    }
  }

  // Apply set bonuses
  const { activeSetBonusModifiers } = computeSetBonuses(equippedMods);
  for (const bonusMod of activeSetBonusModifiers) {
    const stackMult = resolveConditionMultiplier(bonusMod, conditional);
    if (stackMult === 0) {
      continue;
    }
    const val = resolveModifierValue(bonusMod, 0) * stackMult;
    applyModifier(bonusMod, val, 'set_bonus');
  }

  // Apply Incarnon Genesis Tier 1-4 evolution perks
  const incarnonMods = collectIncarnonPerkModifiers(weapon, build);
  for (const incMod of incarnonMods) {
    const stackMult = resolveConditionMultiplier(incMod, conditional);
    if (stackMult === 0) {
      continue;
    }
    const val = resolveModifierValue(incMod, 0) * stackMult;
    applyModifier(incMod, val, 'incarnon_evolution');
  }

  // Apply equipped arcanes
  for (const aSlot of build.arcanes) {
    if (!aSlot.arcaneId) {
      continue;
    }
    const arcane = arcanesById[aSlot.arcaneId];
    if (!arcane) {
      continue;
    }
    const rank = Math.max(0, Math.min(arcane.maxRank, aSlot.rank));
    for (const effect of arcane.effects) {
      const stackMult = resolveConditionMultiplier(
        effect,
        conditional,
        aSlot.activeStacks,
      );
      if (stackMult === 0) {
        continue;
      }
      const val = resolveModifierValue(effect, rank) * stackMult;
      applyModifier(effect, val, `arcane:${arcane.name}`);
    }
  }

  // Apply flat base damage (e.g. Incarnon evolution +damage) into attack base damage proportionally
  let adjustedDirectBaseMap: DamageMap = attack.damage;
  if (flatBaseDamage > 0) {
    const currentSum = sumDamageMap(attack.damage);
    if (currentSum > 0) {
      const scaled: DamageMap = {};
      for (const [k, v] of Object.entries(attack.damage)) {
        if (v !== undefined && v > 0) {
          scaled[k as DamageType] = v + flatBaseDamage * (v / currentSum);
        }
      }
      adjustedDirectBaseMap = scaled;
    }
  }

  // Evaluate melee combo, heavy attack, Tennokai, and stance state
  const meleeState = evaluateMeleeState(
    weapon,
    build,
    attack,
    modsById,
    additiveHeavyWindUp,
  );

  // Include Valence bonus for Heat / Toxin / Electricity DoT scaling
  if (build.valence) {
    const ve = build.valence.element;
    if (ve === 'heat' || ve === 'toxin' || ve === 'electricity') {
      elementalModBonuses[ve] =
        (elementalModBonuses[ve] ?? 0) + build.valence.bonusPercent / 100;
    }
  }

  // Include combining elemental buffs (Fireball Frenzy / Shock Trooper) for Heat / Electricity DoT scaling
  if (externalBuffs.combiningElementalBuffs) {
    for (const el of ['heat', 'electricity'] as const) {
      const val = externalBuffs.combiningElementalBuffs[el];
      if (val !== undefined && val > 0) {
        elementalModBonuses[el] = (elementalModBonuses[el] ?? 0) + val;
      }
    }
  }

  // Base damage multiplier + External buffs
  const meleeAttackMultBase = meleeState.isMelee
    ? meleeState.isHeavyAttack
      ? (meleeState.heavyAttackMultiplier ?? 1)
      : meleeState.stanceMultiplier
    : 1;
  const meleeHeavyBonusMult =
    meleeState.isMelee && meleeState.isHeavyAttack
      ? Math.max(0.1, 1 + additiveHeavyAttackDamage)
      : 1;
  const meleeSlamBonusMult =
    meleeState.isMelee && attack.modeGroup === 'slam'
      ? Math.max(0.1, 1 + additiveSlamDamage)
      : 1;
  const meleeAttackMult = meleeAttackMultBase * meleeHeavyBonusMult * meleeSlamBonusMult;
  const baseDamageMult =
    (1 + additiveDamage + (externalBuffs.baseDamagePercent ?? 0)) * meleeAttackMult;

  // GunCO / Condition Overload resolution
  const gunCoRule = weapon.gunCo.perAttackOverrides?.[attack.id] ?? weapon.gunCo;
  const activeStatusCount = conditional.activeStatusCount ?? 0;
  const rawGunCoBonus = directDamagePerStatus * activeStatusCount;

  let directDamageMult = baseDamageMult;
  let radialDamageMult = baseDamageMult;
  let appliedDirectGunCo = 0;
  let appliedRadialGunCo = 0;

  const hasEmbeddedRadialDamage = Boolean(
    attack.radialDamage && sumDamageMap(attack.radialDamage) > 0,
  );
  const isStandaloneRadialAttack =
    !hasEmbeddedRadialDamage &&
    (attack.id === 'radial-attack' || (attack.radialRadius ?? 0) > 0);

  if (rawGunCoBonus > 0 && gunCoRule.directScaling !== 'none') {
    if (isStandaloneRadialAttack) {
      if (gunCoRule.radialAffected) {
        appliedRadialGunCo = rawGunCoBonus;
        if (gunCoRule.directScaling === 'additive') {
          directDamageMult =
            (1 + additiveDamage + (externalBuffs.baseDamagePercent ?? 0) + rawGunCoBonus) *
            meleeAttackMult;
        } else {
          directDamageMult = baseDamageMult * (1 + rawGunCoBonus);
        }
      } else {
        warnings.push({
          code: 'RADIAL_GUNCO_EXCLUDED',
          severity: 'info',
          messageKey: 'warnings.radialGunCoExcluded',
          params: {
            weapon: weapon.name,
            attack: attack.name,
          },
        });
      }
    } else {
      appliedDirectGunCo = rawGunCoBonus;
      if (gunCoRule.directScaling === 'additive') {
        directDamageMult =
          (1 + additiveDamage + (externalBuffs.baseDamagePercent ?? 0) + rawGunCoBonus) *
          meleeAttackMult;
      } else {
        directDamageMult = baseDamageMult * (1 + rawGunCoBonus);
      }

      if (hasEmbeddedRadialDamage) {
        if (gunCoRule.radialAffected) {
          appliedRadialGunCo = rawGunCoBonus;
          if (gunCoRule.directScaling === 'additive') {
            radialDamageMult =
              (1 + additiveDamage + (externalBuffs.baseDamagePercent ?? 0) + rawGunCoBonus) *
              meleeAttackMult;
          } else {
            radialDamageMult = baseDamageMult * (1 + rawGunCoBonus);
          }
        } else {
          warnings.push({
            code: 'RADIAL_GUNCO_EXCLUDED',
            severity: 'info',
            messageKey: 'warnings.radialGunCoExcluded',
            params: {
              weapon: weapon.name,
              attack: attack.name,
            },
          });
        }
      }
    }
  }

  // Combining elemental buffs (Shock Trooper, Freeze Force, Fireball Frenzy)
  const combiningBuffExtras: ElementalContribution[] = [];
  if (externalBuffs.combiningElementalBuffs) {
    for (const el of ['heat', 'cold', 'electricity'] as const) {
      const val = externalBuffs.combiningElementalBuffs[el];
      if (val !== undefined && val > 0) {
        combiningBuffExtras.push({
          source: `buff:combining:${el}`,
          damageType: el,
          value: val,
          standalone: false,
        });
      }
    }
  }

  // Standalone / non-combining elemental buffs (Nourish Viral, Venom Dose, Smite Infusion,
  // Thermal Transfer, Toxic Lash, Xata's Whisper)
  const standaloneExtras: ElementalContribution[] = [];
  if (externalBuffs.nourishViralPercent && externalBuffs.nourishViralPercent > 0) {
    standaloneExtras.push({
      source: 'buff:nourish',
      damageType: 'viral',
      value: externalBuffs.nourishViralPercent,
      standalone: true,
    });
  }
  if (externalBuffs.standaloneElementalBuffs) {
    for (const el of [
      'heat',
      'cold',
      'viral',
      'toxin',
      'void',
      'corrosive',
      'radiation',
      'blast',
    ] as const) {
      const val = externalBuffs.standaloneElementalBuffs[el];
      if (val !== undefined && val > 0) {
        standaloneExtras.push({
          source: `buff:standalone:${el}`,
          damageType: el,
          value: val,
          standalone: true,
        });
      }
    }
  }

  // Build final Direct & Radial damage maps with authentic slot 1->8 + innate + Valence + combining-buff + Tau+IPS ordering
  const directCombined = buildScaledDamageMap(
    adjustedDirectBaseMap,
    build.valence,
    directDamageMult,
    physicalBonuses,
    elementalModEntries,
    standaloneExtras,
    combiningBuffExtras,
    physicalModOrder,
  );

  const radialCombined =
    attack.radialDamage && sumDamageMap(attack.radialDamage) > 0
      ? buildScaledDamageMap(
          attack.radialDamage,
          build.valence,
          radialDamageMult,
          physicalBonuses,
          elementalModEntries,
          standaloneExtras,
          combiningBuffExtras,
          physicalModOrder,
        )
      : undefined;

  const directTotal = sumDamageMap(directCombined.damageMap);
  const radialTotal = radialCombined ? sumDamageMap(radialCombined.damageMap) : 0;
  const totalPerProjectile = directTotal + radialTotal;

  // Crit, Multishot, Status, Fire Rate, Mag, Reload
  const headshotRate = Math.max(0, Math.min(1, conditional.headshotRate ?? 0));
  const weakpointCritBonus = additiveWeakpointCritChance * headshotRate;
  const weakpointDamageMult = Math.max(0.1, 1 + additiveWeakpointDamage * headshotRate);

  // For Heavy Attacks, non-combo, non-flat critChance mods (True Steel / Sacrificial Steel) are doubled (x2).
  const effectiveAdditiveCritChance =
    (meleeState.isHeavyAttack
      ? additiveCritChance + heavyDoublingCritChance
      : additiveCritChance) + weakpointCritBonus;

  const critChance = Math.max(
    0,
    (attack.critChance + flatCritChance) *
      (1 + effectiveAdditiveCritChance + (externalBuffs.additiveCritChance ?? 0)) +
      (externalBuffs.flatCritChance ?? 0),
  );
  const critMultiplier = Math.max(
    1,
    (attack.critMultiplier + flatCritMultiplier) * (1 + additiveCritMultiplier) +
      (externalBuffs.critDamageAdditive ?? 0),
  );
  const critTierAverage = critChance;
  const effectiveCritMultiplier = 1 + critChance * (critMultiplier - 1);

  const multishot = Math.max(
    0.01,
    (attack.multishot + flatMultishot) *
      (1 + additiveMultishot + (externalBuffs.multishotPercent ?? 0)),
  );
  const fireRate =
    meleeState.isHeavyAttack && meleeState.effectiveHeavyWindUpSeconds !== undefined
      ? Math.max(0.01, 1 / meleeState.effectiveHeavyWindUpSeconds)
      : Math.max(
          0.01,
          attack.fireRate * (1 + additiveFireRate + (externalBuffs.fireRatePercent ?? 0)),
        );
  const magazineSize =
    attack.magazineSize !== undefined
      ? Math.max(1, Math.round(attack.magazineSize * (1 + additiveMagazine)))
      : undefined;
  const reloadTime =
    attack.reloadTime !== undefined
      ? Math.max(
          0.01,
          attack.reloadTime /
            Math.max(0.01, 1 + additiveReloadSpeed + (externalBuffs.reloadSpeedPercent ?? 0)),
        )
      : undefined;

  const statusChancePerProjectile = Math.max(
    0,
    (attack.statusChance + flatStatusChance) *
      (1 + additiveStatusChance + (externalBuffs.statusChancePercent ?? 0)),
  );
  const statusPerShot = statusChancePerProjectile * multishot;
  const statusProcsPerSecond = statusPerShot * fireRate;

  // Status weighting across combined direct+radial hit
  const combinedForWeighting: DamageMap = { ...directCombined.damageMap };
  if (radialCombined) {
    for (const [k, v] of Object.entries(radialCombined.damageMap)) {
      if (v !== undefined && v > 0) {
        const dt = k as DamageType;
        combinedForWeighting[dt] = (combinedForWeighting[dt] ?? 0) + v;
      }
    }
  }
  const statusWeighting: DamageMap = {};
  if (totalPerProjectile > 0) {
    for (const [k, v] of Object.entries(combinedForWeighting)) {
      if (v !== undefined && v > 0) {
        statusWeighting[k as DamageType] = v / totalPerProjectile;
      }
    }
  }

  // Faction damage mod + Roar + Eclipse
  const targetFactionKey = enemy ? getFactionStatKeyForTarget(enemy.faction) : undefined;
  const specificFactionBonus = targetFactionKey
    ? (specificFactionDamage[targetFactionKey] ?? 0)
    : 0;
  const factionBonusTotal =
    additiveFactionDamage + specificFactionBonus + (externalBuffs.roarPercent ?? 0);
  const factionModMult = 1 + factionBonusTotal;
  const eclipseMult = 1 + (externalBuffs.eclipsePercent ?? 0);
  const globalShotMult =
    multishot * effectiveCritMultiplier * factionModMult * eclipseMult * weakpointDamageMult;

  const directBurstDps = directTotal * globalShotMult * fireRate;
  const radialBurstDps = radialTotal * globalShotMult * fireRate;
  const rawBurstDps = directBurstDps + radialBurstDps;

  // Update 44.1.3 hard cap: Ammo Efficiency cannot exceed 75%
  const rawAmmoEfficiency = additiveAmmoEfficiency;
  const ammoEfficiencyCapped = rawAmmoEfficiency > MAX_AMMO_EFFICIENCY;
  const effectiveAmmoEfficiency = Math.max(
    0,
    Math.min(MAX_AMMO_EFFICIENCY, rawAmmoEfficiency),
  );
  const effectiveMagazine =
    magazineSize !== undefined
      ? magazineSize / Math.max(0.25, 1 - effectiveAmmoEfficiency)
      : undefined;

  const dutyCycle =
    effectiveMagazine !== undefined && reloadTime !== undefined
      ? effectiveMagazine / fireRate / (effectiveMagazine / fireRate + reloadTime)
      : 1;
  const rawSustainedDps = rawBurstDps * dutyCycle;

  // Enemy-adjusted DPS (Damage 3.0)
  let enemyAdjustedBurstDps = rawBurstDps;
  let enemyAdjustedSustainedDps = rawSustainedDps;
  let enemyArmorDr = 0;
  let enemyViralMult = 1;
  let timeToKillSeconds: number | undefined;
  let enemySummary: WeaponCalculationResult['enemySummary'] = {
    effectiveArmor: 0,
    armorDrPercent: 0,
    factionDamageMultiplier: 1,
    viralMultiplier: 1,
    magneticMultiplier: 1,
  };

  let enemyScaledHealth: number | undefined;
  let enemyScaledShield: number | undefined;
  if (enemy) {
    const defenses = evaluateEnemyDefenses(enemy, damage30);
    enemyScaledHealth = defenses.scaledHealth;
    enemyScaledShield = defenses.scaledShield;
    enemyArmorDr = defenses.armorDr;
    enemyViralMult = defenses.viralMultiplier;
    const adjustedDirect = applyEnemyDefensesToDamage(
      directCombined.damageMap,
      enemy,
      defenses,
      damage30,
    );
    const adjustedRadial = radialCombined
      ? applyEnemyDefensesToDamage(radialCombined.damageMap, enemy, defenses, damage30)
      : 0;
    const adjustedTotal = adjustedDirect + adjustedRadial;

    enemyAdjustedBurstDps = adjustedTotal * globalShotMult * fireRate;
    enemyAdjustedSustainedDps = enemyAdjustedBurstDps * dutyCycle;

    const weightedFactionMult = computeWeightedFactionMultiplier(
      combinedForWeighting,
      enemy,
      damage30,
    );

    enemySummary = {
      effectiveArmor: defenses.effectiveArmor,
      armorDrPercent: defenses.armorDrPercent,
      factionDamageMultiplier: weightedFactionMult,
      viralMultiplier: defenses.viralMultiplier,
      magneticMultiplier: defenses.magneticMultiplier,
    };
  }

  // Steady-state DoT procs & DPS (status weighting + forced stance/heavy procs)
  const effectiveStatusPps = statusProcsPerSecond * dutyCycle;
  const procsPerSecondByType: DamageMap = {};
  for (const [k, weight] of Object.entries(statusWeighting)) {
    if (weight !== undefined && weight > 0) {
      const dt = k as DamageType;
      procsPerSecondByType[dt] = (procsPerSecondByType[dt] ?? 0) + effectiveStatusPps * weight;
    }
  }
  for (const [k, perHit] of Object.entries(meleeState.forcedProcsPerHit)) {
    if (perHit !== undefined && perHit > 0) {
      const dt = k as DamageType;
      procsPerSecondByType[dt] =
        (procsPerSecondByType[dt] ?? 0) + perHit * fireRate * dutyCycle;
    }
  }

  const directBaseSplit = splitBaseDamageWithValence(adjustedDirectBaseMap, build.valence);
  const radialBaseSplit =
    attack.radialDamage && sumDamageMap(attack.radialDamage) > 0
      ? splitBaseDamageWithValence(attack.radialDamage, build.valence)
      : undefined;
  const moddedBaseDamage =
    directBaseSplit.baseTotal * directDamageMult +
    (radialBaseSplit ? radialBaseSplit.baseTotal * radialDamageMult : 0);

  const dotSummary = computeDotSummary({
    moddedBaseDamage,
    factionBonus: factionBonusTotal,
    effectiveCritMult: effectiveCritMultiplier,
    headshotRate: conditional.headshotRate ?? 0,
    viralMult: enemyViralMult,
    armorDr: enemyArmorDr,
    enemy,
    damage30,
    heatModBonus: elementalModBonuses.heat ?? 0,
    toxinModBonus: elementalModBonuses.toxin ?? 0,
    toxinStatusDamageBonus: externalBuffs.toxinStatusDamagePercent ?? 0,
    statusDamageBonus: additiveStatusDamage,
    electricModBonus: elementalModBonuses.electricity ?? 0,
    statusDurationMult: Math.max(0.01, 1 + additiveStatusDuration),
    procsPerSecondByType,
  });

  const totalEffectiveDps = enemyAdjustedSustainedDps + dotSummary.totalDotDps;

  if (enemy && totalEffectiveDps > 0) {
    const targetHealth = enemyScaledHealth ?? enemy.baseHealth;
    const targetShield = enemyScaledShield ?? enemy.baseShield;
    const shieldPlusOverguard = targetShield + (enemy.overguard ?? 0);
    const effectiveTargetPool =
      targetHealth +
      shieldPlusOverguard / Math.max(1, enemySummary.magneticMultiplier);
    timeToKillSeconds = effectiveTargetPool / totalEffectiveDps;
  }

  const meleeSummary: WeaponCalculationResult['meleeSummary'] = meleeState.isMelee
    ? {
        comboMultiplier: meleeState.comboMultiplier,
        bloodRushBonus: meleeState.bloodRushBonus,
        weepingWoundsBonus: meleeState.weepingWoundsBonus,
        heavyAttackMultiplier: meleeState.heavyAttackMultiplier,
        isHeavyAttack: meleeState.isHeavyAttack,
        isTennokai: meleeState.isTennokai,
        stanceMultiplier: meleeState.stanceMultiplier,
        followThrough: meleeState.followThrough,
      }
    : undefined;

  return {
    stats: {
      activeAttackId: attack.id,
      elementalOrder: directCombined.elementalOrder,
      damageBreakdown: {
        direct: directCombined.damageMap,
        radial: radialCombined?.damageMap,
        totalPerProjectile,
        totalPerShot: totalPerProjectile * multishot,
      },
      critChance,
      critTierAverage,
      critMultiplier,
      effectiveCritMultiplier,
      statusChancePerProjectile,
      statusPerShot,
      statusProcsPerSecond,
      statusWeighting,
      multishot,
      fireRate,
      magazineSize,
      reloadTime,
      ...(rawAmmoEfficiency !== 0
        ? {
            ammoEfficiency: effectiveAmmoEfficiency,
            ammoEfficiencyCapped,
          }
        : {}),
      gunCoApplied: {
        mode: gunCoRule.directScaling,
        directBonus: appliedDirectGunCo,
        radialBonus: appliedRadialGunCo,
      },
      dps: {
        rawBurstDps,
        rawSustainedDps,
        directBurstDps,
        radialBurstDps,
        enemyAdjustedBurstDps,
        enemyAdjustedSustainedDps,
        dotDpsBreakdown: dotSummary.byType,
        totalEffectiveDps,
        timeToKillSeconds,
      },
      enemySummary,
      meleeSummary,
      dotSummary,
    },
    warnings,
  };
}
