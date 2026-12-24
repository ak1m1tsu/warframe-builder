import type { Build, Mod, Riven } from '@wf-builder/data';
import { evaluateBuild } from '../evaluate.js';
import type { EvaluationContext } from '../types.js';

export interface RivenAlternativeEntry {
  modId: string;
  modName: string;
  dps: number;
  deltaVsRiven: number;
  deltaPercentVsRiven: number;
}

export interface RivenComparisonResult {
  rivenDps: number;
  bestNormalModId: string | null;
  bestNormalModName: string | null;
  bestNormalDps: number;
  deltaDps: number;
  deltaPercent: number;
  topAlternatives: RivenAlternativeEntry[];
}

/**
 * Compares a slotted Riven in `slotIndex` against all compatible non-duplicate
 * normal mods from `candidateMods`.
 *
 * `deltaDps = rivenDps - bestNormalDps` (positive means the Riven outperforms
 * the best available normal mod in that slot).
 */
export function evaluateRivenVsNormalMods(
  ctx: EvaluationContext,
  slotIndex: number,
  candidateMods: Mod[],
  riven: Riven,
): RivenComparisonResult {
  const { item, build, modsById, rivensById = {} } = ctx;

  // Build with the Riven placed into slotIndex
  const buildWithRiven: Build = {
    ...build,
    slots: build.slots.map((s) =>
      s.slotIndex === slotIndex
        ? { ...s, modId: undefined, modRank: undefined, rivenId: riven.id }
        : s,
    ),
  };

  const rivenEval = evaluateBuild({
    ...ctx,
    build: buildWithRiven,
    rivensById: { ...rivensById, [riven.id]: riven },
  });
  const rivenDps = rivenEval.weaponStats?.dps.totalEffectiveDps ?? 0;

  // Collect IDs and incompatibility groups already occupied in other slots
  const occupiedModIds = new Set<string>();
  const occupiedGroups = new Set<string>();
  const targetSlot = build.slots.find((s) => s.slotIndex === slotIndex);
  const targetKind = targetSlot?.kind ?? 'main';

  for (const s of build.slots) {
    if (s.slotIndex === slotIndex || !s.modId) {
      continue;
    }
    occupiedModIds.add(s.modId);
    const otherMod = modsById[s.modId];
    if (otherMod?.incompatibilityGroup) {
      occupiedGroups.add(otherMod.incompatibilityGroup);
    }
  }

  const compatibleCandidates = candidateMods.filter((mod) => {
    if (occupiedModIds.has(mod.id)) {
      return false;
    }
    if (mod.incompatibilityGroup && occupiedGroups.has(mod.incompatibilityGroup)) {
      return false;
    }
    if (targetKind === 'exilus' && !mod.isExilus) {
      return false;
    }
    if (targetKind === 'aura' && !mod.isAura) {
      return false;
    }
    if (targetKind === 'stance' && !mod.isStance) {
      return false;
    }
    if (targetKind === 'main' && (mod.isAura || mod.isStance)) {
      return false;
    }
    if (
      mod.exclusiveWeaponIds &&
      mod.exclusiveWeaponIds.length > 0 &&
      !mod.exclusiveWeaponIds.includes(item.id)
    ) {
      return false;
    }
    if (
      mod.compatibleWeaponTypes.length > 0 &&
      !mod.compatibleWeaponTypes.includes(item.category) &&
      !mod.compatibleWeaponTypes.includes(item.subCategory)
    ) {
      return false;
    }
    return true;
  });

  const alternatives: RivenAlternativeEntry[] = [];
  for (const candidate of compatibleCandidates) {
    const candidateBuild: Build = {
      ...build,
      slots: build.slots.map((s) =>
        s.slotIndex === slotIndex
          ? {
              ...s,
              modId: candidate.id,
              modRank: candidate.maxRank,
              rivenId: undefined,
            }
          : s,
      ),
    };
    const candEval = evaluateBuild({
      ...ctx,
      build: candidateBuild,
      modsById: { ...modsById, [candidate.id]: candidate },
    });
    const candDps = candEval.weaponStats?.dps.totalEffectiveDps ?? 0;
    const deltaVsRiven = rivenDps - candDps;
    const deltaPercentVsRiven = candDps > 0 ? (deltaVsRiven / candDps) * 100 : 0;

    alternatives.push({
      modId: candidate.id,
      modName: candidate.name,
      dps: candDps,
      deltaVsRiven,
      deltaPercentVsRiven,
    });
  }

  alternatives.sort((a, b) => b.dps - a.dps);
  const best = alternatives[0];
  const bestNormalModId = best?.modId ?? null;
  const bestNormalModName = best?.modName ?? null;
  const bestNormalDps = best?.dps ?? 0;
  const deltaDps = rivenDps - bestNormalDps;
  const deltaPercent = bestNormalDps > 0 ? (deltaDps / bestNormalDps) * 100 : 0;

  return {
    rivenDps,
    bestNormalModId,
    bestNormalModName,
    bestNormalDps,
    deltaDps,
    deltaPercent,
    topAlternatives: alternatives.slice(0, 5),
  };
}
