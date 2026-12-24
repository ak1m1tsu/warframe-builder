import type { CalculationResult } from '@wf-builder/data';
import { evaluateWarframe } from './combat/warframe.js';
import { evaluateWeapon } from './combat/weapon.js';
import { DEFAULT_DAMAGE30_CONFIG } from './defaults.js';
import { calculateCapacity } from './modding/capacity.js';
import { validateBuildRules } from './modding/rules.js';
import type { EvaluationContext } from './types.js';

/**
 * Pure deterministic entry point for evaluating any Warframe or Weapon build.
 * Zero DOM, React, Dexie, or Tauri dependencies.
 */
export function evaluateBuild(ctx: EvaluationContext): CalculationResult {
  const {
    item,
    build,
    modsById,
    arcanesById = {},
    rivensById = {},
    enemy,
    damage30 = DEFAULT_DAMAGE30_CONFIG,
    extraExternalBuffs,
    phase2Catalog,
  } = ctx;

  const capacity = calculateCapacity(item, build, modsById, rivensById);
  const warnings = validateBuildRules(build, modsById, capacity);

  if (item.category === 'warframe') {
    const helminthAbilitiesById = phase2Catalog?.helminthAbilities
      ? Object.fromEntries(phase2Catalog.helminthAbilities.map((h) => [h.id, h]))
      : undefined;
    const archonShardBonusesById = phase2Catalog?.archonShards
      ? Object.fromEntries(phase2Catalog.archonShards.map((s) => [s.id, s]))
      : undefined;
    const warframeBuffsById = phase2Catalog?.warframeBuffs;

    const warframeStats = evaluateWarframe(
      item,
      build,
      modsById,
      arcanesById,
      extraExternalBuffs,
      phase2Catalog
        ? {
            helminthAbilitiesById,
            archonShardBonusesById,
            warframeBuffsById,
          }
        : undefined,
    );
    return {
      capacity,
      warnings,
      warframeStats,
    };
  }

  const weaponResult = evaluateWeapon(
    item,
    build,
    modsById,
    arcanesById,
    rivensById,
    enemy,
    damage30,
    extraExternalBuffs,
  );

  return {
    capacity,
    warnings: [...warnings, ...weaponResult.warnings],
    weaponStats: weaponResult.stats,
  };
}
