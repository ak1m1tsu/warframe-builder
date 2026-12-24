import { z } from 'zod';
import { BaseElementSchema, ItemCategorySchema, PolaritySchema } from './common.js';
import { ExternalBuffsSchema } from './combat.js';

export const BuildSlotKindSchema = z.enum(['main', 'exilus', 'aura', 'stance']);
export type BuildSlotKind = z.infer<typeof BuildSlotKindSchema>;

export const BuildModSlotSchema = z.object({
  slotIndex: z.number().int().min(0).max(9),
  kind: BuildSlotKindSchema,
  polarityOverride: PolaritySchema.optional(),
  modId: z.string().optional(),
  rivenId: z.string().optional(),
  modRank: z.number().int().nonnegative().optional(),
  activeStacks: z.number().int().nonnegative().optional(),
});
export type BuildModSlot = z.infer<typeof BuildModSlotSchema>;

export const BuildArcaneSlotSchema = z.object({
  slotIndex: z.number().int().min(0).max(2),
  arcaneId: z.string().optional(),
  rank: z.number().int().nonnegative().default(5),
  activeStacks: z.number().int().nonnegative().optional(),
});
export type BuildArcaneSlot = z.infer<typeof BuildArcaneSlotSchema>;

export const ValenceElementSchema = z.union([
  BaseElementSchema,
  z.enum(['impact', 'magnetic', 'radiation']),
]);
export type ValenceElement = z.infer<typeof ValenceElementSchema>;

export const ValenceConfigSchema = z.object({
  element: ValenceElementSchema,
  bonusPercent: z.number().min(25).max(60),
});
export type ValenceConfig = z.infer<typeof ValenceConfigSchema>;

export const IncarnonChoicesSchema = z.object({
  tier1: z.number().int().min(0).optional(),
  tier2: z.number().int().min(0).optional(),
  tier3: z.number().int().min(0).optional(),
  tier4: z.number().int().min(0).optional(),
  activeForm: z.enum(['normal', 'incarnon']).default('normal'),
});
export type IncarnonChoices = z.infer<typeof IncarnonChoicesSchema>;

export const ConditionalSettingsSchema = z.object({
  activeStatusCount: z.number().int().min(0).max(20).default(0),
  /** @deprecated Legacy global stack count; migrated to per-slot `activeStacks` on load. */
  galvanizedStacks: z.number().int().min(0).max(5).optional(),
  meleeComboMultiplier: z.number().min(1).max(12).default(1),
  headshotRate: z.number().min(0).max(1).default(0),
  includeConditionalMods: z.boolean().default(true),
  activeArcaneStacks: z.boolean().default(true),
  isTennokai: z.boolean().optional(),
});
export type ConditionalSettings = z.infer<typeof ConditionalSettingsSchema>;

export const HelminthConfigSchema = z.object({
  replacedSlot: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  abilityId: z.string().min(1),
});
export type HelminthConfig = z.infer<typeof HelminthConfigSchema>;

export const ArchonShardColorSchema = z.enum([
  'crimson',
  'amber',
  'azure',
  'topaz',
  'emerald',
  'violet',
]);
export type ArchonShardColor = z.infer<typeof ArchonShardColorSchema>;

export const ArchonShardSlotSchema = z.object({
  slotIndex: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
  ]),
  color: ArchonShardColorSchema,
  tauforged: z.boolean().default(false),
  bonusId: z.string().min(1),
});
export type ArchonShardSlot = z.infer<typeof ArchonShardSlotSchema>;

export const ModularPartsSelectionSchema = z.object({
  chamberOrStrikeId: z.string().min(1),
  gripId: z.string().min(1),
  loaderOrLinkId: z.string().min(1),
  isGilded: z.boolean().default(true),
});
export type ModularPartsSelection = z.infer<typeof ModularPartsSelectionSchema>;

export const BuildSchema = z.object({
  id: z.string().min(1),
  schemaVersion: z.number().int().positive().default(1),
  name: z.string().min(1),
  notes: z.string().optional(),
  updatedAt: z.number().int().nonnegative(),
  itemId: z.string().min(1),
  itemCategory: ItemCategorySchema,
  itemRank: z.number().int().min(0).max(40).default(30),
  hasReactorOrCatalyst: z.boolean().default(true),
  slots: z.array(BuildModSlotSchema),
  arcanes: z.array(BuildArcaneSlotSchema).default([]),
  valence: ValenceConfigSchema.optional(),
  incarnonChoices: IncarnonChoicesSchema.optional(),
  selectedAttackId: z.string().optional(),
  conditionalSettings: ConditionalSettingsSchema.default({}),
  helminth: HelminthConfigSchema.optional(),
  archonShards: z.array(ArchonShardSlotSchema).optional(),
  modularParts: ModularPartsSelectionSchema.optional(),
  standaloneBuffs: ExternalBuffsSchema.optional(),
});
export type Build = z.infer<typeof BuildSchema>;

export const LoadoutSchema = z.object({
  id: z.string().min(1),
  schemaVersion: z.number().int().positive().default(1),
  name: z.string().min(1),
  updatedAt: z.number().int().nonnegative(),
  warframeBuildId: z.string().optional(),
  primaryBuildId: z.string().optional(),
  secondaryBuildId: z.string().optional(),
  meleeBuildId: z.string().optional(),
  exaltedBuildIds: z.record(z.string(), z.string()).optional(),
  activeAbilityBuffs: z.array(z.string()).default([]),
  extraExternalBuffs: ExternalBuffsSchema.optional(),
});
export type Loadout = z.infer<typeof LoadoutSchema>;
