import type {
  Build,
  BuildModSlot,
  CapacitySlotDrain,
  Item,
  Mod,
  Polarity,
  Riven,
} from '@wf-builder/data';

export type PolarityMatch = 'match' | 'mismatch' | 'neutral' | 'omni';

export interface CapacityResult {
  used: number;
  max: number;
  remaining: number;
  isOverCapacity: boolean;
  formaRequiredEstimate: number;
  slotDrains: CapacitySlotDrain[];
}

/**
 * Matches a slot polarity against a mod polarity using authentic Warframe rules:
 * - Unpolarized slot ('none') or unpolarized mod ('none') => 'neutral'
 * - Omni slot ('omni') matches ALL non-Umbra polarities ('omni'), mismatches 'umbra'
 * - Umbra slot ('umbra') matches 'umbra' ONLY ('match'), mismatches all other polarities
 * - Otherwise exact match => 'match', else 'mismatch'
 */
export function resolvePolarityMatch(
  slotPolarity: Polarity | undefined,
  modPolarity: Polarity | undefined,
): PolarityMatch {
  const sPol: Polarity = slotPolarity ?? 'none';
  const mPol: Polarity = modPolarity ?? 'none';

  if (sPol === 'none' || mPol === 'none') {
    return 'neutral';
  }

  if (sPol === 'omni') {
    return mPol === 'umbra' ? 'mismatch' : 'omni';
  }

  if (sPol === 'umbra') {
    return mPol === 'umbra' ? 'match' : 'mismatch';
  }

  if (mPol === 'omni') {
    return 'omni';
  }

  return sPol === mPol ? 'match' : 'mismatch';
}

export function getNativeSlotPolarity(item: Item, slot: BuildModSlot): Polarity {
  if (slot.kind === 'aura' || slot.kind === 'stance') {
    return item.auraOrStancePolarity ?? 'none';
  }
  if (slot.kind === 'exilus') {
    return item.exilusPolarity ?? 'none';
  }
  return item.polarities[slot.slotIndex] ?? 'none';
}

export function getSlotBasePolarity(item: Item, slot: BuildModSlot): Polarity {
  if (slot.polarityOverride !== undefined) {
    return slot.polarityOverride;
  }
  return getNativeSlotPolarity(item, slot);
}

/**
 * Counts the number of slots whose polarity has been overridden to a polarity
 * different from the item's native slot polarity (i.e. applied Forma).
 */
export function countAppliedForma(item: Item, build: Build): number {
  let count = 0;
  for (const slot of build.slots) {
    if (slot.polarityOverride === undefined) {
      continue;
    }
    if (slot.polarityOverride !== getNativeSlotPolarity(item, slot)) {
      count += 1;
    }
  }
  return count;
}

export function getEffectiveModRank(mod: Mod, requestedRank?: number): number {
  const raw = requestedRank ?? mod.maxRank;
  return Math.max(0, Math.min(mod.maxRank, Math.floor(raw)));
}

/**
 * Computes raw drain magnitude for a mod at a given rank.
 * Aura/Stance mods sometimes carry negative baseDrain in data exports;
 * we take the positive magnitude before applying bonus multipliers.
 */
export function getRawModDrain(mod: Mod, rank: number): number {
  const effectiveRank = getEffectiveModRank(mod, rank);
  if (mod.isAura || mod.isStance) {
    return Math.abs(mod.baseDrain) + effectiveRank;
  }
  return Math.max(0, mod.baseDrain + effectiveRank);
}

/**
 * Computes the capacity BONUS added by an Aura or Stance mod.
 * - Match / Omni: drain * 2
 * - Neutral: drain
 * - Mismatch: Math.round(drain * 0.8)
 */
export function computeAuraOrStanceBonus(
  rawDrain: number,
  match: PolarityMatch,
): number {
  if (match === 'match' || match === 'omni') {
    return rawDrain * 2;
  }
  if (match === 'mismatch') {
    return Math.round(rawDrain * 0.8);
  }
  return rawDrain;
}

/**
 * Computes the effective drain of a main/exilus mod.
 * - Match / Omni: Math.ceil(drain / 2)
 * - Neutral: drain
 * - Mismatch: Math.round(drain * 1.25)
 */
export function computeSlotEffectiveDrain(
  rawDrain: number,
  match: PolarityMatch,
): number {
  if (match === 'match' || match === 'omni') {
    return Math.ceil(rawDrain / 2);
  }
  if (match === 'mismatch') {
    return Math.round(rawDrain * 1.25);
  }
  return rawDrain;
}

/**
 * Calculates total capacity used/max/remaining, slot-by-slot drain breakdown,
 * and minimum Forma required estimate if over capacity.
 */
export function calculateCapacity(
  item: Item,
  build: Build,
  modsById: Record<string, Mod>,
  rivensById: Record<string, Riven> = {},
): CapacityResult {
  const clampedRank = Math.max(0, Math.min(item.maxRank, Math.floor(build.itemRank)));
  const baseMax = clampedRank * (build.hasReactorOrCatalyst ? 2 : 1);

  let auraOrStanceBonus = 0;
  let used = 0;
  const slotDrains: CapacitySlotDrain[] = [];
  const formaSavingsCandidates: number[] = [];

  const sortedSlots = [...build.slots].sort((a, b) => a.slotIndex - b.slotIndex);

  for (const slot of sortedSlots) {
    const slotPolarity = getSlotBasePolarity(item, slot);
    const mod = slot.modId ? modsById[slot.modId] : undefined;
    const riven = slot.rivenId ? rivensById[slot.rivenId] : undefined;

    if (!mod && !riven) {
      slotDrains.push({
        slotIndex: slot.slotIndex,
        kind: slot.kind,
        rawDrain: 0,
        effectiveDrain: 0,
        polarityMatch: 'neutral',
      });
      continue;
    }

    if (riven && !mod) {
      const match = resolvePolarityMatch(slotPolarity, riven.polarity);
      const rawDrain = Math.max(0, 10 + riven.rank);
      const effectiveDrain = computeSlotEffectiveDrain(rawDrain, match);
      used += effectiveDrain;

      slotDrains.push({
        slotIndex: slot.slotIndex,
        kind: slot.kind,
        rawDrain,
        effectiveDrain,
        polarityMatch: match,
      });

      if (riven.polarity !== 'none' && match !== 'match' && match !== 'omni') {
        const savings = effectiveDrain - Math.ceil(rawDrain / 2);
        if (savings > 0) {
          formaSavingsCandidates.push(savings);
        }
      }
      continue;
    }

    if (!mod) {
      continue;
    }

    const rank = getEffectiveModRank(mod, slot.modRank);
    const match = resolvePolarityMatch(slotPolarity, mod.polarity);
    const rawDrain = getRawModDrain(mod, rank);

    if (slot.kind === 'aura' || slot.kind === 'stance') {
      const bonus = computeAuraOrStanceBonus(rawDrain, match);
      auraOrStanceBonus += bonus;

      slotDrains.push({
        slotIndex: slot.slotIndex,
        kind: slot.kind,
        rawDrain,
        effectiveDrain: -bonus,
        polarityMatch: match,
      });

      if (mod.polarity !== 'none' && match !== 'match' && match !== 'omni') {
        const savings = rawDrain * 2 - bonus;
        if (savings > 0) {
          formaSavingsCandidates.push(savings);
        }
      }
    } else {
      const effectiveDrain = computeSlotEffectiveDrain(rawDrain, match);
      used += effectiveDrain;

      slotDrains.push({
        slotIndex: slot.slotIndex,
        kind: slot.kind,
        rawDrain,
        effectiveDrain,
        polarityMatch: match,
      });

      if (mod.polarity !== 'none' && match !== 'match' && match !== 'omni') {
        const savings = effectiveDrain - Math.ceil(rawDrain / 2);
        if (savings > 0) {
          formaSavingsCandidates.push(savings);
        }
      }
    }
  }

  const max = baseMax + auraOrStanceBonus;
  const remaining = max - used;
  const isOverCapacity = used > max;

  let formaRequiredEstimate = 0;
  if (isOverCapacity) {
    let deficit = used - max;
    formaSavingsCandidates.sort((a, b) => b - a);
    for (const savings of formaSavingsCandidates) {
      if (deficit <= 0) {
        break;
      }
      deficit -= savings;
      formaRequiredEstimate += 1;
    }
  }

  return {
    used,
    max,
    remaining,
    isOverCapacity,
    formaRequiredEstimate,
    slotDrains,
  };
}
