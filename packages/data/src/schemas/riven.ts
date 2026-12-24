import { z } from 'zod';
import { PolaritySchema, StatKeySchema } from './common.js';

/** Uniform Riven Disposition introduced in Update 44.1.3 (retired per-weapon dispositions). */
export const UNIFORM_RIVEN_DISPOSITION = 1.2;

export const RivenStatEntrySchema = z.object({
  stat: StatKeySchema,
  value: z.number(),
  isNegative: z.boolean().default(false),
  locked: z.boolean().optional(),
  isSpliced: z.boolean().optional(),
  splicedFrom: z.tuple([StatKeySchema, StatKeySchema]).optional(),
});
export type RivenStatEntry = z.infer<typeof RivenStatEntrySchema>;

export const RivenSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  weaponFamily: z.string().min(1),
  polarity: PolaritySchema.default('madurai'),
  rank: z.number().int().min(0).max(8).default(8),
  drain: z.number().int().min(10).max(18).default(18),
  masteryReq: z.number().int().min(8).max(16).default(8),
  rerolls: z.number().int().nonnegative().default(0),
  stats: z.array(RivenStatEntrySchema).min(2).max(4),
});
export type Riven = z.infer<typeof RivenSchema>;

export const RivenDispositionBoundsSchema = z.object({
  stat: StatKeySchema,
  min: z.number(),
  max: z.number(),
  isNegative: z.boolean(),
});
export type RivenDispositionBounds = z.infer<typeof RivenDispositionBoundsSchema>;
