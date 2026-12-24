import type {
  Build,
  BuildModSlot,
  Item,
  Mod,
  Polarity,
  Riven,
} from '@wf-builder/data';
import {
  calculateCapacity,
  computeSlotEffectiveDrain,
  getEffectiveModRank,
  getRawModDrain,
  getSlotBasePolarity,
  resolvePolarityMatch,
} from '../modding/capacity.js';

export interface FormaOptimizerOptions {
  allowUmbraForma?: boolean;
  allowOmniForma?: boolean;
  maxCapacityOverride?: number;
}

export interface FormaAssignment {
  slotIndex: number;
  fromPolarity: Polarity;
  toPolarity: Polarity;
  formaType: 'standard' | 'umbra' | 'omni';
  drainBefore: number;
  drainAfter: number;
}

export interface FormaOptimizationResult {
  feasible: boolean;
  formaCount: number;
  standardFormaCount: number;
  umbraFormaCount: number;
  omniFormaCount: number;
  capacityBefore: number;
  capacityAfter: number;
  maxCapacity: number;
  assignments: FormaAssignment[];
  optimizedSlots: BuildModSlot[];
}

interface CandidateSlot {
  slotIndex: number;
  fromPolarity: Polarity;
  toPolarity: Polarity;
  formaType: 'standard' | 'umbra' | 'omni';
  drainBefore: number;
  drainAfter: number;
  savings: number;
  /** Preference penalty for tie-breaking: standard (0) < omni (1) < umbra (2). */
  typePenalty: number;
}

/**
 * Exact branch-and-bound solver over main slots (0..7) + Exilus (8) that
 * finds the polarity override assignment minimizing additional Forma count
 * (tie-breaking by lowest total capacity used, then preferring standard Forma
 * over Omni/Umbra Forma) so that `used <= max`.
 *
 * Never wastes Umbra Forma when standard Forma suffices.
 */
export function optimizePolaritiesForMinForma(
  item: Item,
  build: Build,
  modsById: Record<string, Mod>,
  rivensById: Record<string, Riven> = {},
  options: FormaOptimizerOptions = {},
): FormaOptimizationResult {
  const {
    allowUmbraForma = false,
    allowOmniForma = false,
    maxCapacityOverride,
  } = options;

  const currentCap = calculateCapacity(item, build, modsById, rivensById);
  const maxCapacity = maxCapacityOverride ?? currentCap.max;
  const capacityBefore = currentCap.used;

  // Already fits within capacity: 0 Forma needed
  if (capacityBefore <= maxCapacity) {
    return {
      feasible: true,
      formaCount: 0,
      standardFormaCount: 0,
      umbraFormaCount: 0,
      omniFormaCount: 0,
      capacityBefore,
      capacityAfter: capacityBefore,
      maxCapacity,
      assignments: [],
      optimizedSlots: build.slots.map((s) => ({ ...s })),
    };
  }

  // Gather main (0..7) and exilus (8) slots where polarizing can actually reduce drain
  const candidates: CandidateSlot[] = [];

  for (const slot of build.slots) {
    if (
      slot.kind === 'aura' ||
      slot.kind === 'stance' ||
      slot.slotIndex < 0 ||
      slot.slotIndex > 8
    ) {
      continue;
    }

    const fromPolarity = getSlotBasePolarity(item, slot);
    const mod = slot.modId ? modsById[slot.modId] : undefined;
    const riven = slot.rivenId ? rivensById[slot.rivenId] : undefined;

    let modPolarity: Polarity = 'none';
    let rawDrain = 0;

    if (mod) {
      const rank = getEffectiveModRank(mod, slot.modRank);
      modPolarity = mod.polarity;
      rawDrain = getRawModDrain(mod, rank);
    } else if (riven) {
      modPolarity = riven.polarity;
      rawDrain = Math.max(0, 10 + riven.rank);
    } else {
      continue;
    }

    if (modPolarity === 'none') {
      continue;
    }

    const currentMatch = resolvePolarityMatch(fromPolarity, modPolarity);
    if (currentMatch === 'match' || currentMatch === 'omni') {
      continue;
    }

    const drainBefore = computeSlotEffectiveDrain(rawDrain, currentMatch);
    const drainAfter = computeSlotEffectiveDrain(rawDrain, 'match');
    const savings = drainBefore - drainAfter;
    if (savings <= 0) {
      continue;
    }

    if (modPolarity === 'umbra') {
      if (!allowUmbraForma) {
        continue;
      }
      candidates.push({
        slotIndex: slot.slotIndex,
        fromPolarity,
        toPolarity: 'umbra',
        formaType: 'umbra',
        drainBefore,
        drainAfter,
        savings,
        typePenalty: 2,
      });
    } else {
      // Always prefer standard Forma; Omni is only offered if standard isn't applicable
      // (here modPolarity is already a specific non-Umbra polarity, so standard always suffices
      //  with identical single-slot savings, and Omni would only be used as a fallback if requested).
      const useOmni = allowOmniForma && fromPolarity === 'omni';
      if (useOmni) {
        continue;
      }
      candidates.push({
        slotIndex: slot.slotIndex,
        fromPolarity,
        toPolarity: modPolarity,
        formaType: 'standard',
        drainBefore,
        drainAfter,
        savings,
        typePenalty: 0,
      });
    }
  }

  // Sort by savings descending for aggressive pruning & fast incumbent discovery
  candidates.sort((a, b) => {
    if (b.savings !== a.savings) {
      return b.savings - a.savings;
    }
    return a.typePenalty - b.typePenalty;
  });

  // Precompute suffix sums of maximum achievable savings
  const n = candidates.length;
  const suffixSavings = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    suffixSavings[i] = suffixSavings[i + 1]! + candidates[i]!.savings;
  }

  const targetSavings = capacityBefore - maxCapacity;

  // Lower bound on number of remaining slots needed to cover `needed` savings
  // (since candidates are sorted by savings descending, a greedy prefix is exact).
  const minSlotsNeeded = (startIdx: number, needed: number): number => {
    if (needed <= 0) {
      return 0;
    }
    let acc = 0;
    let count = 0;
    for (let i = startIdx; i < n; i++) {
      acc += candidates[i]!.savings;
      count += 1;
      if (acc >= needed) {
        return count;
      }
    }
    return Infinity;
  };

  let bestFeasible = false;
  let bestForma = Infinity;
  let bestUsed = Infinity;
  let bestPenalty = Infinity;
  let bestPicked: CandidateSlot[] = [];

  // Fallback tracking if no solution fits within maxCapacity
  let fallbackUsed = capacityBefore;
  let fallbackForma = 0;
  let fallbackPicked: CandidateSlot[] = [];

  const currentPicked: CandidateSlot[] = [];

  const dfs = (
    idx: number,
    savedSoFar: number,
    formaSoFar: number,
    penaltySoFar: number,
  ): void => {
    const remainingNeeded = targetSavings - savedSoFar;
    const usedSoFar = capacityBefore - savedSoFar;

    if (remainingNeeded <= 0) {
      const isBetter =
        !bestFeasible ||
        formaSoFar < bestForma ||
        (formaSoFar === bestForma && usedSoFar < bestUsed) ||
        (formaSoFar === bestForma &&
          usedSoFar === bestUsed &&
          penaltySoFar < bestPenalty);

      if (isBetter) {
        bestFeasible = true;
        bestForma = formaSoFar;
        bestUsed = usedSoFar;
        bestPenalty = penaltySoFar;
        bestPicked = [...currentPicked];
      }

      // If we already hit bestForma, no point adding more Forma;
      // otherwise we could still check if skipping lowers nothing (we only add Forma on branch 1).
      return;
    }

    if (idx >= n) {
      if (!bestFeasible && usedSoFar < fallbackUsed) {
        fallbackUsed = usedSoFar;
        fallbackForma = formaSoFar;
        fallbackPicked = [...currentPicked];
      }
      return;
    }

    // Feasibility prune: even taking every remaining candidate cannot meet targetSavings
    if (savedSoFar + suffixSavings[idx]! < targetSavings) {
      if (!bestFeasible) {
        const totalPotentialSaved = savedSoFar + suffixSavings[idx]!;
        const potentialUsed = capacityBefore - totalPotentialSaved;
        if (potentialUsed < fallbackUsed) {
          fallbackUsed = potentialUsed;
          fallbackForma = formaSoFar + (n - idx);
          fallbackPicked = [...currentPicked, ...candidates.slice(idx)];
        }
      }
      return;
    }

    // Optimality prune: lower bound on Forma count exceeds current incumbent
    if (bestFeasible) {
      const lb = minSlotsNeeded(idx, remainingNeeded);
      if (formaSoFar + lb > bestForma) {
        return;
      }
    }

    const cand = candidates[idx]!;

    // Branch 1: apply Forma to this slot (explore first to find tight bound fast)
    currentPicked.push(cand);
    dfs(
      idx + 1,
      savedSoFar + cand.savings,
      formaSoFar + 1,
      penaltySoFar + cand.typePenalty,
    );
    currentPicked.pop();

    // Branch 2: skip this slot
    dfs(idx + 1, savedSoFar, formaSoFar, penaltySoFar);
  };

  dfs(0, 0, 0, 0);

  const chosen = bestFeasible ? bestPicked : fallbackPicked;
  const capacityAfter = bestFeasible ? bestUsed : fallbackUsed;
  const formaCount = bestFeasible ? bestForma : fallbackForma;

  const assignments: FormaAssignment[] = chosen.map((c) => ({
    slotIndex: c.slotIndex,
    fromPolarity: c.fromPolarity,
    toPolarity: c.toPolarity,
    formaType: c.formaType,
    drainBefore: c.drainBefore,
    drainAfter: c.drainAfter,
  }));

  const overrideBySlot = new Map<number, Polarity>();
  let standardFormaCount = 0;
  let umbraFormaCount = 0;
  let omniFormaCount = 0;

  for (const a of assignments) {
    overrideBySlot.set(a.slotIndex, a.toPolarity);
    if (a.formaType === 'standard') {
      standardFormaCount += 1;
    } else if (a.formaType === 'umbra') {
      umbraFormaCount += 1;
    } else {
      omniFormaCount += 1;
    }
  }

  const optimizedSlots: BuildModSlot[] = build.slots.map((slot) => {
    const ov = overrideBySlot.get(slot.slotIndex);
    if (ov !== undefined) {
      return { ...slot, polarityOverride: ov };
    }
    return { ...slot };
  });

  return {
    feasible: bestFeasible,
    formaCount,
    standardFormaCount,
    umbraFormaCount,
    omniFormaCount,
    capacityBefore,
    capacityAfter,
    maxCapacity,
    assignments,
    optimizedSlots,
  };
}
