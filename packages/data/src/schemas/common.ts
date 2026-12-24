import { z } from 'zod';

export const PolaritySchema = z.enum([
  'madurai',
  'vazarin',
  'naramon',
  'zenurik',
  'unairu',
  'penjaga',
  'umbra',
  'omni',
  'aura',
  'none',
]);
export type Polarity = z.infer<typeof PolaritySchema>;

export const BaseElementSchema = z.enum(['heat', 'cold', 'electricity', 'toxin']);
export type BaseElement = z.infer<typeof BaseElementSchema>;

export const PhysicalDamageTypeSchema = z.enum(['impact', 'puncture', 'slash']);
export type PhysicalDamageType = z.infer<typeof PhysicalDamageTypeSchema>;

export const CombinedElementSchema = z.enum([
  'blast',
  'corrosive',
  'gas',
  'magnetic',
  'radiation',
  'viral',
]);
export type CombinedElement = z.infer<typeof CombinedElementSchema>;

export const DamageTypeSchema = z.enum([
  'impact',
  'puncture',
  'slash',
  'heat',
  'cold',
  'electricity',
  'toxin',
  'blast',
  'corrosive',
  'gas',
  'magnetic',
  'radiation',
  'viral',
  'void',
  'tau',
  'bind',
  'marrow',
  'rend',
  'true',
]);
export type DamageType = z.infer<typeof DamageTypeSchema>;

export const DamageMapSchema = z.record(DamageTypeSchema, z.number().nonnegative());
export type DamageMap = Partial<Record<DamageType, number>>;

export const ItemCategorySchema = z.enum([
  'warframe',
  'primary',
  'secondary',
  'melee',
  'exalted',
]);
export type ItemCategory = z.infer<typeof ItemCategorySchema>;

export const FactionSchema = z.enum([
  'grineer',
  'kuva_grineer',
  'corpus',
  'corpus_amalgam',
  'infested',
  'infested_deimos',
  'corrupted',
  'sentient',
  'narmer',
  'murmur',
  'scaldra',
  'techrot',
  'zariman',
]);
export type Faction = z.infer<typeof FactionSchema>;

export const StatKeySchema = z.enum([
  'damage',
  'directDamagePerStatus',
  'impact',
  'puncture',
  'slash',
  'heat',
  'cold',
  'electricity',
  'toxin',
  'blast',
  'corrosive',
  'gas',
  'magnetic',
  'radiation',
  'viral',
  'void',
  'tau',
  'bind',
  'marrow',
  'rend',
  'critChance',
  'critMultiplier',
  'statusChance',
  'statusDuration',
  'multishot',
  'fireRate',
  'attackSpeed',
  'reloadSpeed',
  'magazineCapacity',
  'ammoMaximum',
  'projectileSpeed',
  'punchThrough',
  'factionDamage',
  'factionGrineer',
  'factionCorpus',
  'factionInfested',
  'factionCorrupted',
  'factionMurmur',
  'factionScaldra',
  'factionTechrot',
  'factionSentient',
  'headshotMultiplier',
  'meleeRange',
  'heavyAttackEfficiency',
  'heavyWindUp',
  'comboDuration',
  'comboChance',
  'followThrough',
  'initialCombo',
  'damageToArmor',
  'health',
  'shield',
  'armor',
  'energy',
  'sprintSpeed',
  'abilityStrength',
  'abilityDuration',
  'abilityEfficiency',
  'abilityRange',
  'shieldRecharge',
  'shieldRechargeDelay',
  'shieldGateDuration',
  'damageReduction',
  'castingSpeed',
  'parkourVelocity',
  'weakpointDamage',
  'weakpointCritChance',
  'statusDamage',
  'ammoEfficiency',
  'heavyAttackDamage',
  'parryAngle',
  'slamDamage',
  'magazineReloadWhileHolstered',
  'weaponRecoil',
  'zoom',
  'additionalComboCount',
]);
export type StatKey = z.infer<typeof StatKeySchema>;

export const ModifierOperationSchema = z.enum([
  'additive',
  'multiplicative',
  'flat',
  'override',
  'conditional',
]);
export type ModifierOperation = z.infer<typeof ModifierOperationSchema>;

export const ModifierConditionSchema = z.enum([
  'always',
  'on_kill',
  'on_headshot',
  'on_status',
  'on_aim',
  'combo_multiplier',
  'galvanized_stack',
  'arcane_stack',
  'on_reload',
  'on_crit',
  'on_heavy_attack',
  'first_shot',
]);
export type ModifierCondition = z.infer<typeof ModifierConditionSchema>;

export const StatModifierSchema = z.object({
  stat: StatKeySchema,
  operation: ModifierOperationSchema.default('additive'),
  valuePerRank: z.number().optional(),
  valuesByRank: z.array(z.number()).optional(),
  baseValue: z.number().optional(),
  condition: ModifierConditionSchema.default('always'),
  maxStacks: z.number().int().positive().optional(),
  notes: z.string().optional(),
});
export type StatModifier = z.infer<typeof StatModifierSchema>;

export const GunCoPerAttackSchema = z.object({
  directScaling: z.enum(['additive', 'multiplicative', 'none']),
  radialAffected: z.boolean(),
});

export const GunCoBehaviorSchema = z.object({
  directScaling: z.enum(['additive', 'multiplicative', 'none']).default('additive'),
  radialAffected: z.boolean().default(false),
  perAttackOverrides: z.record(z.string(), GunCoPerAttackSchema).optional(),
  source: z.string().min(1),
});
export type GunCoBehavior = z.infer<typeof GunCoBehaviorSchema>;

export const OverrideMetaSchema = z.object({
  source: z.string().min(1),
  verifiedPatch: z.string().min(1),
  notes: z.string().optional(),
});
export type OverrideMeta = z.infer<typeof OverrideMetaSchema>;
