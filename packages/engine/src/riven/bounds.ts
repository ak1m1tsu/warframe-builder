import type {
  Riven,
  RivenBaseStatTable,
  RivenDispositionBounds,
  RivenWeaponClass,
  StatKey,
} from '@wf-builder/data';

export type RivenComboKey = '2+0' | '2+1' | '3+0' | '3+1';

export const DEFAULT_RIVEN_BASE_STAT_TABLE: RivenBaseStatTable = {
  _meta: {
    source: 'Warframe Riven Disposition Formula',
    verifiedPatch: '38.0',
    notes: 'Standard base stat multipliers at disposition 1.0 before combo and roll variance scaling.',
  },
  categoryMultipliers: {
    rifle: {
      damage: 1.65,
      multishot: 0.9,
      critChance: 1.5,
      critMultiplier: 1.2,
      statusChance: 0.9,
      statusDuration: 1.0,
      fireRate: 0.6,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      reloadSpeed: 0.5,
      magazineCapacity: 0.5,
      punchThrough: 2.7,
    },
    shotgun: {
      damage: 1.65,
      multishot: 1.2,
      critChance: 0.9,
      critMultiplier: 0.9,
      statusChance: 0.9,
      statusDuration: 1.0,
      fireRate: 0.9,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      reloadSpeed: 0.5,
      magazineCapacity: 0.5,
      punchThrough: 2.7,
    },
    pistol: {
      damage: 2.2,
      multishot: 1.2,
      critChance: 1.5,
      critMultiplier: 0.9,
      statusChance: 0.9,
      statusDuration: 1.0,
      fireRate: 0.75,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      reloadSpeed: 0.5,
      magazineCapacity: 0.5,
      punchThrough: 2.7,
    },
    melee: {
      damage: 1.65,
      critChance: 1.8,
      critMultiplier: 0.9,
      statusChance: 0.9,
      statusDuration: 1.0,
      attackSpeed: 0.55,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      impact: 1.2,
      puncture: 1.2,
      slash: 1.2,
      factionGrineer: 0.45,
      factionCorpus: 0.45,
      factionInfested: 0.45,
      meleeRange: 1.9,
      initialCombo: 24,
      comboDuration: 7.5,
    },
    kitgun: {
      damage: 2.2,
      multishot: 1.2,
      critChance: 1.5,
      critMultiplier: 0.9,
      statusChance: 0.9,
      fireRate: 0.75,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
    },
    zaw: {
      damage: 1.65,
      critChance: 1.8,
      critMultiplier: 0.9,
      statusChance: 0.9,
      attackSpeed: 0.55,
      heat: 0.9,
      cold: 0.9,
      electricity: 0.9,
      toxin: 0.9,
      meleeRange: 1.9,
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
 */
export function computeRivenBounds(
  rivenClass: RivenWeaponClass,
  disposition: number,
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
      const negMag = baseScaled * (comboDef as { pos: number; neg: number }).neg;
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
 * Validates whether a Riven's rolled stats fall within authentic disposition bounds.
 */
export function validateRiven(
  riven: Riven,
  rivenClass: RivenWeaponClass,
  disposition: number,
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

  const bounds = computeRivenBounds(
    rivenClass,
    disposition,
    combo as RivenComboKey,
    table,
  );

  for (const entry of riven.stats) {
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
