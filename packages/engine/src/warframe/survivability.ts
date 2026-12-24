import type {
  Arcane,
  ArchonShardBonus,
  Build,
  ExternalBuffs,
  Mod,
  WarframeCalculationResult,
} from '@wf-builder/data';
import { getEffectiveModRank } from '../modding/capacity.js';

export type SurvivabilityResult = NonNullable<
  WarframeCalculationResult['survivability']
> & {
  effectiveShield: number;
};

export type EnergyEconomyResult = NonNullable<
  WarframeCalculationResult['energyEconomy']
>;

export interface ShieldGateOptions {
  catalyzingShields?: boolean;
  isHildryn?: boolean;
}

export interface SurvivabilityInput {
  health: number;
  shield: number;
  armor: number;
  equippedMods: Mod[];
  build: Build;
  extraExternalBuffs?: ExternalBuffs;
  warframeName?: string;
  /** Optional non-Adaptation DR from other mods/arcanes (0..0.99). */
  extraModDr?: number;
}

export interface EnergyEconomyAbilityInput {
  id: string;
  name: string;
  energyCost: number;
  drainPerSecond?: number;
}

export interface EnergyEconomyInput {
  maxEnergy: number;
  abilityStats: {
    strength: number;
    duration: number;
    efficiency: number;
    range: number;
  };
  abilities: EnergyEconomyAbilityInput[];
  equippedMods: Mod[];
  equippedArcanes?: Array<{
    arcane: Arcane;
    rank: number;
    activeStacks?: number;
  }>;
  archonShards?: Build['archonShards'];
  archonShardBonusesById?: Record<string, ArchonShardBonus>;
  build?: Build;
  /** Set true if `abilities` energyCost / drainPerSecond are already scaled by abilityStats. */
  isAlreadyScaled?: boolean;
}

function getEquippedModRank(mod: Mod, build?: Build): number {
  if (!build) {
    return mod.maxRank;
  }
  const slot = build.slots.find((s) => s.modId === mod.id);
  if (!slot) {
    return mod.maxRank;
  }
  return getEffectiveModRank(mod, slot.modRank);
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[\s_-]+/g, '_');
}

function isModNamed(mod: Mod, target: string): boolean {
  const normTarget = normalizeText(target);
  return (
    normalizeText(mod.id).includes(normTarget) ||
    normalizeText(mod.name).includes(normTarget)
  );
}

export function isCatalyzingShieldsMod(mod: Mod): boolean {
  return isModNamed(mod, 'catalyzing_shields');
}

export function hasShieldReductionEffect(mod: Mod): boolean {
  return mod.effects.some(
    (e) =>
      e.stat === 'shield' &&
      (e.operation === 'additive' || e.operation === 'multiplicative') &&
      typeof e.baseValue === 'number' &&
      e.baseValue <= -0.5,
  );
}

/**
 * Post-Abyss of Dagath shield gate duration formula:
 * - maxShield <= 0 -> 0
 * - Catalyzing Shields equipped -> 1.33s (fixed)
 * - maxShield < 53 -> maxShield / 180 + 1 / 3
 * - 53 <= maxShield <= 1150 -> (maxShield / 350)^0.65 + 1 / 3
 * - maxShield > 1150 -> 3.5s (Hildryn) or 2.5s (standard)
 */
export function computeShieldGateDuration(
  maxShield: number,
  options?: ShieldGateOptions,
): number {
  if (maxShield <= 0) {
    return 0;
  }
  if (options?.catalyzingShields) {
    return 1.33;
  }
  if (maxShield < 53) {
    return maxShield / 180 + 1 / 3;
  }
  if (maxShield <= 1150) {
    return Math.pow(maxShield / 350, 0.65) + 1 / 3;
  }
  return options?.isHildryn ? 3.5 : 2.5;
}

/**
 * Evaluates Warframe survivability & EHP:
 * - Detects Catalyzing Shields (-80% max shield, fixed 1.33s gate)
 * - Detects Adaptation (rank-scaled up to 90% max; realistic 0.75 * max average DR -> 67.5% at max rank)
 * - Combines Tenno Armor DR (armor / (armor + 300), health only), Shield innate 50% DR (shield only),
 *   Adaptation DR, non-Adaptation mod/arcane DR, and external DR sources multiplicatively:
 *   totalDr = 1 - Π(1 - dr_i)
 * - Computes shield recharge rate and delay
 */
export function evaluateSurvivability(
  input: SurvivabilityInput,
): SurvivabilityResult {
  const {
    health,
    shield,
    armor,
    equippedMods,
    build,
    extraExternalBuffs,
    warframeName,
    extraModDr = 0,
  } = input;

  const isHildryn = Boolean(
    warframeName && warframeName.toLowerCase().includes('hildryn'),
  );

  let catalyzingShieldsActive = false;
  let adaptationAverageDr = 0;
  let shieldRechargeMods = 0;
  let delayReductionMods = 0;

  for (const mod of equippedMods) {
    const modRank = getEquippedModRank(mod, build);
    const rankRatio =
      mod.maxRank > 0 ? Math.max(0, Math.min(1, modRank / mod.maxRank)) : 1;

    if (isCatalyzingShieldsMod(mod)) {
      catalyzingShieldsActive = true;
    }

    if (isModNamed(mod, 'adaptation')) {
      const maxAdaptationDr = 0.9 * rankRatio;
      const avgDr = 0.75 * maxAdaptationDr;
      if (avgDr > adaptationAverageDr) {
        adaptationAverageDr = avgDr;
      }
    }

    if (isModNamed(mod, 'fast_deflection')) {
      shieldRechargeMods += 0.9 * ((modRank + 1) / (mod.maxRank + 1));
      delayReductionMods += 0.45 * ((modRank + 1) / (mod.maxRank + 1));
    } else if (isModNamed(mod, 'vigilante_vigor')) {
      shieldRechargeMods += 0.6 * ((modRank + 1) / (mod.maxRank + 1));
      delayReductionMods += 0.3 * ((modRank + 1) / (mod.maxRank + 1));
    } else if (isModNamed(mod, 'fortitude')) {
      shieldRechargeMods += 1.0 * ((modRank + 1) / (mod.maxRank + 1));
    }
  }

  const effectiveShield = catalyzingShieldsActive
    ? Math.max(0, Math.round(shield * 0.2))
    : Math.max(0, shield);

  const drBreakdown: NonNullable<SurvivabilityResult['drBreakdown']> = [];

  const armorDr = armor > 0 ? armor / (armor + 300) : 0;
  if (armorDr > 0) {
    drBreakdown.push({
      name: 'Tenno Armor',
      drPercent: Number((armorDr * 100).toFixed(4)),
      appliesTo: 'health',
    });
  }

  const shieldInnateDr = effectiveShield > 0 ? 0.5 : 0;
  if (shieldInnateDr > 0) {
    drBreakdown.push({
      name: 'Shield Innate DR',
      drPercent: 50,
      appliesTo: 'shield',
    });
  }

  let healthSurvive = 1 - armorDr;
  let shieldSurvive = 1 - shieldInnateDr;

  if (adaptationAverageDr > 0) {
    drBreakdown.push({
      name: 'Adaptation (avg 75% uptime)',
      drPercent: Number((adaptationAverageDr * 100).toFixed(4)),
      appliesTo: 'all',
    });
    healthSurvive *= 1 - adaptationAverageDr;
    shieldSurvive *= 1 - adaptationAverageDr;
  }

  const clampedExtraModDr = Math.max(0, Math.min(0.99, extraModDr));
  if (clampedExtraModDr > 0) {
    drBreakdown.push({
      name: 'Mod / Arcane DR',
      drPercent: Number((clampedExtraModDr * 100).toFixed(4)),
      appliesTo: 'all',
    });
    healthSurvive *= 1 - clampedExtraModDr;
    shieldSurvive *= 1 - clampedExtraModDr;
  }

  const extSources =
    extraExternalBuffs?.damageReductionSources ??
    build.standaloneBuffs?.damageReductionSources ??
    [];
  for (const src of extSources) {
    const dr = Math.max(0, Math.min(0.99, src.value));
    if (dr <= 0) {
      continue;
    }
    drBreakdown.push({
      name: src.name,
      drPercent: Number((dr * 100).toFixed(4)),
      appliesTo: src.appliesTo,
    });
    if (src.appliesTo === 'all' || src.appliesTo === 'health') {
      healthSurvive *= 1 - dr;
    }
    if (src.appliesTo === 'all' || src.appliesTo === 'shield') {
      shieldSurvive *= 1 - dr;
    }
  }

  const totalHealthDr = 1 - healthSurvive;
  const totalShieldDr = 1 - shieldSurvive;

  const healthEhp = health / Math.max(0.01, 1 - totalHealthDr);
  const shieldEhp = effectiveShield / Math.max(0.01, 1 - totalShieldDr);
  const totalEhp = healthEhp + shieldEhp;

  const fullShieldGateCapSeconds = isHildryn ? 3.5 : 2.5;
  const shieldGateDurationSeconds = computeShieldGateDuration(effectiveShield, {
    catalyzingShields: catalyzingShieldsActive,
    isHildryn,
  });

  const shieldRechargePerSec =
    effectiveShield > 0
      ? Number(
          ((15 + 0.05 * effectiveShield) * (1 + shieldRechargeMods)).toFixed(4),
        )
      : 0;
  const shieldRechargeDelaySec =
    effectiveShield > 0
      ? Number((4.0 / (1 + delayReductionMods)).toFixed(4))
      : 0;

  return {
    effectiveShield,
    armorDrPercent: armorDr * 100,
    totalDrPercent: totalHealthDr * 100,
    healthEhp,
    shieldEhp,
    totalEhp,
    shieldGateDurationSeconds,
    fullShieldGateCapSeconds,
    adaptationAverageDrPercent: adaptationAverageDr * 100,
    catalyzingShieldsActive,
    shieldRechargePerSec,
    shieldRechargeDelaySec,
    shieldInnateDrPercent: shieldInnateDr * 100,
    drBreakdown,
  };
}

/**
 * Evaluates Warframe energy economy:
 * - Passive regen/sec: Energy Siphon (+0.6/s), Energy Nexus (+3.0/s), Archon Stretch (+2.0/s)
 * - Effective Energy Orb gain: 25 * (1 + amberOrbBonus) + Arcane Energize avg (+150 * 0.6 at R5)
 * - Equilibrium conversion ratio (1.10 at R10)
 * - Average ability cost (efficiency capped at 1.75) and channeled drain/sec (25% floor)
 */
export function evaluateEnergyEconomy(
  input: EnergyEconomyInput,
): EnergyEconomyResult {
  const {
    maxEnergy,
    abilityStats,
    abilities,
    equippedMods,
    equippedArcanes = [],
    archonShards = [],
    archonShardBonusesById,
    build,
    isAlreadyScaled = false,
  } = input;

  const notes: string[] = [];
  let passiveRegenPerSec = 0;
  let equilibriumConversion = 0;

  for (const mod of equippedMods) {
    const modRank = getEquippedModRank(mod, build);
    const stepRatio = (modRank + 1) / (mod.maxRank + 1);

    if (isModNamed(mod, 'energy_siphon')) {
      const regen = 0.6 * stepRatio;
      passiveRegenPerSec += regen;
      notes.push(`Energy Siphon: +${regen.toFixed(2)}/s`);
    } else if (isModNamed(mod, 'energy_nexus')) {
      const regen = 3.0;
      passiveRegenPerSec += regen;
      notes.push(`Energy Nexus: +${regen.toFixed(1)}/s`);
    } else if (isModNamed(mod, 'archon_stretch')) {
      const regen = 2.0;
      passiveRegenPerSec += regen;
      notes.push(`Archon Stretch: +${regen.toFixed(1)}/s (on Electricity hit)`);
    } else if (isModNamed(mod, 'equilibrium')) {
      const conv = 0.1 * (modRank + 1);
      equilibriumConversion = Math.max(equilibriumConversion, conv);
      notes.push(`Equilibrium: ${Math.round(conv * 100)}% health/energy conversion`);
    }
  }

  let amberEnergyOrbBonus = 0;
  let amberHealthOrbBonus = 0;
  let amberStartingEnergyBonus = 0;
  let violetEquilibriumBonus = 0;
  for (const shard of archonShards) {
    const def = archonShardBonusesById?.[shard.bonusId];
    if (def) {
      const val = shard.tauforged ? def.tauforgedValue : def.normalValue;
      if (def.stat === 'energyOrbEffectiveness') {
        amberEnergyOrbBonus += val;
      } else if (def.stat === 'healthOrbEffectiveness') {
        amberHealthOrbBonus += val;
      } else if (def.stat === 'startingEnergy') {
        amberStartingEnergyBonus += val;
      } else if (def.stat === 'equilibriumConversion') {
        violetEquilibriumBonus += val;
      }
      continue;
    }

    const id = shard.bonusId.toLowerCase();
    const isTau = shard.tauforged;
    if (shard.color === 'amber') {
      if (id.includes('health') && id.includes('orb')) {
        amberHealthOrbBonus += isTau ? 1.5 : 1.0;
      } else if (
        id.includes('energy_orb') ||
        id.includes('energy-orb') ||
        (id.includes('orb') && !id.includes('health'))
      ) {
        amberEnergyOrbBonus += isTau ? 0.75 : 0.5;
      } else if (id.includes('starting') || id.includes('spawn')) {
        amberStartingEnergyBonus += isTau ? 0.45 : 0.3;
      }
    } else if (shard.color === 'violet' && id.includes('equilibrium')) {
      violetEquilibriumBonus += isTau ? 0.3 : 0.2;
    }
  }
  if (amberEnergyOrbBonus > 0) {
    notes.push(`Amber Shard Energy Orb Bonus: +${Math.round(amberEnergyOrbBonus * 100)}%`);
  }
  if (amberHealthOrbBonus > 0) {
    notes.push(`Amber Shard Health Orb Effectiveness: +${Math.round(amberHealthOrbBonus * 100)}%`);
  }
  if (amberStartingEnergyBonus > 0) {
    notes.push(`Amber Shard Starting Energy: +${Math.round(amberStartingEnergyBonus * 100)}% filled on spawn`);
  }
  if (violetEquilibriumBonus > 0) {
    equilibriumConversion += violetEquilibriumBonus;
    notes.push(`Violet Shard Equilibrium Conversion: +${Math.round(violetEquilibriumBonus * 100)}%`);
  }

  let energizeAvgGain = 0;
  for (const entry of equippedArcanes) {
    const id = normalizeText(entry.arcane.id);
    const name = normalizeText(entry.arcane.name);
    if (id.includes('energize') || name.includes('energize')) {
      const rank = Math.max(0, Math.min(entry.arcane.maxRank, entry.rank));
      const procEnergy = 25 * (rank + 1); // +150 at R5
      const procChance = 0.6;
      energizeAvgGain += procEnergy * procChance;
      notes.push(
        `Arcane Energize R${rank}: +${(procEnergy * procChance).toFixed(0)} avg/orb (${procEnergy} x 60%)`,
      );
    }
  }

  const effectiveOrbGain = 25 * (1 + amberEnergyOrbBonus) + energizeAvgGain;

  const effCapped = Math.min(1.75, Math.max(0.1, abilityStats.efficiency));
  const dur = Math.max(0.1, abilityStats.duration);
  const costMult = Math.max(0.25, 2 - effCapped);

  const nonZeroCosts: number[] = [];
  const drains: number[] = [];

  for (const ab of abilities) {
    const scaledCost = isAlreadyScaled
      ? ab.energyCost
      : ab.energyCost * costMult;
    if (scaledCost > 0) {
      nonZeroCosts.push(scaledCost);
    }
    if (ab.drainPerSecond !== undefined && ab.drainPerSecond > 0) {
      const drain = isAlreadyScaled
        ? ab.drainPerSecond
        : ab.drainPerSecond * Math.max(0.25, (2 - effCapped) / dur);
      drains.push(drain);
    }
  }

  const averageAbilityCost =
    nonZeroCosts.length > 0
      ? Number(
          (
            nonZeroCosts.reduce((sum, c) => sum + c, 0) / nonZeroCosts.length
          ).toFixed(2),
        )
      : 0;

  const sustainableDrainPerSec =
    drains.length > 0
      ? Number(
          (drains.reduce((sum, d) => sum + d, 0) / drains.length).toFixed(2),
        )
      : 0;

  const castsFromFullEnergy =
    averageAbilityCost > 0 ? Math.floor(maxEnergy / averageAbilityCost) : 0;

  if (drains.length > 0) {
    notes.push(`Channeled drain: ${sustainableDrainPerSec.toFixed(2)}/s avg (25% floor)`);
  }

  return {
    maxEnergy,
    passiveRegenPerSec: Number(passiveRegenPerSec.toFixed(4)),
    effectiveOrbGain: Number(effectiveOrbGain.toFixed(2)),
    equilibriumConversion: Number(equilibriumConversion.toFixed(4)),
    averageAbilityCost,
    sustainableDrainPerSec,
    castsFromFullEnergy,
    notes,
  };
}
