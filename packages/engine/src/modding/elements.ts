import type {
  BaseElement,
  CombinedElement,
  DamageMap,
  DamageType,
  ElementalOrderStep,
  PhysicalDamageType,
} from '@wf-builder/data';

export const BASE_ELEMENTS: readonly BaseElement[] = [
  'heat',
  'cold',
  'electricity',
  'toxin',
] as const;

export const COMBINED_ELEMENTS: readonly CombinedElement[] = [
  'blast',
  'corrosive',
  'gas',
  'magnetic',
  'radiation',
  'viral',
] as const;

export type TauCombinedElement = 'bind' | 'marrow' | 'rend';

export const TAU_COMBINED_ELEMENTS: readonly TauCombinedElement[] = [
  'bind',
  'marrow',
  'rend',
] as const;

/**
 * Verified Update 45 Tau + physical pairings from Module:DamageTypes/data:
 * Impact + Tau -> Bind, Puncture + Tau -> Marrow, Slash + Tau -> Rend.
 * Note: Automatic Tau+IPS consumption/priority order is intentionally NOT encoded
 * in combineElements because the cached wiki data does not specify it.
 */
const TAU_PHYSICAL_COMBINATION_TABLE: Record<PhysicalDamageType, TauCombinedElement> = {
  impact: 'bind',
  puncture: 'marrow',
  slash: 'rend',
};

const COMBINATION_TABLE: Record<BaseElement, Partial<Record<BaseElement, CombinedElement>>> = {
  heat: {
    cold: 'blast',
    electricity: 'radiation',
    toxin: 'gas',
  },
  cold: {
    heat: 'blast',
    electricity: 'magnetic',
    toxin: 'viral',
  },
  electricity: {
    heat: 'radiation',
    cold: 'magnetic',
    toxin: 'corrosive',
  },
  toxin: {
    heat: 'gas',
    cold: 'viral',
    electricity: 'corrosive',
  },
};

export function isBaseElement(type: DamageType): type is BaseElement {
  return (
    type === 'heat' ||
    type === 'cold' ||
    type === 'electricity' ||
    type === 'toxin'
  );
}

export function isCombinedElement(type: DamageType): type is CombinedElement {
  return (
    type === 'blast' ||
    type === 'corrosive' ||
    type === 'gas' ||
    type === 'magnetic' ||
    type === 'radiation' ||
    type === 'viral'
  );
}

export function isTauCombinedElement(type: DamageType): type is TauCombinedElement {
  return type === 'bind' || type === 'marrow' || type === 'rend';
}

export function combineTauWithPhysical(physical: PhysicalDamageType): TauCombinedElement {
  return TAU_PHYSICAL_COMBINATION_TABLE[physical];
}

export function combineBaseElements(a: BaseElement, b: BaseElement): CombinedElement {
  const result = COMBINATION_TABLE[a][b];
  if (!result) {
    throw new Error(`Cannot combine identical base elements: ${a} + ${b}`);
  }
  return result;
}

export interface ElementalContribution {
  source: string;
  damageType: DamageType;
  value: number;
  /**
   * When true, combined elements (or standalone bonuses like Nourish Viral)
   * stay independent and do not participate in base element combining.
   */
  standalone?: boolean;
}

export interface ElementalCombinationResult {
  damageMap: DamageMap;
  elementalOrder: ElementalOrderStep[];
}

function addDamage(map: DamageMap, type: DamageType, value: number): void {
  if (value <= 0) {
    return;
  }
  map[type] = (map[type] ?? 0) + value;
}

/**
 * Authentic Warframe elemental combining algorithm:
 * 1. Ordered mod contributions (slot 1 -> 8, i.e., slotIndex 0..7)
 * 2. Innate weapon single base elements (applied last)
 * 3. Kuva/Tenet/Coda Valence base element (applied after innate elements)
 * 4. Combining elemental buffs (Shock Trooper, Freeze Force, Fireball Frenzy)
 *
 * First-seen priority rule for base elements:
 * - Track unique base elements in the order they are first encountered.
 * - Accumulate all contributions of each base element into its total.
 * - Pair [e0 + e1] and [e2 + e3]; leave any unpaired element standalone.
 * - Innate combined elements and explicitly standalone contributions (e.g.
 *   Nourish Viral, Venom Dose Corrosive, Xata's Whisper Void, etc.) remain
 *   independent and never re-combine.
 */
export function combineElements(
  physicalAndOther: DamageMap,
  modContributions: ElementalContribution[],
  innateBaseContributions: ElementalContribution[],
  valenceBaseContribution: ElementalContribution | undefined,
  standaloneCombinedContributions: ElementalContribution[] = [],
  combiningBuffContributions: ElementalContribution[] = [],
): ElementalCombinationResult {
  const damageMap: DamageMap = {};
  for (const [key, val] of Object.entries(physicalAndOther)) {
    if (val !== undefined && val > 0) {
      addDamage(damageMap, key as DamageType, val);
    }
  }

  const elementalOrder: ElementalOrderStep[] = [];
  const baseOrder: BaseElement[] = [];
  const baseTotals: Partial<Record<BaseElement, number>> = {};

  const ingestBase = (entry: ElementalContribution): void => {
    if (entry.value <= 0) {
      return;
    }
    elementalOrder.push({
      source: entry.source,
      damageType: entry.damageType,
      value: entry.value,
    });

    if (entry.standalone || !isBaseElement(entry.damageType)) {
      addDamage(damageMap, entry.damageType, entry.value);
      return;
    }

    if (baseTotals[entry.damageType] === undefined) {
      baseOrder.push(entry.damageType);
      baseTotals[entry.damageType] = 0;
    }
    baseTotals[entry.damageType] = (baseTotals[entry.damageType] ?? 0) + entry.value;
  };

  // 1. Mod slots in order 1 -> 8 (caller provides sorted contributions)
  for (const contrib of modContributions) {
    ingestBase(contrib);
  }

  // 2. Innate weapon single base elements (last)
  for (const contrib of innateBaseContributions) {
    ingestBase(contrib);
  }

  // 3. Valence base element (after innate weapon base elements)
  if (valenceBaseContribution) {
    ingestBase(valenceBaseContribution);
  }

  // 4. Combining elemental Warframe / Augment buffs (before pairing)
  for (const contrib of combiningBuffContributions) {
    ingestBase(contrib);
  }

  // 5. Pair up encountered base elements in first-seen priority order
  for (let i = 0; i < baseOrder.length; i += 2) {
    const first = baseOrder[i];
    const second = baseOrder[i + 1];
    if (!first) {
      continue;
    }
    if (second) {
      const combined = combineBaseElements(first, second);
      const total = (baseTotals[first] ?? 0) + (baseTotals[second] ?? 0);
      addDamage(damageMap, combined, total);
    } else {
      addDamage(damageMap, first, baseTotals[first] ?? 0);
    }
  }

  // 6. Add independent innate / standalone combined & non-combining elements
  for (const contrib of standaloneCombinedContributions) {
    if (contrib.value <= 0) {
      continue;
    }
    elementalOrder.push({
      source: contrib.source,
      damageType: contrib.damageType,
      value: contrib.value,
    });
    addDamage(damageMap, contrib.damageType, contrib.value);
  }

  return {
    damageMap,
    elementalOrder,
  };
}
