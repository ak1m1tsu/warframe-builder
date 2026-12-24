import { z } from 'zod';
import { ArcaneSchema } from './arcane.js';
import { Damage30ConfigSchema } from './combat.js';
import { WarframeItemSchema, WeaponItemSchema } from './item.js';
import { ModSchema } from './mod.js';

export const BundleManifestSchema = z.object({
  version: z.string().min(1),
  generatedAt: z.string().min(1),
  publicExportIndexHash: z.string().optional(),
  wikiRevisionNote: z.string().optional(),
  counts: z.object({
    warframes: z.number().int().nonnegative(),
    weapons: z.number().int().nonnegative(),
    mods: z.number().int().nonnegative(),
    arcanes: z.number().int().nonnegative(),
  }),
  shards: z.record(
    z.string(),
    z.object({
      file: z.string().min(1),
      sha256: z.string().min(1),
    }),
  ),
});
export type BundleManifest = z.infer<typeof BundleManifestSchema>;

export const GameDataBundleSchema = z.object({
  manifest: BundleManifestSchema,
  warframes: z.array(WarframeItemSchema),
  weapons: z.array(WeaponItemSchema),
  mods: z.array(ModSchema),
  arcanes: z.array(ArcaneSchema),
  damage30: Damage30ConfigSchema,
});
export type GameDataBundle = z.infer<typeof GameDataBundleSchema>;

export const LocaleBundleSchema = z.object({
  locale: z.string().min(2),
  strings: z.record(z.string(), z.string()),
});
export type LocaleBundle = z.infer<typeof LocaleBundleSchema>;
