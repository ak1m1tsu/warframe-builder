export { evaluateBuild } from './evaluate.js';
export { evaluateDeltaPreview } from './combat/delta.js';
export { DEFAULT_DAMAGE30_CONFIG } from './defaults.js';
export type { EvaluationContext } from './types.js';

export {
  calculateCapacity,
  computeAuraOrStanceBonus,
  computeSlotEffectiveDrain,
  countAppliedForma,
  getEffectiveModRank,
  getNativeSlotPolarity,
  getRawModDrain,
  getSlotBasePolarity,
  resolvePolarityMatch,
} from './modding/capacity.js';
export type { CapacityResult, PolarityMatch } from './modding/capacity.js';

export {
  BASE_ELEMENTS,
  COMBINED_ELEMENTS,
  TAU_COMBINED_ELEMENTS,
  combineBaseElements,
  combineElements,
  combineTauWithPhysical,
  isBaseElement,
  isCombinedElement,
  isTauCombinedElement,
} from './modding/elements.js';
export type {
  ElementalCombinationResult,
  ElementalContribution,
} from './modding/elements.js';

export {
  computeSetBonuses,
  getUmbralSetMultiplier,
  validateBuildRules,
} from './modding/rules.js';
export type { SetBonusResult } from './modding/rules.js';

export {
  resolveConditionMultiplier,
  resolveModifierValue,
} from './modding/modifiers.js';

export {
  applyEnemyDefensesToDamage,
  computeCorrosiveStrip,
  computeEnemyArmorDr,
  computeMagneticMultiplier,
  computeViralMultiplier,
  computeWeightedFactionMultiplier,
  evaluateEnemyDefenses,
  getFactionDamageMultiplier,
} from './damage30/enemy.js';
export type { EnemyDefenseSummary } from './damage30/enemy.js';

export {
  MAX_AMMO_EFFICIENCY,
  collectIncarnonPerkModifiers,
  evaluateWeapon,
  selectActiveAttack,
} from './combat/weapon.js';
export type { WeaponEvalResult } from './combat/weapon.js';

export { evaluateWarframe } from './combat/warframe.js';

export {
  BLAST_DETONATION_MULTIPLIER,
  BLAST_FUSE_SECONDS,
  BLAST_MAX_STACKS_DETONATION_THRESHOLD,
  DOT_BASE_DURATION_SECONDS,
  DOT_BASE_TICKS,
  GAS_MAX_STACKS,
  computeDotSummary,
} from './status/dots.js';
export type { DotCalculationInput, DotSummaryResult } from './status/dots.js';

export { evaluateMeleeState, selectStanceCombo } from './melee/melee.js';
export type { MeleeCombatState } from './melee/melee.js';

export {
  DEFAULT_RIVEN_BASE_STAT_TABLE,
  UNIFORM_RIVEN_DISPOSITION,
  computeRivenBounds,
  validateRiven,
} from './riven/bounds.js';
export type {
  RivenComboKey,
  RivenValidationResult,
  RivenValidationViolation,
} from './riven/bounds.js';

export {
  SPLICING_RECIPES,
  applyRivenSplice,
  canToggleManualLock,
  countManualLocks,
  findAvailableSplices,
  findSpliceRecipeByPair,
  findSpliceRecipesForClass,
  isMeleeRivenClass,
} from './riven/splicing.js';
export type {
  AvailableSpliceOption,
  RivenSpliceRecipe,
  RivenSpliceScope,
} from './riven/splicing.js';

export { RIVEN_NAME_TOKENS, generateRivenName } from './riven/naming.js';
export type { RivenNameToken } from './riven/naming.js';

export { evaluateRivenVsNormalMods } from './riven/evaluator.js';
export type {
  RivenAlternativeEntry,
  RivenComparisonResult,
} from './riven/evaluator.js';

export { optimizePolaritiesForMinForma } from './optimizer/forma.js';
export type {
  FormaAssignment,
  FormaOptimizationResult,
  FormaOptimizerOptions,
} from './optimizer/forma.js';

export {
  aggregateArchonShards,
  evaluateLoadout,
  resolveHelminthAbilities,
} from './warframe/loadout.js';
export type {
  ArchonShardAggregate,
  LoadoutEvaluationInput,
  LoadoutEvaluationResult,
  WarframePhase2Options,
} from './warframe/loadout.js';

export {
  computeShieldGateDuration,
  evaluateEnergyEconomy,
  evaluateSurvivability,
  hasShieldReductionEffect,
  isCatalyzingShieldsMod,
} from './warframe/survivability.js';
export type {
  EnergyEconomyAbilityInput,
  EnergyEconomyInput,
  EnergyEconomyResult,
  ShieldGateOptions,
  SurvivabilityInput,
  SurvivabilityResult,
} from './warframe/survivability.js';

export { assembleKitgun, assembleZaw } from './modular/assemble.js';

export { handleWorkerRequest } from './worker/protocol.js';
export type {
  EngineWorkerRequest,
  EngineWorkerResponse,
} from './worker/protocol.js';

export {
  MARKET_PRICE_TTL_MS,
  WFM_ITEM_BASE_URL,
  getWfmItemUrl,
  isItemExplicitlyUntradeable,
  isPriceEntryStale,
  makeOwnershipKey,
  priceBuild,
  priceLoadout,
  resolveMarketSlug,
  resolveRankPrice,
} from './pricing/pricing.js';
export type {
  BuildPriceSummary,
  CachedPriceEntry,
  LoadoutBuildPriceBreakdown,
  LoadoutPriceSummary,
  MarketItemKind,
  MarketSlugMap,
  PriceSnapshot,
  PriceSnapshotEntry,
  PriceStatus,
  PricedLineItem,
  PricedLineItemRole,
  PriceBuildInput,
  PriceLoadoutInput,
} from './pricing/pricing.js';
