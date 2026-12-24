import { z } from 'zod';
import { DamageTypeSchema, PolaritySchema, StatModifierSchema } from './common.js';

export const StanceComboSchema = z.object({
  name: z.string().min(1),
  inputType: z.string().default('neutral'),
  hits: z
    .array(
      z.object({
        multiplier: z.number().positive(),
        forcedProcs: z.array(DamageTypeSchema).default([]),
        lifted: z.boolean().optional(),
        ragdoll: z.boolean().optional(),
      }),
    )
    .min(1),
});
export type StanceCombo = z.infer<typeof StanceComboSchema>;

export const ModRaritySchema = z.enum([
  'common',
  'uncommon',
  'rare',
  'legendary',
  'galvanized',
  'archon',
  'amalgam',
  'riven',
]);
export type ModRarity = z.infer<typeof ModRaritySchema>;

export const ModSchema = z.object({
  id: z.string().min(1),
  uniqueName: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  compatibleWeaponTypes: z.array(z.string()).default([]),
  exclusiveWeaponIds: z.array(z.string()).optional(),
  exclusiveWarframeIds: z.array(z.string()).optional(),
  polarity: PolaritySchema.default('none'),
  rarity: ModRaritySchema.default('common'),
  baseDrain: z.number().int(),
  maxRank: z.number().int().nonnegative(),
  isAura: z.boolean().default(false),
  isStance: z.boolean().default(false),
  isExilus: z.boolean().default(false),
  isUmbra: z.boolean().optional(),
  incompatibilityGroup: z.string().optional(),
  setId: z.string().optional(),
  setName: z.string().optional(),
  setBonuses: z.array(z.array(StatModifierSchema)).optional(),
  effects: z.array(StatModifierSchema).default([]),
  stanceCombos: z.array(StanceComboSchema).optional(),
  rawDescription: z.string().default(''),
  imagePath: z.string().optional(),
  i18nKey: z.string().min(1),
});
export type Mod = z.infer<typeof ModSchema>;
