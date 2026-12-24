import type {
  Damage30Config,
  DamageMap,
  DamageType,
  EnemyTarget,
} from '@wf-builder/data';
import { DEFAULT_DAMAGE30_CONFIG } from '../defaults.js';

export interface EnemyDefenseSummary {
  rawArmor: number;
  scaledHealth: number;
  scaledShield: number;
  steelPathMultiplier: number;
  corrosiveStrip: number;
  heatStrip: number;
  explicitStrip: number;
  rawArmorAfterStrip: number;
  effectiveArmor: number;
  /** Fraction in [0, 1], e.g. 0.9 at 2,700 armor. */
  armorDr: number;
  /** Percentage in [0, 100], e.g. 90 at 2,700 armor. */
  armorDrPercent: number;
  viralMultiplier: number;
  magneticMultiplier: number;
  factionMultipliers: Partial<Record<DamageType, number>>;
}

export const STEEL_PATH_DEFENSE_MULTIPLIER = 2.5;

/**
 * Post-Jade Shadows (Update 36) Damage 3.0 armor DR formula:
 * DR = maxArmorDr * (min(armor, armorCap) / armorCap) ^ armorCurveExponent
 * Default: 0.9 * sqrt(min(armor, 2700) / 2700)
 */
export function computeEnemyArmorDr(
  rawArmorAfterStrip: number,
  config: Damage30Config = DEFAULT_DAMAGE30_CONFIG,
): { effectiveArmor: number; armorDr: number; armorDrPercent: number } {
  const clampedRaw = Math.max(0, rawArmorAfterStrip);
  const effectiveArmor = Math.min(clampedRaw, config.armorCap);
  const armorDr =
    effectiveArmor > 0
      ? config.maxArmorDr *
        Math.pow(effectiveArmor / config.armorCap, config.armorCurveExponent)
      : 0;
  return {
    effectiveArmor,
    armorDr,
    armorDrPercent: armorDr * 100,
  };
}

/**
 * Corrosive armor strip:
 * - 0 stacks => 0
 * - 1..N stacks => corrosiveBaseStrip + corrosivePerStackStrip * (stacks - 1), capped at 1.0
 *   (default: 26% at 1 stack, 80% at 10 stacks, 100% at 14 stacks with Emerald Shards)
 */
export function computeCorrosiveStrip(
  stacks: number,
  config: Damage30Config = DEFAULT_DAMAGE30_CONFIG,
): number {
  const s = Math.max(0, Math.min(14, Math.floor(stacks)));
  if (s === 0) {
    return 0;
  }
  return Math.min(
    1,
    config.corrosiveBaseStrip + config.corrosivePerStackStrip * (s - 1),
  );
}

export function computeViralMultiplier(
  stacks: number,
  config: Damage30Config = DEFAULT_DAMAGE30_CONFIG,
): number {
  const s = Math.max(0, Math.min(10, Math.floor(stacks)));
  if (s === 0) {
    return 1;
  }
  return 1 + config.viralBaseBonus + config.viralPerStackBonus * (s - 1);
}

export function computeMagneticMultiplier(
  stacks: number,
  config: Damage30Config = DEFAULT_DAMAGE30_CONFIG,
): number {
  const s = Math.max(0, Math.min(10, Math.floor(stacks)));
  if (s === 0) {
    return 1;
  }
  return 1 + config.magneticBaseBonus + config.magneticPerStackBonus * (s - 1);
}

export function getFactionDamageMultiplier(
  faction: EnemyTarget['faction'],
  damageType: DamageType,
  config: Damage30Config = DEFAULT_DAMAGE30_CONFIG,
): number {
  const factionEntry = config.factions[faction];
  if (!factionEntry) {
    return 1;
  }
  return factionEntry.multipliers[damageType] ?? 1;
}

/**
 * Evaluates all Damage 3.0 defensive & vulnerability multipliers for a target enemy.
 *
 * Scaling behavior:
 * - Steel Path applies a 2.5× multiplier to health, shield, and un-overridden armor.
 * - `enemy.level` scales health and shield for TTK estimation.
 * - `enemy.customArmor` bypasses Steel Path armor scaling as an explicit override.
 */
export function evaluateEnemyDefenses(
  enemy: EnemyTarget,
  config: Damage30Config = DEFAULT_DAMAGE30_CONFIG,
): EnemyDefenseSummary {
  const levelOffset = Math.max(0, (enemy.level ?? 1) - 1);
  const steelPathMultiplier = enemy.isSteelPath ? STEEL_PATH_DEFENSE_MULTIPLIER : 1;

  const healthLevelMult = 1 + 0.015 * levelOffset * levelOffset;
  const shieldLevelMult = 1 + 0.0075 * levelOffset * levelOffset;
  const scaledHealth = Math.max(0, enemy.baseHealth * healthLevelMult * steelPathMultiplier);
  const scaledShield = Math.max(0, enemy.baseShield * shieldLevelMult * steelPathMultiplier);

  const rawArmor =
    enemy.customArmor !== undefined
      ? Math.max(0, enemy.customArmor)
      : Math.max(0, enemy.baseArmor * steelPathMultiplier);
  const corrosiveStrip = computeCorrosiveStrip(enemy.debuffs.corrosiveStacks, config);
  const heatStrip = enemy.debuffs.heatProcActive ? config.heatArmorStrip : 0;
  const explicitStrip = Math.max(0, Math.min(1, enemy.debuffs.armorStripPercent / 100));

  const rawArmorAfterStrip =
    rawArmor * (1 - corrosiveStrip) * (1 - heatStrip) * (1 - explicitStrip);
  const { effectiveArmor, armorDr, armorDrPercent } = computeEnemyArmorDr(
    rawArmorAfterStrip,
    config,
  );

  const viralMultiplier = computeViralMultiplier(enemy.debuffs.viralStacks, config);
  const magneticMultiplier = computeMagneticMultiplier(
    enemy.debuffs.magneticStacks,
    config,
  );
  const factionMultipliers = config.factions[enemy.faction]?.multipliers ?? {};

  return {
    rawArmor,
    scaledHealth,
    scaledShield,
    steelPathMultiplier,
    corrosiveStrip,
    heatStrip,
    explicitStrip,
    rawArmorAfterStrip,
    effectiveArmor,
    armorDr,
    armorDrPercent,
    viralMultiplier,
    magneticMultiplier,
    factionMultipliers,
  };
}

/**
 * Computes the damage-weighted average faction vulnerability/resistance multiplier
 * for a given damage map against an enemy target.
 */
export function computeWeightedFactionMultiplier(
  damageMap: DamageMap,
  enemy: EnemyTarget,
  config: Damage30Config = DEFAULT_DAMAGE30_CONFIG,
): number {
  let rawTotal = 0;
  let weightedTotal = 0;
  for (const [type, val] of Object.entries(damageMap)) {
    if (val === undefined || val <= 0) {
      continue;
    }
    rawTotal += val;
    weightedTotal +=
      val * getFactionDamageMultiplier(enemy.faction, type as DamageType, config);
  }
  return rawTotal > 0 ? weightedTotal / rawTotal : 1;
}

/**
 * Adjusts a per-hit damage map against enemy armor DR, faction multipliers, and Viral amp.
 * `true` damage bypasses armor DR.
 */
export function applyEnemyDefensesToDamage(
  damageMap: DamageMap,
  enemy: EnemyTarget,
  defenses: EnemyDefenseSummary,
  config: Damage30Config = DEFAULT_DAMAGE30_CONFIG,
): number {
  let adjustedTotal = 0;
  for (const [type, val] of Object.entries(damageMap)) {
    if (val === undefined || val <= 0) {
      continue;
    }
    const dtype = type as DamageType;
    const factionMult = getFactionDamageMultiplier(enemy.faction, dtype, config);
    const armorFactor = dtype === 'true' ? 1 : 1 - defenses.armorDr;
    adjustedTotal += val * factionMult * armorFactor * defenses.viralMultiplier;
  }
  return adjustedTotal;
}
