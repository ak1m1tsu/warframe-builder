import type {
  Build,
  DamageMap,
  DamageType,
  Mod,
  StanceCombo,
  WeaponAttack,
  WeaponItem,
} from '@wf-builder/data';
import { getEffectiveModRank } from '../modding/capacity.js';
import { resolveModifierValue } from '../modding/modifiers.js';

export interface MeleeCombatState {
  isMelee: boolean;
  comboMultiplier: number;
  comboSteps: number;
  bloodRushBonus: number;
  weepingWoundsBonus: number;
  isHeavyAttack: boolean;
  isTennokai: boolean;
  heavyAttackMultiplier?: number;
  heavyCritChanceBonusMultiplier: number;
  effectiveHeavyWindUpSeconds?: number;
  stanceMultiplier: number;
  followThrough: number;
  forcedProcsPerHit: DamageMap;
  selectedStanceCombo?: StanceCombo;
}

/**
 * Selects the representative stance combo from an equipped stance mod.
 * Prefers the 'neutral' combo if present, otherwise the first combo.
 */
export function selectStanceCombo(stanceMod: Mod | undefined): StanceCombo | undefined {
  if (!stanceMod?.stanceCombos || stanceMod.stanceCombos.length === 0) {
    return undefined;
  }
  const neutral = stanceMod.stanceCombos.find((c) => c.inputType === 'neutral');
  return neutral ?? stanceMod.stanceCombos[0];
}

/**
 * Computes melee combo scaling (Blood Rush, Weeping Wounds),
 * Heavy Attack / Tennokai multipliers and wind-up timing,
 * Stance average hit multiplier, and forced status procs per hit.
 */
export function evaluateMeleeState(
  weapon: WeaponItem,
  build: Build,
  activeAttack: WeaponAttack,
  modsById: Record<string, Mod>,
  heavyWindUpBonus: number,
): MeleeCombatState {
  const isMelee =
    weapon.category === 'melee' ||
    (weapon.category === 'exalted' && activeAttack.melee !== undefined);

  if (!isMelee) {
    return {
      isMelee: false,
      comboMultiplier: 1,
      comboSteps: 0,
      bloodRushBonus: 0,
      weepingWoundsBonus: 0,
      isHeavyAttack: false,
      isTennokai: false,
      heavyCritChanceBonusMultiplier: 1,
      stanceMultiplier: 1,
      followThrough: 1,
      forcedProcsPerHit: {},
    };
  }

  const conditional = build.conditionalSettings;
  const comboMultiplier = Math.max(1, Math.min(12, conditional.meleeComboMultiplier ?? 1));
  const comboSteps = Math.max(0, comboMultiplier - 1);

  const isHeavyAttack =
    activeAttack.modeGroup === 'heavy' ||
    (activeAttack.modeGroup === 'slam' &&
      (activeAttack.id.toLowerCase().includes('heavy') ||
        activeAttack.name.toLowerCase().includes('heavy')));
  const isTennokai = isHeavyAttack && Boolean(conditional.isTennokai);
  const followThrough = activeAttack.melee?.followThrough ?? 1;

  // Locate equipped stance mod and calculate Blood Rush / Weeping Wounds bonuses
  let stanceMod: Mod | undefined;
  let bloodRushBonus = 0;
  let weepingWoundsBonus = 0;

  for (const slot of build.slots) {
    if (!slot.modId) {
      continue;
    }
    const mod = modsById[slot.modId];
    if (!mod) {
      continue;
    }
    if (slot.kind === 'stance' || mod.isStance) {
      stanceMod = mod;
    }

    const rank = getEffectiveModRank(mod, slot.modRank);
    for (const effect of mod.effects) {
      if (effect.condition === 'combo_multiplier' && conditional.includeConditionalMods) {
        const val = resolveModifierValue(effect, rank) * comboSteps;
        if (effect.stat === 'critChance') {
          bloodRushBonus += val;
        } else if (effect.stat === 'statusChance') {
          weepingWoundsBonus += val;
        }
      }
    }
  }

  // Heavy attack scaling
  const heavyBaseMult = activeAttack.melee?.heavyDamageMultiplier ?? 6;
  const heavyAttackMultiplier = isHeavyAttack
    ? comboMultiplier * heavyBaseMult
    : undefined;
  const heavyCritChanceBonusMultiplier = isHeavyAttack ? 2 : 1;

  // Heavy wind-up timing (Tennokai cuts wind-up significantly and preserves combo)
  let effectiveHeavyWindUpSeconds: number | undefined;
  if (isHeavyAttack) {
    const baseWindUp = activeAttack.melee?.heavyWindUp ?? 0.8;
    const speedFactor = Math.max(0.1, 1 + heavyWindUpBonus);
    const windUpWithMods = baseWindUp / speedFactor;
    effectiveHeavyWindUpSeconds = isTennokai
      ? Math.max(0.1, windUpWithMods * 0.5)
      : Math.max(0.1, windUpWithMods);
  }

  // Stance combo average multiplier & forced procs per hit
  const selectedStanceCombo = selectStanceCombo(stanceMod);
  let stanceMultiplier = 1;
  const forcedProcsPerHit: DamageMap = {};

  if (!isHeavyAttack && selectedStanceCombo && selectedStanceCombo.hits.length > 0) {
    const hits = selectedStanceCombo.hits;
    let multSum = 0;
    for (const hit of hits) {
      multSum += hit.multiplier;
      for (const proc of hit.forcedProcs) {
        forcedProcsPerHit[proc] = (forcedProcsPerHit[proc] ?? 0) + 1 / hits.length;
      }
    }
    stanceMultiplier = multSum / hits.length;
  }

  // Attack-level guaranteed forced procs (e.g., Heavy Attack Slash procs)
  if (activeAttack.forcedProcs && activeAttack.forcedProcs.length > 0) {
    for (const proc of activeAttack.forcedProcs) {
      const dt = proc as DamageType;
      forcedProcsPerHit[dt] = (forcedProcsPerHit[dt] ?? 0) + 1;
    }
  }

  return {
    isMelee: true,
    comboMultiplier,
    comboSteps,
    bloodRushBonus,
    weepingWoundsBonus,
    isHeavyAttack,
    isTennokai,
    heavyAttackMultiplier,
    heavyCritChanceBonusMultiplier,
    effectiveHeavyWindUpSeconds,
    stanceMultiplier,
    followThrough,
    forcedProcsPerHit,
    selectedStanceCombo,
  };
}
