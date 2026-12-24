import type { ConditionalSettings, StatModifier } from '@wf-builder/data';

/**
 * Resolves a StatModifier's numeric value at the given rank.
 * Supports:
 * - valuesByRank[rank] (clamped to valid range)
 * - baseValue + valuePerRank * rank
 * - valuePerRank * (rank + 1) when baseValue is omitted
 */
export function resolveModifierValue(modifier: StatModifier, rank: number): number {
  const safeRank = Math.max(0, Math.floor(rank));
  if (modifier.valuesByRank && modifier.valuesByRank.length > 0) {
    const idx = Math.min(safeRank, modifier.valuesByRank.length - 1);
    return modifier.valuesByRank[idx] ?? 0;
  }
  if (modifier.baseValue !== undefined && modifier.valuePerRank !== undefined) {
    return modifier.baseValue + modifier.valuePerRank * safeRank;
  }
  if (modifier.valuePerRank !== undefined) {
    return modifier.valuePerRank * (safeRank + 1);
  }
  return modifier.baseValue ?? 0;
}

/**
 * Determines the effective stack multiplier for a conditional modifier.
 * Returns 0 if the modifier should not currently be active.
 */
export function resolveConditionMultiplier(
  modifier: StatModifier,
  conditional: ConditionalSettings,
  arcaneActiveStacks?: number,
): number {
  if (modifier.condition === 'always') {
    return 1;
  }

  if (!conditional.includeConditionalMods) {
    return 0;
  }

  const maxStacks = modifier.maxStacks ?? 1;

  switch (modifier.condition) {
    case 'galvanized_stack':
      return Math.max(0, Math.min(maxStacks, conditional.galvanizedStacks));
    case 'arcane_stack': {
      if (!conditional.activeArcaneStacks) {
        return 0;
      }
      if (arcaneActiveStacks !== undefined) {
        return Math.max(0, Math.min(maxStacks, arcaneActiveStacks));
      }
      return maxStacks;
    }
    case 'on_status':
      return 1;
    case 'combo_multiplier':
      return Math.max(0, conditional.meleeComboMultiplier - 1);
    case 'on_headshot':
      return conditional.headshotRate > 0 ? 1 : 0;
    case 'on_kill':
    case 'on_aim':
    case 'on_reload':
    case 'on_crit':
    case 'on_heavy_attack':
    case 'first_shot':
      return 1;
    default:
      return 1;
  }
}
