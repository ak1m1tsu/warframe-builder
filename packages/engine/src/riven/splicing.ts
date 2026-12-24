import type { Riven, RivenStatEntry, RivenWeaponClass, StatKey } from '@wf-builder/data';

export type RivenSpliceScope = 'all' | 'ranged' | 'melee';

export interface RivenSpliceRecipe {
  id: string;
  inputs: [StatKey, StatKey];
  output: StatKey;
  scope: RivenSpliceScope;
  label: string;
}

/**
 * Deterministic Riven Splicing recipes (Update 44.1+).
 * Combining any two matching stats consumes both traits, creates an auto-locked
 * positive spliced trait with value = max(|a|, |b|), and leaves a slot for a
 * replacement trait to preserve the Riven's layout (e.g. 3+1 stays 3+1).
 */
export const SPLICING_RECIPES: readonly RivenSpliceRecipe[] = [
  // Elemental combinations (all rivens)
  { id: 'elem-gas', inputs: ['toxin', 'heat'], output: 'gas', scope: 'all', label: 'Gas' },
  { id: 'elem-corrosive', inputs: ['toxin', 'electricity'], output: 'corrosive', scope: 'all', label: 'Corrosive' },
  { id: 'elem-viral', inputs: ['toxin', 'cold'], output: 'viral', scope: 'all', label: 'Viral' },
  { id: 'elem-radiation', inputs: ['heat', 'electricity'], output: 'radiation', scope: 'all', label: 'Radiation' },
  { id: 'elem-blast', inputs: ['heat', 'cold'], output: 'blast', scope: 'all', label: 'Blast' },
  { id: 'elem-magnetic', inputs: ['electricity', 'cold'], output: 'magnetic', scope: 'all', label: 'Magnetic' },

  // Faction combinations (all rivens; Orokin maps to factionCorrupted)
  { id: 'fac-orokin', inputs: ['factionCorpus', 'factionGrineer'], output: 'factionCorrupted', scope: 'all', label: 'Damage vs Orokin (Corrupted)' },
  { id: 'fac-techrot', inputs: ['factionCorpus', 'factionInfested'], output: 'factionTechrot', scope: 'all', label: 'Damage vs Techrot' },
  { id: 'fac-scaldra', inputs: ['factionInfested', 'factionGrineer'], output: 'factionScaldra', scope: 'all', label: 'Damage vs Scaldra' },

  // Ranged combinations (rifle, shotgun, pistol, kitgun)
  { id: 'rng-wp-dmg-zoom', inputs: ['damage', 'zoom'], output: 'weakpointDamage', scope: 'ranged', label: 'Weakpoint Damage' },
  { id: 'rng-wp-dmg-ms', inputs: ['damage', 'multishot'], output: 'weakpointDamage', scope: 'ranged', label: 'Weakpoint Damage' },
  { id: 'rng-status-dmg', inputs: ['damage', 'statusChance'], output: 'statusDamage', scope: 'ranged', label: 'Status Damage' },
  { id: 'rng-wp-cc-zoom', inputs: ['critChance', 'zoom'], output: 'weakpointCritChance', scope: 'ranged', label: 'Weakpoint Critical Chance' },
  { id: 'rng-wp-cc-ms', inputs: ['critChance', 'multishot'], output: 'weakpointCritChance', scope: 'ranged', label: 'Weakpoint Critical Chance' },
  { id: 'rng-holster-reload', inputs: ['ammoMaximum', 'reloadSpeed'], output: 'magazineReloadWhileHolstered', scope: 'ranged', label: 'Mag Reload While Holstered' },
  { id: 'rng-holster-mag', inputs: ['ammoMaximum', 'magazineCapacity'], output: 'magazineReloadWhileHolstered', scope: 'ranged', label: 'Mag Reload While Holstered' },
  { id: 'rng-ammo-eff-mag', inputs: ['magazineCapacity', 'reloadSpeed'], output: 'ammoEfficiency', scope: 'ranged', label: 'Ammo Efficiency' },
  { id: 'rng-ammo-eff-rec', inputs: ['weaponRecoil', 'ammoMaximum'], output: 'ammoEfficiency', scope: 'ranged', label: 'Ammo Efficiency' },

  // Melee combinations (melee, zaw)
  { id: 'mle-heavy-dmg', inputs: ['heavyAttackEfficiency', 'additionalComboCount'], output: 'heavyAttackDamage', scope: 'melee', label: 'Heavy Attack Damage' },
  { id: 'mle-heavy-windup', inputs: ['heavyAttackEfficiency', 'comboDuration'], output: 'heavyWindUp', scope: 'melee', label: 'Heavy Attack Windup Speed' },
  { id: 'mle-parry', inputs: ['attackSpeed', 'meleeRange'], output: 'parryAngle', scope: 'melee', label: 'Parry Angle' },
  { id: 'mle-slam', inputs: ['damage', 'attackSpeed'], output: 'slamDamage', scope: 'melee', label: 'Slam Damage' },
  { id: 'mle-status-dmg', inputs: ['damage', 'statusChance'], output: 'statusDamage', scope: 'melee', label: 'Status Damage' },
] as const;

export function isMeleeRivenClass(rivenClass: RivenWeaponClass): boolean {
  return rivenClass === 'melee' || rivenClass === 'zaw';
}

export function findSpliceRecipesForClass(rivenClass: RivenWeaponClass): RivenSpliceRecipe[] {
  const needed: RivenSpliceScope = isMeleeRivenClass(rivenClass) ? 'melee' : 'ranged';
  return SPLICING_RECIPES.filter((r) => r.scope === 'all' || r.scope === needed);
}

export function findSpliceRecipeByPair(
  a: StatKey,
  b: StatKey,
  rivenClass: RivenWeaponClass,
): RivenSpliceRecipe | undefined {
  return findSpliceRecipesForClass(rivenClass).find(
    (r) =>
      (r.inputs[0] === a && r.inputs[1] === b) ||
      (r.inputs[0] === b && r.inputs[1] === a),
  );
}

export interface AvailableSpliceOption {
  recipe: RivenSpliceRecipe;
  indexA: number;
  indexB: number;
  resultValue: number;
  replacesNegative: boolean;
}

export function findAvailableSplices(
  riven: Riven,
  rivenClass: RivenWeaponClass,
): AvailableSpliceOption[] {
  // Max 1 spliced trait per Riven
  if (riven.stats.some((s) => s.isSpliced)) {
    return [];
  }

  const options: AvailableSpliceOption[] = [];
  for (let i = 0; i < riven.stats.length; i++) {
    const statA = riven.stats[i];
    if (!statA || statA.isSpliced) continue;
    for (let j = i + 1; j < riven.stats.length; j++) {
      const statB = riven.stats[j];
      if (!statB || statB.isSpliced) continue;
      const recipe = findSpliceRecipeByPair(statA.stat, statB.stat, rivenClass);
      if (!recipe) continue;
      options.push({
        recipe,
        indexA: i,
        indexB: j,
        resultValue: Math.max(Math.abs(statA.value), Math.abs(statB.value)),
        replacesNegative: Boolean(statA.isNegative || statB.isNegative),
      });
    }
  }
  return options;
}

export function countManualLocks(riven: Riven): number {
  return riven.stats.filter((s) => s.locked && !s.isSpliced).length;
}

export function canToggleManualLock(riven: Riven, targetIndex: number): boolean {
  const target = riven.stats[targetIndex];
  if (!target || target.isSpliced) {
    return false;
  }
  if (target.locked) {
    return true;
  }
  return countManualLocks(riven) < 1;
}

/**
 * Applies a Riven splice, producing a new Riven with:
 * - the spliced trait auto-locked and always positive with value = max(|a|, |b|)
 * - a replacement stat inserted into the negative slot if an input was negative,
 *   otherwise into the positive pool, preserving the exact Riven layout (2+0, 2+1, 3+0, 3+1).
 */
export function applyRivenSplice(
  riven: Riven,
  indexA: number,
  indexB: number,
  recipe: RivenSpliceRecipe,
  replacementStat: StatKey,
  replacementValue: number,
): Riven {
  if (riven.stats.some((s) => s.isSpliced)) {
    throw new Error('Riven already contains a spliced trait.');
  }
  const statA = riven.stats[indexA];
  const statB = riven.stats[indexB];
  if (!statA || !statB || indexA === indexB) {
    throw new Error('Invalid stat indices for Riven splicing.');
  }

  const replacesNegative = Boolean(statA.isNegative || statB.isNegative);
  const splicedValue = Math.max(Math.abs(statA.value), Math.abs(statB.value));

  const splicedEntry: RivenStatEntry = {
    stat: recipe.output,
    value: splicedValue,
    isNegative: false,
    locked: true,
    isSpliced: true,
    splicedFrom: [recipe.inputs[0], recipe.inputs[1]],
  };

  const replacementEntry: RivenStatEntry = {
    stat: replacementStat,
    value: replacesNegative ? -Math.abs(replacementValue) : Math.abs(replacementValue),
    isNegative: replacesNegative,
    locked: false,
  };

  const remaining = riven.stats.filter((_, idx) => idx !== indexA && idx !== indexB);
  const positives = remaining.filter((s) => !s.isNegative);
  const negatives = remaining.filter((s) => s.isNegative);

  const nextStats: RivenStatEntry[] = replacesNegative
    ? [splicedEntry, ...positives, replacementEntry]
    : [splicedEntry, ...positives, replacementEntry, ...negatives];

  // Enforce at most 1 manual lock across non-spliced traits
  let seenManualLock = false;
  const normalizedStats = nextStats.map((s) => {
    if (s.isSpliced) return s;
    if (s.locked) {
      if (seenManualLock) {
        return { ...s, locked: false };
      }
      seenManualLock = true;
    }
    return s;
  });

  return {
    ...riven,
    stats: normalizedStats,
  };
}
