import { z } from 'zod';
import {
  DamageMapSchema,
  DamageTypeSchema,
  FactionSchema,
  OverrideMetaSchema,
} from './common.js';

export const EnemyDebuffsSchema = z.object({
  viralStacks: z.number().int().min(0).max(10).default(0),
  corrosiveStacks: z.number().int().min(0).max(14).default(0),
  heatProcActive: z.boolean().default(false),
  magneticStacks: z.number().int().min(0).max(10).default(0),
  punctureStacks: z.number().int().min(0).max(5).default(0),
  coldStacks: z.number().int().min(0).max(10).default(0),
  armorStripPercent: z.number().min(0).max(100).default(0),
});
export type EnemyDebuffs = z.infer<typeof EnemyDebuffsSchema>;

export const EnemyTargetSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  faction: FactionSchema,
  level: z.number().int().min(1).max(9999).default(150),
  isSteelPath: z.boolean().default(true),
  baseHealth: z.number().positive(),
  baseShield: z.number().nonnegative().default(0),
  baseArmor: z.number().nonnegative().default(0),
  overguard: z.number().nonnegative().optional(),
  customArmor: z.number().nonnegative().optional(),
  debuffs: EnemyDebuffsSchema.default({}),
});
export type EnemyTarget = z.infer<typeof EnemyTargetSchema>;

export const DamageReductionSourceSchema = z.object({
  name: z.string().min(1),
  value: z.number().min(0).max(1),
  appliesTo: z.enum(['all', 'health', 'shield']).default('all'),
});
export type DamageReductionSource = z.infer<typeof DamageReductionSourceSchema>;

export const CombiningElementalBuffsSchema = z.object({
  heat: z.number().optional(),
  cold: z.number().optional(),
  electricity: z.number().optional(),
});
export type CombiningElementalBuffs = z.infer<typeof CombiningElementalBuffsSchema>;

export const StandaloneElementalBuffsSchema = z.object({
  heat: z.number().optional(),
  cold: z.number().optional(),
  viral: z.number().optional(),
  toxin: z.number().optional(),
  void: z.number().optional(),
  corrosive: z.number().optional(),
  radiation: z.number().optional(),
  blast: z.number().optional(),
});
export type StandaloneElementalBuffs = z.infer<typeof StandaloneElementalBuffsSchema>;

export const ThermalTransferElementSchema = z.enum(['cold', 'heat', 'blast']);
export type ThermalTransferElement = z.infer<typeof ThermalTransferElementSchema>;

export const ExternalBuffParamsSchema = z.object({
  /** Ability Strength percentage (e.g. 100 = 100% Strength) for standalone preset buffs. */
  abilityStrengthPercent: z.number().min(10).max(1000).optional(),
  /** Enabled preset buff IDs from BUFF_REGISTRY on standalone weapon builds. */
  activePresetIds: z.array(z.string()).optional(),
  /** Preset buff IDs toggled into their diminished Helminth version. */
  helminthPresetIds: z.array(z.string()).optional(),
  /** Selected element for Gauss's Thermal Transfer augment. */
  thermalTransferElement: ThermalTransferElementSchema.optional(),
  /** Enemies hit for Excalibur's Furious Javelin augment (default 5). */
  furiousJavelinEnemies: z.number().int().min(0).max(100).optional(),
  /** Meters traveled for Wisp's Critical Surge augment (default 25, bonus capped at 250%). */
  criticalSurgeMeters: z.number().min(0).max(200).optional(),
});
export type ExternalBuffParams = z.infer<typeof ExternalBuffParamsSchema>;

export const ExternalBuffsSchema = z.object({
  roarPercent: z.number().optional(),
  nourishViralPercent: z.number().optional(),
  eclipsePercent: z.number().optional(),
  flatCritChance: z.number().optional(),
  additiveCritChance: z.number().optional(),
  critDamageAdditive: z.number().optional(),
  baseDamagePercent: z.number().optional(),
  fireRatePercent: z.number().optional(),
  reloadSpeedPercent: z.number().optional(),
  multishotPercent: z.number().optional(),
  statusChancePercent: z.number().optional(),
  toxinStatusDamagePercent: z.number().optional(),
  abilityStrengthFlat: z.number().optional(),
  combiningElementalBuffs: CombiningElementalBuffsSchema.optional(),
  standaloneElementalBuffs: StandaloneElementalBuffsSchema.optional(),
  params: ExternalBuffParamsSchema.optional(),
  damageReductionSources: z.array(DamageReductionSourceSchema).optional(),
});
export type ExternalBuffs = z.infer<typeof ExternalBuffsSchema>;

export const CapacitySlotDrainSchema = z.object({
  slotIndex: z.number().int(),
  kind: z.string(),
  rawDrain: z.number(),
  effectiveDrain: z.number(),
  polarityMatch: z.enum(['match', 'mismatch', 'neutral', 'omni']),
});
export type CapacitySlotDrain = z.infer<typeof CapacitySlotDrainSchema>;

export const BuildWarningSchema = z.object({
  code: z.string(),
  severity: z.enum(['error', 'warning', 'info']),
  messageKey: z.string(),
  slotIndices: z.array(z.number().int()).optional(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});
export type BuildWarning = z.infer<typeof BuildWarningSchema>;

export const ElementalOrderStepSchema = z.object({
  source: z.string(),
  damageType: DamageTypeSchema,
  value: z.number().nonnegative(),
});
export type ElementalOrderStep = z.infer<typeof ElementalOrderStepSchema>;

export const WeaponCalculationResultSchema = z.object({
  activeAttackId: z.string(),
  elementalOrder: z.array(ElementalOrderStepSchema),
  damageBreakdown: z.object({
    direct: DamageMapSchema,
    radial: DamageMapSchema.optional(),
    totalPerProjectile: z.number(),
    totalPerShot: z.number(),
  }),
  critChance: z.number(),
  critTierAverage: z.number(),
  critMultiplier: z.number(),
  effectiveCritMultiplier: z.number(),
  statusChancePerProjectile: z.number(),
  statusPerShot: z.number(),
  statusProcsPerSecond: z.number(),
  statusWeighting: DamageMapSchema,
  multishot: z.number(),
  fireRate: z.number(),
  magazineSize: z.number().optional(),
  reloadTime: z.number().optional(),
  ammoEfficiency: z.number().optional(),
  ammoEfficiencyCapped: z.boolean().optional(),
  gunCoApplied: z.object({
    mode: z.enum(['additive', 'multiplicative', 'none']),
    directBonus: z.number(),
    radialBonus: z.number(),
  }),
  dps: z.object({
    rawBurstDps: z.number(),
    rawSustainedDps: z.number(),
    directBurstDps: z.number(),
    radialBurstDps: z.number(),
    enemyAdjustedBurstDps: z.number(),
    enemyAdjustedSustainedDps: z.number(),
    dotDpsBreakdown: DamageMapSchema.optional(),
    totalEffectiveDps: z.number(),
    timeToKillSeconds: z.number().optional(),
  }),
  enemySummary: z.object({
    effectiveArmor: z.number(),
    armorDrPercent: z.number(),
    factionDamageMultiplier: z.number(),
    viralMultiplier: z.number(),
    magneticMultiplier: z.number(),
  }),
  meleeSummary: z
    .object({
      comboMultiplier: z.number(),
      bloodRushBonus: z.number(),
      weepingWoundsBonus: z.number(),
      heavyAttackMultiplier: z.number().optional(),
      isHeavyAttack: z.boolean(),
      isTennokai: z.boolean(),
      stanceMultiplier: z.number(),
      followThrough: z.number(),
    })
    .optional(),
  dotSummary: z
    .object({
      totalDotDps: z.number(),
      byType: DamageMapSchema,
      procsPerSecondByType: DamageMapSchema,
      slashBypassesArmor: z.boolean(),
      factionDoubleDipMultiplier: z.number(),
    })
    .optional(),
});
export type WeaponCalculationResult = z.infer<typeof WeaponCalculationResultSchema>;

export const WarframeAbilityResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  energyCost: z.number(),
  drainPerSecond: z.number().optional(),
  scaledValues: z.record(z.string(), z.number()),
});

export const WarframeCalculationResultSchema = z.object({
  health: z.number(),
  shield: z.number(),
  armor: z.number(),
  energy: z.number(),
  sprintSpeed: z.number(),
  abilityStats: z.object({
    strength: z.number(),
    duration: z.number(),
    efficiency: z.number(),
    range: z.number(),
  }),
  abilities: z.array(WarframeAbilityResultSchema),
  survivability: z
    .object({
      armorDrPercent: z.number(),
      totalDrPercent: z.number(),
      healthEhp: z.number(),
      shieldEhp: z.number(),
      totalEhp: z.number(),
      shieldGateDurationSeconds: z.number(),
      fullShieldGateCapSeconds: z.number(),
      adaptationAverageDrPercent: z.number(),
      catalyzingShieldsActive: z.boolean().optional(),
      shieldRechargePerSec: z.number().optional(),
      shieldRechargeDelaySec: z.number().optional(),
      shieldInnateDrPercent: z.number().optional(),
      drBreakdown: z
        .array(
          z.object({
            name: z.string(),
            drPercent: z.number(),
            appliesTo: z.enum(['all', 'health', 'shield']),
          }),
        )
        .optional(),
    })
    .optional(),
  energyEconomy: z
    .object({
      maxEnergy: z.number(),
      passiveRegenPerSec: z.number(),
      effectiveOrbGain: z.number(),
      equilibriumConversion: z.number(),
      averageAbilityCost: z.number(),
      sustainableDrainPerSec: z.number(),
      castsFromFullEnergy: z.number(),
      notes: z.array(z.string()),
    })
    .optional(),
  derivedWeaponBuffs: ExternalBuffsSchema.optional(),
  castingSpeed: z.number().optional(),
  parkourVelocity: z.number().optional(),
  healthRegenPerSec: z.number().optional(),
  startingEnergyPercent: z.number().optional(),
  healthOrbEffectiveness: z.number().optional(),
  energyOrbEffectiveness: z.number().optional(),
  blastShieldRegen: z.number().optional(),
  toxinHealthRegen: z.number().optional(),
  abilityDmgOnRadiation: z.number().optional(),
  abilityDmgOnCorrosive: z.number().optional(),
  abilityDmgOnElectricity: z.number().optional(),
  corrosiveMaxStacksBonus: z.number().optional(),
});
export type WarframeCalculationResult = z.infer<typeof WarframeCalculationResultSchema>;

export const DeltaPreviewSchema = z.object({
  dpsDelta: z.number(),
  dpsDeltaPercent: z.number(),
  statusPerSecDelta: z.number(),
  ehpDelta: z.number(),
  capacityDelta: z.number(),
});
export type DeltaPreview = z.infer<typeof DeltaPreviewSchema>;

export const CalculationResultSchema = z.object({
  capacity: z.object({
    used: z.number(),
    max: z.number(),
    remaining: z.number(),
    isOverCapacity: z.boolean(),
    formaRequiredEstimate: z.number(),
    slotDrains: z.array(CapacitySlotDrainSchema),
  }),
  warnings: z.array(BuildWarningSchema),
  weaponStats: WeaponCalculationResultSchema.optional(),
  warframeStats: WarframeCalculationResultSchema.optional(),
  deltaPreview: DeltaPreviewSchema.optional(),
});
export type CalculationResult = z.infer<typeof CalculationResultSchema>;

export const Damage30FactionModifierSchema = z.object({
  multipliers: z.record(DamageTypeSchema, z.number()),
});
export type Damage30FactionModifier = z.infer<typeof Damage30FactionModifierSchema>;

export const Damage30ConfigSchema = z.object({
  _meta: OverrideMetaSchema,
  armorCap: z.number().positive(),
  maxArmorDr: z.number().min(0).max(1),
  armorCurveExponent: z.number().positive(),
  corrosiveBaseStrip: z.number().min(0).max(1),
  corrosivePerStackStrip: z.number().min(0).max(1),
  corrosiveMaxStacksDefault: z.number().int().positive(),
  heatArmorStrip: z.number().min(0).max(1),
  viralBaseBonus: z.number().nonnegative(),
  viralPerStackBonus: z.number().nonnegative(),
  magneticBaseBonus: z.number().nonnegative(),
  magneticPerStackBonus: z.number().nonnegative(),
  factions: z.record(FactionSchema, Damage30FactionModifierSchema),
});
export type Damage30Config = z.infer<typeof Damage30ConfigSchema>;
