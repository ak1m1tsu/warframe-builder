import {
  UNIFORM_RIVEN_DISPOSITION,
  type Riven,
  type RivenBaseStatTable,
  type RivenDispositionBounds,
  type RivenWeaponClass,
  type StatKey,
} from '@wf-builder/data';
import { countManualLocks, findSpliceRecipeByPair } from './splicing.js';

export type RivenComboKey = '2+0' | '2+1' | '3+0' | '3+1';

export { UNIFORM_RIVEN_DISPOSITION };

export const DEFAULT_RIVEN_BASE_STAT_TABLE: RivenBaseStatTable = {
  _meta: {
    source: 'Warframe Riven Disposition Formula',
    verifiedPatch: 'U44.1-45',
    notes:
      'Standard base stat multipliers at disposition 1.0 before combo and roll variance scaling. Uniform effective disposition is 1.2 as of U44.1.3.',
  },
  categoryMultipliers: {
    rifle: {
      damage: 1.65,
      multishot: 0.9,
      critChance: 1.5,
      critMultiplier: 1.2,
      statusChance: 0.9,
      statusDuration: 1.0,
      fireRate: 0.6003,
      reloadSpeed: 0.5,
      magazineCapacity: 0.5,
      ammoMaximum: 0.5,
      projectileSpeed: 0.9,
      punchThrough: 2.7,
      zoom: 0.6,
      weaponRecoil: 0.9,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      blast: 0.9,
      corrosive: 0.9,
      gas: 0.9,
      magnetic: 0.9,
      radiation: 0.9,
      viral: 0.9,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      factionCorrupted: 0.45,
      factionScaldra: 0.45,
      factionTechrot: 0.45,
      weakpointDamage: 1.65,
      weakpointCritChance: 1.5,
      statusDamage: 1.65,
      magazineReloadWhileHolstered: 0.5,
      ammoEfficiency: 0.9,
    },
    shotgun: {
      damage: 1.65,
      multishot: 1.2,
      critChance: 0.9,
      critMultiplier: 0.9,
      statusChance: 0.9,
      statusDuration: 1.0,
      fireRate: 0.9,
      reloadSpeed: 0.5,
      magazineCapacity: 0.5,
      ammoMaximum: 0.9,
      projectileSpeed: 0.9,
      punchThrough: 2.7,
      zoom: 0.6,
      weaponRecoil: 0.9,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      blast: 0.9,
      corrosive: 0.9,
      gas: 0.9,
      magnetic: 0.9,
      radiation: 0.9,
      viral: 0.9,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      factionCorrupted: 0.45,
      factionScaldra: 0.45,
      factionTechrot: 0.45,
      weakpointDamage: 1.65,
      weakpointCritChance: 1.2,
      statusDamage: 1.65,
      magazineReloadWhileHolstered: 0.9,
      ammoEfficiency: 0.9,
    },
    pistol: {
      damage: 2.2,
      multishot: 1.2,
      critChance: 1.5,
      critMultiplier: 0.9,
      statusChance: 0.9,
      statusDuration: 1.0,
      fireRate: 0.75,
      reloadSpeed: 0.5,
      magazineCapacity: 0.5,
      ammoMaximum: 0.9,
      projectileSpeed: 0.9,
      punchThrough: 2.7,
      zoom: 0.8,
      weaponRecoil: 0.9,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      blast: 0.9,
      corrosive: 0.9,
      gas: 0.9,
      magnetic: 0.9,
      radiation: 0.9,
      viral: 0.9,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      factionCorrupted: 0.45,
      factionScaldra: 0.45,
      factionTechrot: 0.45,
      weakpointDamage: 2.2,
      weakpointCritChance: 1.5,
      statusDamage: 2.2,
      magazineReloadWhileHolstered: 0.9,
      ammoEfficiency: 0.9,
    },
    melee: {
      damage: 1.65,
      critChance: 1.8,
      critMultiplier: 0.9,
      statusChance: 0.9,
      statusDuration: 1.0,
      attackSpeed: 0.55,
      meleeRange: 2.0,
      comboDuration: 8.0,
      initialCombo: 25.0,
      heavyAttackEfficiency: 0.75,
      additionalComboCount: 1.0,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      blast: 0.9,
      corrosive: 0.9,
      gas: 0.9,
      magnetic: 0.9,
      radiation: 0.9,
      viral: 0.9,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      factionCorrupted: 0.45,
      factionScaldra: 0.45,
      factionTechrot: 0.45,
      heavyAttackDamage: 1.0,
      heavyWindUp: 8.0,
      parryAngle: 2.0,
      slamDamage: 1.65,
      statusDamage: 1.65,
    },
    kitgun: {
      damage: 2.2,
      multishot: 1.2,
      critChance: 1.5,
      critMultiplier: 0.9,
      statusChance: 0.9,
      statusDuration: 1.0,
      fireRate: 0.75,
      reloadSpeed: 0.5,
      magazineCapacity: 0.5,
      ammoMaximum: 0.9,
      projectileSpeed: 0.9,
      punchThrough: 2.7,
      zoom: 0.8,
      weaponRecoil: 0.9,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      blast: 0.9,
      corrosive: 0.9,
      gas: 0.9,
      magnetic: 0.9,
      radiation: 0.9,
      viral: 0.9,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      factionCorrupted: 0.45,
      factionScaldra: 0.45,
      factionTechrot: 0.45,
      weakpointDamage: 2.2,
      weakpointCritChance: 1.5,
      statusDamage: 2.2,
      magazineReloadWhileHolstered: 0.9,
      ammoEfficiency: 0.9,
    },
    zaw: {
      damage: 1.65,
      critChance: 1.8,
      critMultiplier: 0.9,
      statusChance: 0.9,
      statusDuration: 1.0,
      attackSpeed: 0.55,
      meleeRange: 2.0,
      comboDuration: 8.0,
      initialCombo: 25.0,
      heavyAttackEfficiency: 0.75,
      additionalComboCount: 1.0,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      blast: 0.9,
      corrosive: 0.9,
      gas: 0.9,
      magnetic: 0.9,
      radiation: 0.9,
      viral: 0.9,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      factionCorrupted: 0.45,
      factionScaldra: 0.45,
      factionTechrot: 0.45,
      heavyAttackDamage: 1.0,
      heavyWindUp: 8.0,
      parryAngle: 2.0,
      slamDamage: 1.65,
      statusDamage: 1.65,
    },
  },
  comboMultipliers: {
    '2+0': { pos: 0.99 },
    '2+1': { pos: 1.2375, neg: 0.495 },
    '3+0': { pos: 0.75 },
    '3+1': { pos: 0.9375, neg: 0.75 },
  },
  rollVariance: {
    min: 0.9,
    max: 1.1,
  },
};

/**
 * Computes valid disposition-scaled roll bounds for a weapon class and Riven stat combo.
 * Defaults to the uniform 1.2 disposition introduced in Update 44.1.3.
 */
export function computeRivenBounds(
  rivenClass: RivenWeaponClass,
  disposition: number = UNIFORM_RIVEN_DISPOSITION,
  combo: RivenComboKey,
  table: RivenBaseStatTable = DEFAULT_RIVEN_BASE_STAT_TABLE,
  stats?: StatKey[],
): RivenDispositionBounds[] {
  const classTable = table.categoryMultipliers[rivenClass];
  if (!classTable) {
    return [];
  }

  const comboDef = table.comboMultipliers[combo];
  const hasNeg = 'neg' in comboDef;
  const { min: varMin, max: varMax } = table.rollVariance;
  const statKeys = stats ?? (Object.keys(classTable) as StatKey[]);
  const results: RivenDispositionBounds[] = [];

  for (const stat of statKeys) {
    const baseAt1 = classTable[stat];
    if (baseAt1 === undefined) {
      continue;
    }
    const baseScaled = baseAt1 * disposition;
    results.push({
      stat,
      min: baseScaled * comboDef.pos * varMin,
      max: baseScaled * comboDef.pos * varMax,
      isNegative: false,
    });

    if (hasNeg) {
      const negMag =
        baseScaled * Math.abs((comboDef as { pos: number; neg: number }).neg);
      results.push({
        stat,
        min: -negMag * varMax,
        max: -negMag * varMin,
        isNegative: true,
      });
    }
  }

  return results;
}

export interface RivenValidationViolation {
  stat: StatKey;
  value: number;
  isNegative: boolean;
  expectedMin: number;
  expectedMax: number;
  reason: string;
}

export interface RivenValidationResult {
  valid: boolean;
  combo: string;
  violations: RivenValidationViolation[];
}

/**
 * Validates whether a Riven's rolled stats (and optional spliced/locked traits)
 * fall within authentic bounds under the uniform 1.2 disposition (default).
 */
export function validateRiven(
  riven: Riven,
  rivenClass: RivenWeaponClass,
  disposition: number = UNIFORM_RIVEN_DISPOSITION,
  table: RivenBaseStatTable = DEFAULT_RIVEN_BASE_STAT_TABLE,
  tolerance = 0.01,
): RivenValidationResult {
  const positives = riven.stats.filter((s) => !s.isNegative);
  const negatives = riven.stats.filter((s) => s.isNegative);
  const combo = `${positives.length}+${negatives.length}`;
  const violations: RivenValidationViolation[] = [];

  const validCombos = new Set<string>(['2+0', '2+1', '3+0', '3+1']);
  if (!validCombos.has(combo)) {
    return {
      valid: false,
      combo,
      violations: [
        {
          stat: riven.stats[0]?.stat ?? 'damage',
          value: 0,
          isNegative: false,
          expectedMin: 0,
          expectedMax: 0,
          reason: `Invalid Riven stat count combo "${combo}". Expected 2+0, 2+1, 3+0, or 3+1.`,
        },
      ],
    };
  }

  const splicedEntries = riven.stats.filter((s) => s.isSpliced);
  if (splicedEntries.length > 1) {
    violations.push({
      stat: splicedEntries[1]!.stat,
      value: splicedEntries[1]!.value,
      isNegative: splicedEntries[1]!.isNegative,
      expectedMin: 0,
      expectedMax: 0,
      reason: 'A Riven can have at most 1 spliced trait.',
    });
  }

  if (countManualLocks(riven) > 1) {
    const manualLocked = riven.stats.filter((s) => s.locked && !s.isSpliced);
    violations.push({
      stat: manualLocked[1]!.stat,
      value: manualLocked[1]!.value,
      isNegative: manualLocked[1]!.isNegative,
      expectedMin: 0,
      expectedMax: 0,
      reason: 'A Riven can have at most 1 manually locked trait.',
    });
  }

  const bounds = computeRivenBounds(
    rivenClass,
    disposition,
    combo as RivenComboKey,
    table,
  );

  for (const entry of riven.stats) {
    if (entry.isSpliced) {
      if (!entry.locked) {
        violations.push({
          stat: entry.stat,
          value: entry.value,
          isNegative: entry.isNegative,
          expectedMin: 0,
          expectedMax: 0,
          reason: `Spliced trait "${entry.stat}" must be locked.`,
        });
      }
      if (entry.isNegative) {
        violations.push({
          stat: entry.stat,
          value: entry.value,
          isNegative: entry.isNegative,
          expectedMin: 0,
          expectedMax: 0,
          reason: `Spliced trait "${entry.stat}" must be positive.`,
        });
      }
      if (!entry.splicedFrom) {
        violations.push({
          stat: entry.stat,
          value: entry.value,
          isNegative: entry.isNegative,
          expectedMin: 0,
          expectedMax: 0,
          reason: `Spliced trait "${entry.stat}" is missing splicedFrom recipe inputs.`,
        });
        continue;
      }

      const recipe = findSpliceRecipeByPair(
        entry.splicedFrom[0],
        entry.splicedFrom[1],
        rivenClass,
      );
      if (!recipe || recipe.output !== entry.stat) {
        violations.push({
          stat: entry.stat,
          value: entry.value,
          isNegative: entry.isNegative,
          expectedMin: 0,
          expectedMax: 0,
          reason: `Invalid splice recipe "${entry.splicedFrom[0]} + ${entry.splicedFrom[1]} -> ${entry.stat}" for class "${rivenClass}".`,
        });
        continue;
      }

      // Check numeric value against union/max bound across recipe source stats
      const sourceBounds = entry.splicedFrom
        .map((src) => bounds.find((b) => b.stat === src && !b.isNegative))
        .filter((b): b is RivenDispositionBounds => Boolean(b));
      if (sourceBounds.length > 0) {
        const expectedMin = Math.min(...sourceBounds.map((b) => b.min));
        const expectedMax = Math.max(...sourceBounds.map((b) => b.max));
        if (entry.value < expectedMin - tolerance || entry.value > expectedMax + tolerance) {
          violations.push({
            stat: entry.stat,
            value: entry.value,
            isNegative: entry.isNegative,
            expectedMin,
            expectedMax,
            reason: `Spliced value ${entry.value} outside [${expectedMin.toFixed(4)}, ${expectedMax.toFixed(4)}].`,
          });
        }
      }
      continue;
    }

    const bound = bounds.find(
      (b) => b.stat === entry.stat && b.isNegative === entry.isNegative,
    );
    if (!bound) {
      violations.push({
        stat: entry.stat,
        value: entry.value,
        isNegative: entry.isNegative,
        expectedMin: 0,
        expectedMax: 0,
        reason: `Stat "${entry.stat}" is not defined in Riven table for class "${rivenClass}".`,
      });
      continue;
    }

    if (entry.value < bound.min - tolerance || entry.value > bound.max + tolerance) {
      violations.push({
        stat: entry.stat,
        value: entry.value,
        isNegative: entry.isNegative,
        expectedMin: bound.min,
        expectedMax: bound.max,
        reason: `Value ${entry.value} outside [${bound.min.toFixed(4)}, ${bound.max.toFixed(4)}].`,
      });
    }
  }

  return {
    valid: violations.length === 0,
    combo,
    violations,
  };
}
