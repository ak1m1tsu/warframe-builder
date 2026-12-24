import type {
  Build,
  BuildWarning,
  Mod,
  StatModifier,
} from '@wf-builder/data';
import type { CapacityResult } from './capacity.js';

export interface SetBonusResult {
  setCounts: Record<string, number>;
  activeSetBonusModifiers: StatModifier[];
}

/**
 * Counts equipped mods per setId and collects active set bonus modifiers.
 * For each set, selects the tier at index `min(count, setBonuses.length) - 1`.
 */
export function computeSetBonuses(equippedMods: Mod[]): SetBonusResult {
  const setCounts: Record<string, number> = {};
  const seenIds = new Set<string>();
  const sampleModBySet: Record<string, Mod> = {};

  for (const mod of equippedMods) {
    if (!mod.setId) {
      continue;
    }
    // Count distinct mods in the set (duplicates don't stack set count)
    if (seenIds.has(mod.id)) {
      continue;
    }
    seenIds.add(mod.id);
    setCounts[mod.setId] = (setCounts[mod.setId] ?? 0) + 1;
    if (!sampleModBySet[mod.setId]) {
      sampleModBySet[mod.setId] = mod;
    }
  }

  const activeSetBonusModifiers: StatModifier[] = [];
  for (const [setId, count] of Object.entries(setCounts)) {
    const sampleMod = sampleModBySet[setId];
    if (!sampleMod?.setBonuses || sampleMod.setBonuses.length === 0 || count <= 0) {
      continue;
    }
    const tierIdx = Math.min(count, sampleMod.setBonuses.length) - 1;
    const bonusList = sampleMod.setBonuses[tierIdx];
    if (bonusList) {
      for (const modifier of bonusList) {
        activeSetBonusModifiers.push(modifier);
      }
    }
  }

  return {
    setCounts,
    activeSetBonusModifiers,
  };
}

/**
 * Umbral set scaling multiplier for Umbral Vitality / Fiber / Intensify.
 * - 1 equipped: 1.0x
 * - 2 equipped: 1.25x (Intensify) / 1.3x (Vitality/Fiber) -> general helper returns 1.25 / 1.75
 * - 3 equipped: 1.75x
 * Note: used by callers when a mod's own stat scales with Umbral set count.
 */
export function getUmbralSetMultiplier(umbralCount: number): number {
  if (umbralCount >= 3) {
    return 1.75;
  }
  if (umbralCount === 2) {
    return 1.25;
  }
  return 1.0;
}

/**
 * Validates build rules and produces structured warnings/errors:
 * - Unknown mod ID
 * - Duplicate mod equipped
 * - incompatibilityGroup conflict
 * - Aura / Stance / Exilus slot compatibility
 * - Over capacity error
 */
export function validateBuildRules(
  build: Build,
  modsById: Record<string, Mod>,
  capacity: CapacityResult,
): BuildWarning[] {
  const warnings: BuildWarning[] = [];
  const modIdSlots: Record<string, number[]> = {};
  const incompatGroupSlots: Record<string, { slotIndices: number[]; modNames: string[] }> = {};

  for (const slot of build.slots) {
    if (!slot.modId) {
      continue;
    }
    const mod = modsById[slot.modId];
    if (!mod) {
      warnings.push({
        code: 'UNKNOWN_MOD',
        severity: 'warning',
        messageKey: 'warnings.unknownMod',
        slotIndices: [slot.slotIndex],
        params: { modId: slot.modId },
      });
      continue;
    }

    // Duplicate tracking
    const existing = modIdSlots[mod.id] ?? [];
    existing.push(slot.slotIndex);
    modIdSlots[mod.id] = existing;

    // Incompatibility group tracking
    if (mod.incompatibilityGroup) {
      const group = incompatGroupSlots[mod.incompatibilityGroup] ?? {
        slotIndices: [],
        modNames: [],
      };
      group.slotIndices.push(slot.slotIndex);
      group.modNames.push(mod.name);
      incompatGroupSlots[mod.incompatibilityGroup] = group;
    }

    // Slot kind compatibility validation
    if (slot.kind === 'aura' && !mod.isAura) {
      warnings.push({
        code: 'INVALID_AURA_SLOT',
        severity: 'error',
        messageKey: 'warnings.invalidAuraSlot',
        slotIndices: [slot.slotIndex],
        params: { modName: mod.name },
      });
    } else if (slot.kind !== 'aura' && mod.isAura) {
      warnings.push({
        code: 'INVALID_AURA_SLOT',
        severity: 'error',
        messageKey: 'warnings.auraInNonAuraSlot',
        slotIndices: [slot.slotIndex],
        params: { modName: mod.name },
      });
    }

    if (slot.kind === 'stance' && !mod.isStance) {
      warnings.push({
        code: 'INVALID_STANCE_SLOT',
        severity: 'error',
        messageKey: 'warnings.invalidStanceSlot',
        slotIndices: [slot.slotIndex],
        params: { modName: mod.name },
      });
    } else if (slot.kind !== 'stance' && mod.isStance) {
      warnings.push({
        code: 'INVALID_STANCE_SLOT',
        severity: 'error',
        messageKey: 'warnings.stanceInNonStanceSlot',
        slotIndices: [slot.slotIndex],
        params: { modName: mod.name },
      });
    }

    if (slot.kind === 'exilus' && !mod.isExilus) {
      warnings.push({
        code: 'INVALID_EXILUS_SLOT',
        severity: 'error',
        messageKey: 'warnings.invalidExilusSlot',
        slotIndices: [slot.slotIndex],
        params: { modName: mod.name },
      });
    }
  }

  // Emit duplicate mod warnings
  for (const [modId, slotIndices] of Object.entries(modIdSlots)) {
    if (slotIndices.length > 1) {
      const mod = modsById[modId];
      warnings.push({
        code: 'DUPLICATE_MOD',
        severity: 'error',
        messageKey: 'warnings.duplicateMod',
        slotIndices,
        params: {
          modId,
          modName: mod?.name ?? modId,
          count: slotIndices.length,
        },
      });
    }
  }

  // Emit incompatibilityGroup conflict warnings
  for (const [group, entry] of Object.entries(incompatGroupSlots)) {
    if (entry.slotIndices.length > 1) {
      warnings.push({
        code: 'INCOMPATIBLE_MODS',
        severity: 'error',
        messageKey: 'warnings.incompatibleMods',
        slotIndices: entry.slotIndices,
        params: {
          group,
          mods: entry.modNames.join(', '),
        },
      });
    }
  }

  // Emit over-capacity error
  if (capacity.isOverCapacity) {
    warnings.push({
      code: 'OVER_CAPACITY',
      severity: 'error',
      messageKey: 'warnings.overCapacity',
      params: {
        used: capacity.used,
        max: capacity.max,
        excess: capacity.used - capacity.max,
        formaRequiredEstimate: capacity.formaRequiredEstimate,
      },
    });
  }

  return warnings;
}
