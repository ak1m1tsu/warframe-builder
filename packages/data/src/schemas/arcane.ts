import { z } from 'zod';
import { StatModifierSchema } from './common.js';

export const ArcaneSlotTypeSchema = z.enum([
  'warframe',
  'primary',
  'secondary',
  'melee',
  'kitgun',
  'zaw',
]);
export type ArcaneSlotType = z.infer<typeof ArcaneSlotTypeSchema>;

export const ArcaneSchema = z.object({
  id: z.string().min(1),
  uniqueName: z.string().min(1),
  name: z.string().min(1),
  slotType: ArcaneSlotTypeSchema,
  maxRank: z.number().int().positive().default(5),
  rarity: z.enum(['common', 'uncommon', 'rare', 'legendary']).default('rare'),
  effects: z.array(StatModifierSchema).default([]),
  rawDescription: z.string().default(''),
  imagePath: z.string().optional(),
  i18nKey: z.string().min(1),
});
export type Arcane = z.infer<typeof ArcaneSchema>;
