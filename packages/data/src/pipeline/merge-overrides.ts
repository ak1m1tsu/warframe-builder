import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { Damage30ConfigSchema, type Damage30Config } from '../schemas/combat.js';
import {
  GunCoBehaviorSchema,
  OverrideMetaSchema,
  StatModifierSchema,
  type GunCoBehavior,
  type StatModifier,
} from '../schemas/common.js';
import { IncarnonConfigSchema, type IncarnonConfig } from '../schemas/item.js';
import { StanceComboSchema, type StanceCombo } from '../schemas/mod.js';
import {
  ArchonShardBonusSchema,
  HelminthAbilitySchema,
  Phase2CatalogSchema,
  RivenBaseStatTableSchema,
  WarframeBuffDefSchema,
  type Phase2Catalog,
} from '../schemas/phase2.js';
import { DATA_PACKAGE_ROOT } from './fetch.js';

export const DEFAULT_OVERRIDES_DIR = join(DATA_PACKAGE_ROOT, 'overrides');

const GunCoOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  defaults: GunCoBehaviorSchema,
  weapons: z.record(z.string(), GunCoBehaviorSchema),
});

const IncarnonOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  weapons: z.record(z.string(), IncarnonConfigSchema),
});

const ModEffectsOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  mods: z.record(z.string(), z.array(StatModifierSchema)),
});

const ArcaneEffectsOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  arcanes: z.record(z.string(), z.array(StatModifierSchema)),
});

const AbilitiesOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  helminthAbilities: z.array(HelminthAbilitySchema),
  warframeBuffs: z.record(z.string(), WarframeBuffDefSchema),
});

const ExaltedEntrySchema = z.object({
  parentWarframe: z.string().min(1),
  exaltedStrengthMode: z.enum(['multiplicative', 'additive_regulators']),
});
export type ExaltedOverrideEntry = z.infer<typeof ExaltedEntrySchema>;

const ExaltedsOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  exalteds: z.record(z.string(), ExaltedEntrySchema),
});

const ArchonShardsOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  archonShards: z.array(ArchonShardBonusSchema),
});

const StanceCombosOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  stances: z.record(z.string(), z.array(StanceComboSchema)),
});

const IncompatibilitiesOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  variantPrefixes: z.array(z.string()).default([]),
  explicitGroups: z.record(z.string(), z.array(z.string())).default({}),
});
export type IncompatibilitiesOverride = z.infer<typeof IncompatibilitiesOverrideFileSchema>;

const DispositionPairSchema = z.object({
  current: z.number().min(0.5).max(1.55),
  retired: z.number().min(0.5).max(1.55).optional(),
});

const ModularOverrideFileSchema = z.object({
  _meta: OverrideMetaSchema,
  gildingRules: z.object({
    kitgun: z.object({
      requiresGildingForMastery: z.boolean(),
      unlocksArcaneSlotOnGild: z.boolean(),
      unlocksRivenAndNamingOnGild: z.boolean(),
      masteryPart: z.string(),
      addsPolaritiesOnGild: z.number().int(),
    }),
    zaw: z.object({
      requiresGildingForMastery: z.boolean(),
      unlocksArcaneSlotOnGild: z.boolean(),
      unlocksRivenAndNamingOnGild: z.boolean(),
      masteryPart: z.string(),
      addsPolaritiesOnGild: z.number().int(),
    }),
  }),
  gripMapping: z.object({
    kitgun: z.object({
      secondary: z.array(z.string()),
      primary: z.array(z.string()),
      referenceChamberForDelta: z.string(),
      secondaryReferenceGrip: z.string(),
      primaryReferenceGrip: z.string(),
    }),
    zaw: z.object({
      oneHanded: z.array(z.string()),
      twoHanded: z.array(z.string()),
    }),
  }),
  dispositionOverrides: z.object({
    kitgunSecondary: z.record(z.string(), DispositionPairSchema),
    kitgunPrimary: z.record(z.string(), DispositionPairSchema),
    zaw: z.record(z.string(), DispositionPairSchema),
  }),
});
export type ModularOverrides = z.infer<typeof ModularOverrideFileSchema>;

export interface LoadedOverrides {
  damage30: Damage30Config;
  gunCoDefaults: GunCoBehavior;
  gunCoByWeapon: Record<string, GunCoBehavior>;
  incarnonByWeapon: Record<string, IncarnonConfig>;
  modEffectsByName: Record<string, StatModifier[]>;
  arcaneEffectsByName: Record<string, StatModifier[]>;
  exaltedsByName: Record<string, ExaltedOverrideEntry>;
  stanceCombosByName: Record<string, StanceCombo[]>;
  incompatibilities: IncompatibilitiesOverride;
  modularOverrides: ModularOverrides;
  phase2Catalog: Phase2Catalog;
}

function readJsonFile(path: string, label: string): unknown {
  if (!existsSync(path)) {
    throw new Error(`Required override file missing: ${path} (${label})`);
  }
  const raw = readFileSync(path, 'utf8');
  try {
    return JSON.parse(raw) as unknown;
  } catch (err) {
    throw new Error(`Invalid JSON in override file ${path}: ${(err as Error).message}`);
  }
}

export function loadOverrides(overridesDir = DEFAULT_OVERRIDES_DIR): LoadedOverrides {
  const damage30 = Damage30ConfigSchema.parse(
    readJsonFile(join(overridesDir, 'damage30.json'), 'damage30'),
  );
  const gunCo = GunCoOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'gunco.json'), 'gunco'),
  );
  const incarnons = IncarnonOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'incarnons.json'), 'incarnons'),
  );
  const modEffects = ModEffectsOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'mod-effects.json'), 'mod-effects'),
  );
  const arcanes = ArcaneEffectsOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'arcanes.json'), 'arcanes'),
  );
  const abilities = AbilitiesOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'abilities.json'), 'abilities'),
  );
  const exalteds = ExaltedsOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'exalteds.json'), 'exalteds'),
  );
  const archonShards = ArchonShardsOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'archon-shards.json'), 'archon-shards'),
  );
  const rivenStats = RivenBaseStatTableSchema.parse(
    readJsonFile(join(overridesDir, 'riven-stats.json'), 'riven-stats'),
  );
  const stanceCombos = StanceCombosOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'stance-combos.json'), 'stance-combos'),
  );
  const incompatibilities = IncompatibilitiesOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'incompatibilities.json'), 'incompatibilities'),
  );
  const modularOverrides = ModularOverrideFileSchema.parse(
    readJsonFile(join(overridesDir, 'modular.json'), 'modular'),
  );

  const phase2Catalog = Phase2CatalogSchema.parse({
    _meta: {
      source: 'Aggregated from overrides/{abilities,archon-shards,riven-stats}.json (wiki.warframe.com)',
      verifiedPatch: abilities._meta.verifiedPatch,
      notes: 'Phase 2 catalog containing Archon Shards, Helminth abilities, Riven base stats, and native Warframe weapon buffs.',
    },
    archonShards: archonShards.archonShards,
    helminthAbilities: abilities.helminthAbilities,
    rivenBaseStats: rivenStats,
    warframeBuffs: abilities.warframeBuffs,
  });

  return {
    damage30,
    gunCoDefaults: gunCo.defaults,
    gunCoByWeapon: gunCo.weapons,
    incarnonByWeapon: incarnons.weapons,
    modEffectsByName: modEffects.mods,
    arcaneEffectsByName: arcanes.arcanes,
    exaltedsByName: exalteds.exalteds,
    stanceCombosByName: stanceCombos.stances,
    incompatibilities,
    modularOverrides,
    phase2Catalog,
  };
}
