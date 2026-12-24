import { z } from 'zod';
import { DamageMapSchema, OverrideMetaSchema, PolaritySchema } from './common.js';

export const ModularPartKindSchema = z.enum([
  'kitgun_chamber',
  'kitgun_grip',
  'kitgun_loader',
  'zaw_strike',
  'zaw_grip',
  'zaw_link',
]);
export type ModularPartKind = z.infer<typeof ModularPartKindSchema>;

export const ModularPartSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: ModularPartKindSchema,
  weaponKind: z.enum(['kitgun', 'zaw']),
  slotRole: z.enum(['primary', 'grip', 'loaderOrLink']),
  category: z.enum(['primary', 'secondary', 'melee']).optional(),
  subCategory: z.string().optional(),
  disposition: z.number().min(0.5).max(1.55).optional(),
  primaryDisposition: z.number().min(0.5).max(1.55).optional(),
  secondaryDisposition: z.number().min(0.5).max(1.55).optional(),
  damage: DamageMapSchema.optional(),
  damageDelta: z.number().optional(),
  critChance: z.number().optional(),
  critChanceDelta: z.number().optional(),
  critMultiplier: z.number().optional(),
  critMultiplierDelta: z.number().optional(),
  statusChance: z.number().optional(),
  statusChanceDelta: z.number().optional(),
  fireRate: z.number().optional(),
  fireRateDelta: z.number().optional(),
  attackSpeed: z.number().optional(),
  attackSpeedDelta: z.number().optional(),
  magazineSize: z.number().int().optional(),
  magazineDelta: z.number().int().optional(),
  reloadTime: z.number().optional(),
  reloadTimeDelta: z.number().optional(),
  range: z.number().optional(),
  triggerType: z.string().optional(),
  isTwoHanded: z.boolean().optional(),
  oneHandedSubCategory: z.string().optional(),
  twoHandedSubCategory: z.string().optional(),
  polarities: z.array(PolaritySchema).optional(),
  _meta: OverrideMetaSchema.optional(),
});
export type ModularPart = z.infer<typeof ModularPartSchema>;

export const ModularCatalogSchema = z.object({
  _meta: OverrideMetaSchema,
  kitgun: z.object({
    chambers: z.array(ModularPartSchema),
    grips: z.array(ModularPartSchema),
    loaders: z.array(ModularPartSchema),
  }),
  zaw: z.object({
    strikes: z.array(ModularPartSchema),
    grips: z.array(ModularPartSchema),
    links: z.array(ModularPartSchema),
  }),
});
export type ModularCatalog = z.infer<typeof ModularCatalogSchema>;
