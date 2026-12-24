import { z } from 'zod';
import {
  DamageMapSchema,
  DamageTypeSchema,
  GunCoBehaviorSchema,
  PolaritySchema,
  StatModifierSchema,
} from './common.js';

export const WeaponAttackSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  modeGroup: z.enum(['normal', 'alt', 'incarnon', 'heavy', 'slam']).default('normal'),
  damage: DamageMapSchema,
  radialDamage: DamageMapSchema.optional(),
  radialRadius: z.number().nonnegative().optional(),
  radialFalloff: z.number().min(0).max(1).optional(),
  critChance: z.number().min(0),
  critMultiplier: z.number().positive(),
  statusChance: z.number().min(0),
  multishot: z.number().positive().default(1),
  fireRate: z.number().positive().default(1),
  chargeTime: z.number().nonnegative().optional(),
  magazineSize: z.number().int().positive().optional(),
  reloadTime: z.number().nonnegative().optional(),
  ammoMax: z.number().int().nonnegative().optional(),
  burstCount: z.number().int().positive().optional(),
  triggerType: z.string().default('auto'),
  forcedProcs: z.array(DamageTypeSchema).optional(),
  falloff: z
    .object({
      start: z.number().nonnegative(),
      end: z.number().nonnegative(),
      minReduction: z.number().min(0).max(1),
    })
    .optional(),
  melee: z
    .object({
      range: z.number().nonnegative(),
      followThrough: z.number().min(0).max(1),
      slamDamage: DamageMapSchema.optional(),
      heavyDamageMultiplier: z.number().positive().optional(),
      heavyWindUp: z.number().nonnegative().optional(),
      blockAngle: z.number().nonnegative().optional(),
    })
    .optional(),
});
export type WeaponAttack = z.infer<typeof WeaponAttackSchema>;

export const IncarnonEvolutionPerkSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  modifiers: z.array(StatModifierSchema).default([]),
});
export type IncarnonEvolutionPerk = z.infer<typeof IncarnonEvolutionPerkSchema>;

export const IncarnonEvolutionTierSchema = z.object({
  tier: z.number().int().min(1).max(4),
  perks: z.array(IncarnonEvolutionPerkSchema).min(1),
});
export type IncarnonEvolutionTier = z.infer<typeof IncarnonEvolutionTierSchema>;

export const IncarnonConfigSchema = z.object({
  evolutions: z.array(IncarnonEvolutionTierSchema),
  incarnonFormAttackIds: z.array(z.string()),
  chargeRequirement: z.number().positive().optional(),
});
export type IncarnonConfig = z.infer<typeof IncarnonConfigSchema>;

export const AbilityDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  slot: z.number().int().min(1).max(4),
  description: z.string().default(''),
  energyCost: z.number().nonnegative().default(25),
  drainPerSecond: z.number().nonnegative().optional(),
  isHelminth: z.boolean().default(false),
  baseStats: z.record(z.string(), z.number()).default({}),
  scaling: z
    .record(
      z.string(),
      z.enum(['strength', 'duration', 'efficiency', 'range', 'none']),
    )
    .default({}),
});
export type AbilityDefinition = z.infer<typeof AbilityDefinitionSchema>;

const BaseItemFields = {
  id: z.string().min(1),
  uniqueName: z.string().min(1),
  name: z.string().min(1),
  subCategory: z.string().min(1),
  masteryReq: z.number().int().nonnegative().default(0),
  maxRank: z.union([z.literal(30), z.literal(40)]).default(30),
  polarities: z.array(PolaritySchema).default([]),
  exilusPolarity: PolaritySchema.optional(),
  auraOrStancePolarity: PolaritySchema.optional(),
  arcaneSlots: z.number().int().nonnegative().default(1),
  imagePath: z.string().optional(),
  i18nKey: z.string().min(1),
  isPrime: z.boolean().optional(),
  isAdversary: z.boolean().optional(),
  disposition: z.number().min(0.5).max(1.55).optional(),
  rivenFamily: z.string().optional(),
  sourceRef: z
    .object({
      wikiTitle: z.string().optional(),
      publicExportPath: z.string().optional(),
    })
    .default({}),
};

export const WeaponItemSchema = z.object({
  ...BaseItemFields,
  category: z.enum(['primary', 'secondary', 'melee', 'exalted']),
  attacks: z.array(WeaponAttackSchema).min(1),
  gunCo: GunCoBehaviorSchema,
  incarnon: IncarnonConfigSchema.optional(),
  exaltedParentId: z.string().optional(),
  exaltedStrengthMode: z.enum(['multiplicative', 'additive_regulators']).optional(),
  modularConfig: z
    .object({
      kind: z.enum(['kitgun', 'zaw']),
      validPartIds: z.object({
        primary: z.array(z.string()),
        grip: z.array(z.string()),
        loaderOrLink: z.array(z.string()),
      }),
    })
    .optional(),
});
export type WeaponItem = z.infer<typeof WeaponItemSchema>;

export const WarframeStatsBlockSchema = z.object({
  health: z.number().positive(),
  shield: z.number().nonnegative(),
  armor: z.number().nonnegative(),
  energy: z.number().nonnegative(),
  sprintSpeed: z.number().positive(),
});
export type WarframeStatsBlock = z.infer<typeof WarframeStatsBlockSchema>;

export const WarframeItemSchema = z.object({
  ...BaseItemFields,
  category: z.literal('warframe'),
  baseStats: WarframeStatsBlockSchema,
  rank30Stats: WarframeStatsBlockSchema,
  passive: z.object({
    description: z.string().default(''),
    modifiers: z.array(StatModifierSchema).optional(),
  }),
  abilities: z.array(AbilityDefinitionSchema).default([]),
  exaltedWeaponIds: z.array(z.string()).optional(),
});
export type WarframeItem = z.infer<typeof WarframeItemSchema>;

export const ItemSchema = z.discriminatedUnion('category', [
  WarframeItemSchema,
  WeaponItemSchema,
]);
export type Item = z.infer<typeof ItemSchema>;
