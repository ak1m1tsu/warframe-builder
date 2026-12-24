import type { Damage30Config, DamageMap, DamageType, EnemyTarget } from '@wf-builder/data';
import { DEFAULT_DAMAGE30_CONFIG } from '../defaults.js';
import { getFactionDamageMultiplier } from '../damage30/enemy.js';

export interface DotCalculationInput {
  /**
   * Weapon base damage scaled by base damage mods (including GunCO, Valence,
   * flat base damage, external base damage). Must NOT include IPS or elemental mods.
   */
  moddedBaseDamage: number;
  /** Additive faction mod bonus + Roar (e.g. 0.55 for +55% Bane). */
  factionBonus: number;
  /** Average crit multiplier: 1 + critChance * (critMultiplier - 1). */
  effectiveCritMult: number;
  /** Fraction of hits that are headshots [0, 1]. */
  headshotRate: number;
  /** Headshot weakpoint multiplier when headshotRate = 1 (default 2.0). */
  headshotBaseMultiplier?: number;
  /** Viral health amplification multiplier (1.0..4.25). */
  viralMult: number;
  /** Enemy armor DR fraction [0, 1] (e.g. 0.9 at 2,700 armor). */
  armorDr: number;
  /** Enemy target (optional; used for per-element Damage 3.0 multipliers). */
  enemy?: EnemyTarget;
  /** Damage 3.0 config overrides. */
  damage30?: Damage30Config;
  /** Summed Heat elemental mod bonus (including Heat Valence if applicable). */
  heatModBonus: number;
  /** Summed Toxin elemental mod bonus (including Toxin Valence if applicable). */
  toxinModBonus: number;
  /** Separate multiplicative bonus to Toxin status DoT ticks (e.g. Emerald Archon Shards). */
  toxinStatusDamageBonus?: number;
  /** Multiplicative bonus to all damaging status DoT ticks (e.g. Status Damage Riven/mod). */
  statusDamageBonus?: number;
  /** Summed Electricity elemental mod bonus (including Electricity Valence if applicable). */
  electricModBonus: number;
  /** Status duration multiplier (1 + statusDurationBonus). */
  statusDurationMult: number;
  /** Procs per second from weapon hits, keyed by DamageType. */
  procsPerSecondByType: DamageMap;
}

export interface DotSummaryResult {
  totalDotDps: number;
  byType: DamageMap;
  procsPerSecondByType: DamageMap;
  slashBypassesArmor: boolean;
  factionDoubleDipMultiplier: number;
}

export const DOT_BASE_DURATION_SECONDS = 6;
export const DOT_BASE_TICKS = 6;
export const GAS_MAX_STACKS = 10;
export const BLAST_FUSE_SECONDS = 1.5;
export const BLAST_MAX_STACKS_DETONATION_THRESHOLD = 10;
export const BLAST_DETONATION_MULTIPLIER = 3.0;

/**
 * Computes steady-state damaging status proc DoT DPS (post-Jade Shadows / Damage 3.0):
 * - Slash (Bleed): 0.35 * moddedBaseDamage * (1 + factionBonus)^2 * effectiveCritMult * headshotMult * viralMult
 *   Bypasses Armor completely (True damage). Does NOT scale with Slash/elemental mods. 6 ticks over 6s.
 * - Heat: 0.50 * moddedBaseDamage * (1 + heatModBonus) * (1 + factionBonus)^2 * effectiveCritMult * headshotMult * heatEnemyMult * (1 - armorDr) * viralMult
 * - Toxin: 0.50 * moddedBaseDamage * (1 + toxinModBonus) * (1 + factionBonus)^2 * effectiveCritMult * headshotMult * toxinEnemyMult * (1 - armorDr) * viralMult
 * - Electricity: 0.50 * moddedBaseDamage * (1 + electricModBonus) * (1 + factionBonus)^2 * effectiveCritMult * headshotMult * electricEnemyMult * (1 - armorDr) * viralMult
 * - Gas: 0.50 * moddedBaseDamage * (1 + factionBonus)^2 * effectiveCritMult * headshotMult * gasEnemyMult * (1 - armorDr) * viralMult (capped at 10 stacks)
 * - Blast: 0.30 * moddedBaseDamage * (1 + factionBonus)^2 * effectiveCritMult * headshotMult * blastEnemyMult * (1 - armorDr) * viralMult
 *   1.5s fuse; if steady-state Blast stacks in 1.5s >= 10, premature AoE detonation burst applies 3.0x multiplier.
 *
 * Applies faction double-dip ((1 + factionBonus)^2) and headshot double-dip (when headshotRate > 0).
 */
export function computeDotSummary(input: DotCalculationInput): DotSummaryResult {
  const {
    moddedBaseDamage,
    factionBonus,
    effectiveCritMult,
    headshotRate,
    headshotBaseMultiplier = 2.0,
    viralMult,
    armorDr,
    enemy,
    damage30 = DEFAULT_DAMAGE30_CONFIG,
    heatModBonus,
    toxinModBonus,
    toxinStatusDamageBonus = 0,
    statusDamageBonus = 0,
    electricModBonus,
    statusDurationMult,
    procsPerSecondByType,
  } = input;

  const safeBase = Math.max(0, moddedBaseDamage);
  const safeDurationMult = Math.max(0.01, statusDurationMult);
  const armorFactor = Math.max(0, 1 - Math.max(0, Math.min(1, armorDr)));
  const factionSingle = 1 + factionBonus;
  const factionDoubleDip = factionSingle * factionSingle;

  // Headshot double-dip when headshotRate > 0
  const clampedHeadshotRate = Math.max(0, Math.min(1, headshotRate));
  const singleHeadshotMult =
    clampedHeadshotRate > 0
      ? 1 + clampedHeadshotRate * (headshotBaseMultiplier - 1)
      : 1;
  const headshotDoubleDipMult =
    clampedHeadshotRate > 0 ? singleHeadshotMult * singleHeadshotMult : 1;

  const enemyMult = (dtype: DamageType): number =>
    enemy ? getFactionDamageMultiplier(enemy.faction, dtype, damage30) : 1;

  const statusDmgMult = Math.max(0.01, 1 + statusDamageBonus);
  const commonPrefix =
    safeBase *
    factionDoubleDip *
    effectiveCritMult *
    headshotDoubleDipMult *
    viralMult *
    statusDmgMult;
  const totalTicks = DOT_BASE_TICKS * safeDurationMult;
  const totalDuration = DOT_BASE_DURATION_SECONDS * safeDurationMult;

  const byType: DamageMap = {};
  let totalDotDps = 0;

  // 1. Slash (Bleed) - True damage, bypasses armor completely, ignores Slash/elemental mods
  const slashPps = procsPerSecondByType.slash ?? 0;
  if (slashPps > 0 && commonPrefix > 0) {
    const slashTick = 0.35 * commonPrefix;
    const slashDps = slashPps * totalTicks * slashTick;
    byType.slash = slashDps;
    totalDotDps += slashDps;
  }

  // 2. Heat - scales with (1 + heatModBonus)
  const heatPps = procsPerSecondByType.heat ?? 0;
  if (heatPps > 0 && commonPrefix > 0) {
    const heatTick =
      0.5 * commonPrefix * (1 + Math.max(0, heatModBonus)) * enemyMult('heat') * armorFactor;
    const heatDps = heatPps * totalTicks * heatTick;
    byType.heat = heatDps;
    totalDotDps += heatDps;
  }

  // 3. Toxin - scales with (1 + toxinModBonus) * (1 + toxinStatusDamageBonus)
  const toxinPps = procsPerSecondByType.toxin ?? 0;
  if (toxinPps > 0 && commonPrefix > 0) {
    const toxinTick =
      0.5 *
      commonPrefix *
      (1 + Math.max(0, toxinModBonus)) *
      (1 + Math.max(0, toxinStatusDamageBonus)) *
      enemyMult('toxin') *
      armorFactor;
    const toxinDps = toxinPps * totalTicks * toxinTick;
    byType.toxin = toxinDps;
    totalDotDps += toxinDps;
  }

  // 4. Electricity - scales with (1 + electricModBonus)
  const electricPps = procsPerSecondByType.electricity ?? 0;
  if (electricPps > 0 && commonPrefix > 0) {
    const electricTick =
      0.5 *
      commonPrefix *
      (1 + Math.max(0, electricModBonus)) *
      enemyMult('electricity') *
      armorFactor;
    const electricDps = electricPps * totalTicks * electricTick;
    byType.electricity = electricDps;
    totalDotDps += electricDps;
  }

  // 5. Gas - does NOT scale with Heat/Toxin mods; capped at 10 active stacks
  const gasPps = procsPerSecondByType.gas ?? 0;
  if (gasPps > 0 && commonPrefix > 0) {
    const gasTick = 0.5 * commonPrefix * enemyMult('gas') * armorFactor;
    const activeGasStacks = Math.min(GAS_MAX_STACKS, gasPps * totalDuration);
    const gasDps = activeGasStacks * gasTick;
    byType.gas = gasDps;
    totalDotDps += gasDps;
  }

  // 6. Blast (post-Jade Shadows) - 1.5s fuse; premature AoE burst (3.0x) at >= 10 stacks
  const blastPps = procsPerSecondByType.blast ?? 0;
  if (blastPps > 0 && commonPrefix > 0) {
    const blastStackDamage = 0.3 * commonPrefix * enemyMult('blast') * armorFactor;
    const stacksInFuse = blastPps * BLAST_FUSE_SECONDS;
    const detonationMult =
      stacksInFuse >= BLAST_MAX_STACKS_DETONATION_THRESHOLD
        ? BLAST_DETONATION_MULTIPLIER
        : 1.0;
    const blastDps = blastPps * blastStackDamage * detonationMult;
    byType.blast = blastDps;
    totalDotDps += blastDps;
  }

  return {
    totalDotDps,
    byType,
    procsPerSecondByType,
    slashBypassesArmor: true,
    factionDoubleDipMultiplier: factionDoubleDip,
  };
}
