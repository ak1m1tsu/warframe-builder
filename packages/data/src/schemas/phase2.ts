import { z } from 'zod';
import { ArchonShardColorSchema } from './build.js';
import { OverrideMetaSchema, StatKeySchema } from './common.js';

export const ArchonShardStatKeySchema = z.union([
  StatKeySchema,
  z.enum([
    'corrosiveMaxStacks',
    'secondaryCritPerHeatKill',
    'primaryElectricity',
    'meleeCritDamageDoubleOver500Energy',
    'healthRegen',
    'startingEnergy',
    'healthOrbEffectiveness',
    'energyOrbEffectiveness',
    'equilibriumConversion',
    'blastShieldRegen',
    'blastHealthPerKill',
    'toxinStatusDamage',
    'toxinHealthRegen',
    'abilityDmgOnRadiation',
    'abilityDmgOnCorrosive',
    'abilityDmgOnElectricity',
  ]),
]);
export type ArchonShardStatKey = z.infer<typeof ArchonShardStatKeySchema>;

export const ArchonShardBonusSchema = z.object({
  id: z.string().min(1),
  color: ArchonShardColorSchema,
  label: z.string().min(1),
  stat: ArchonShardStatKeySchema,
  normalValue: z.number(),
  tauforgedValue: z.number(),
  unit: z.enum(['percent', 'flat', 'stacks']),
  scope: z.enum([
    'warframe',
    'primary',
    'secondary',
    'melee',
    'all_weapons',
    'enemy_debuff',
  ]),
  maxStacks: z.number().int().positive().optional(),
  notes: z.string().optional(),
});
export type ArchonShardBonus = z.infer<typeof ArchonShardBonusSchema>;

export const HelminthAbilitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sourceWarframe: z.string().min(1),
  energyCost: z.number().nonnegative(),
  description: z.string(),
  buffType: z.enum(['roar', 'nourish', 'eclipse', 'xata', 'other']).optional(),
  baseBuffValue: z.number().optional(),
  scalesWithStrength: z.boolean().default(true),
  diminished: z.boolean().default(false),
  _meta: OverrideMetaSchema,
});
export type HelminthAbility = z.infer<typeof HelminthAbilitySchema>;

export const RivenWeaponClassSchema = z.enum([
  'rifle',
  'shotgun',
  'pistol',
  'melee',
  'kitgun',
  'zaw',
]);
export type RivenWeaponClass = z.infer<typeof RivenWeaponClassSchema>;

export const RivenBaseStatTableSchema = z.object({
  _meta: OverrideMetaSchema,
  categoryMultipliers: z.record(
    RivenWeaponClassSchema,
    z.record(StatKeySchema, z.number()),
  ),
  comboMultipliers: z.object({
    '2+0': z.object({ pos: z.number() }),
    '2+1': z.object({ pos: z.number(), neg: z.number() }),
    '3+0': z.object({ pos: z.number() }),
    '3+1': z.object({ pos: z.number(), neg: z.number() }),
  }),
  rollVariance: z.object({
    min: z.number(),
    max: z.number(),
  }),
});
export type RivenBaseStatTable = z.infer<typeof RivenBaseStatTableSchema>;

export const WarframeBuffDefSchema = z.object({
  abilityName: z.string().min(1),
  buffType: z.enum(['roar', 'nourish', 'eclipse', 'vex_armor', 'xata', 'other']),
  baseValue: z.number(),
  scalesWithStrength: z.boolean(),
  helminthValue: z.number().optional(),
  sourceWarframe: z.string().optional(),
  augmentModName: z.string().optional(),
  elementMode: z.enum(['none', 'combining', 'standalone']).optional(),
  element: z.string().optional(),
  scope: z.enum(['all', 'primary', 'melee']).optional(),
  _meta: OverrideMetaSchema,
});
export type WarframeBuffDef = z.infer<typeof WarframeBuffDefSchema>;

export const Phase2CatalogSchema = z.object({
  _meta: OverrideMetaSchema,
  archonShards: z.array(ArchonShardBonusSchema),
  helminthAbilities: z.array(HelminthAbilitySchema),
  rivenBaseStats: RivenBaseStatTableSchema,
  warframeBuffs: z.record(z.string(), WarframeBuffDefSchema),
});
export type Phase2Catalog = z.infer<typeof Phase2CatalogSchema>;
