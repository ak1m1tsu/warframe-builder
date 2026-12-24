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
 *
 * `activeStacks` represents the per-slot stack count (used for both arcanes
 * and any mod effect with `maxStacks > 1`, excluding `combo_multiplier`).
 */
export function resolveConditionMultiplier(
  modifier: StatModifier,
  conditional: ConditionalSettings,
  activeStacks?: number,
): number {
  if (modifier.condition === 'always') {
    return 1;
  }

  if (!conditional.includeConditionalMods) {
    return 0;
  }

  const maxStacks = modifier.maxStacks ?? 1;

  if (modifier.condition === 'combo_multiplier') {
    return Math.max(0, conditional.meleeComboMultiplier - 1);
  }

  if (modifier.condition === 'arcane_stack') {
    if (!conditional.activeArcaneStacks) {
      return 0;
    }
    if (activeStacks !== undefined) {
      return Math.max(0, Math.min(maxStacks, activeStacks));
    }
    return maxStacks;
  }

  if (modifier.condition === 'galvanized_stack') {
    if (activeStacks !== undefined) {
      return Math.max(0, Math.min(maxStacks, activeStacks));
    }
    if (conditional.galvanizedStacks !== undefined) {
      return Math.max(0, Math.min(maxStacks, conditional.galvanizedStacks));
    }
    return maxStacks;
  }

  if (modifier.condition === 'on_headshot') {
    if (conditional.headshotRate <= 0) {
      return 0;
    }
    if (maxStacks > 1) {
      return activeStacks !== undefined
        ? Math.max(0, Math.min(maxStacks, activeStacks))
        : maxStacks;
    }
    return 1;
  }

  if (maxStacks > 1) {
    return activeStacks !== undefined
      ? Math.max(0, Math.min(maxStacks, activeStacks))
      : maxStacks;
  }

  return 1;
}
