import {
  getModMaxStacks,
  type Arcane,
  type Build,
  type BuildArcaneSlot,
  type BuildModSlot,
  type BundleManifest,
  type Damage30Config,
  type EnemyTarget,
  type Faction,
  type GameDataBundle,
  type Item,
  type LocaleBundle,
  type Mod,
  type ModularCatalog,
  type Phase2Catalog,
  type WarframeItem,
  type WeaponItem,
} from '@wf-builder/data';
import modularSnapshotJson from '@wf-builder/data/snapshot/modular.json';
import { getLocale, type Locale } from '../../i18n';

export interface LoadedGameData {
  bundle: GameDataBundle;
  localeStrings: Record<string, string>;
  phase2Catalog?: Phase2Catalog | null;
  modularCatalog?: ModularCatalog | null;
}

export const DEFAULT_PHASE2_CATALOG: Phase2Catalog = {
  _meta: {
    source: 'fallback-empty',
    verifiedPatch: 'fallback',
    notes: 'Empty fallback catalog used when phase2-catalog.json is not yet present.',
  },
  archonShards: [],
  helminthAbilities: [],
  rivenBaseStats: {
    _meta: {
      source: 'fallback',
      verifiedPatch: 'fallback',
    },
    categoryMultipliers: {
      rifle: {},
      shotgun: {},
      pistol: {},
      melee: {},
      kitgun: {},
      zaw: {},
    },
    comboMultipliers: {
      '2+0': { pos: 0.99 },
      '2+1': { pos: 1.2375, neg: -0.495 },
      '3+0': { pos: 0.75 },
      '3+1': { pos: 0.9375, neg: -0.75 },
    },
    rollVariance: { min: 0.9, max: 1.1 },
  },
  warframeBuffs: {},
};

const localeBundleCache = new Map<Locale, Record<string, string>>();

/**
 * Loads Public Export locale strings for the given locale, merging Russian over
 * English so any missing Russian string falls back cleanly to English.
 */
export async function loadLocaleStrings(locale: Locale): Promise<Record<string, string>> {
  const cached = localeBundleCache.get(locale);
  if (cached) return cached;

  let enStrings = localeBundleCache.get('en');
  if (!enStrings) {
    const enMod = await import('@wf-builder/data/snapshot/locales/en.json').catch(() => ({
      default: { locale: 'en', strings: {} } as LocaleBundle,
    }));
    enStrings = (enMod.default as unknown as LocaleBundle)?.strings ?? {};
    localeBundleCache.set('en', enStrings);
  }

  if (locale === 'en') {
    return enStrings;
  }

  const ruMod = await import('@wf-builder/data/snapshot/locales/ru.json').catch(() => ({
    default: { locale: 'ru', strings: {} } as LocaleBundle,
  }));
  const ruStrings = (ruMod.default as unknown as LocaleBundle)?.strings ?? {};
  const merged = { ...enStrings, ...ruStrings };
  localeBundleCache.set('ru', merged);
  return merged;
}

/**
 * Loads the split JSON game data shards from `@wf-builder/data/snapshot/*`.
 * Also supports passing a pre-loaded bundle for unit tests or offline caches.
 */
export async function loadGameData(preloaded?: LoadedGameData): Promise<LoadedGameData> {
  if (preloaded) return preloaded;

  const [
    manifestMod,
    warframesMod,
    weaponsMod,
    modsMod,
    arcanesMod,
    damage30Mod,
    localeStrings,
    phase2Mod,
  ] = await Promise.all([
    import('@wf-builder/data/snapshot/manifest.json'),
    import('@wf-builder/data/snapshot/warframes.json'),
    import('@wf-builder/data/snapshot/weapons.json'),
    import('@wf-builder/data/snapshot/mods.json'),
    import('@wf-builder/data/snapshot/arcanes.json'),
    import('@wf-builder/data/snapshot/damage30.json'),
    loadLocaleStrings(getLocale()),
    import('@wf-builder/data/snapshot/phase2-catalog.json').catch(() => null),
  ]);

  const manifest = manifestMod.default as unknown as BundleManifest;
  const warframes = warframesMod.default as unknown as WarframeItem[];
  const weapons = weaponsMod.default as unknown as WeaponItem[];
  const mods = modsMod.default as unknown as Mod[];
  const arcanes = arcanesMod.default as unknown as Arcane[];
  const damage30 = damage30Mod.default as unknown as Damage30Config;
  const phase2Catalog =
    (phase2Mod as { default?: Phase2Catalog } | null)?.default ?? null;
  const modularCatalog = modularSnapshotJson as unknown as ModularCatalog;

  return {
    bundle: {
      manifest,
      warframes,
      weapons,
      mods,
      arcanes,
      damage30,
    },
    localeStrings,
    phase2Catalog,
    modularCatalog,
  };
}

export function getAllItems(bundle: GameDataBundle): Item[] {
  return [...bundle.warframes, ...bundle.weapons];
}

export function findItemById(bundle: GameDataBundle, itemId: string): Item | undefined {
  return (
    bundle.warframes.find((w) => w.id === itemId) ??
    bundle.weapons.find((w) => w.id === itemId)
  );
}

export function migrateLegacyBuild(
  build: Build,
  mods?: readonly Mod[] | Map<string, Mod> | Record<string, Mod>,
): Build {
  const cond = build.conditionalSettings;
  if (!cond || !('galvanizedStacks' in cond)) {
    return build;
  }

  const legacyStacks = cond.galvanizedStacks;
  const { galvanizedStacks: _removed, ...restCond } = cond;

  let nextSlots = build.slots;
  if (legacyStacks !== undefined && mods) {
    const getMod = (id: string): Mod | undefined => {
      if (mods instanceof Map) return mods.get(id);
      if (Array.isArray(mods)) return mods.find((m) => m.id === id);
      return (mods as Record<string, Mod>)[id];
    };

    let changed = false;
    nextSlots = build.slots.map((slot) => {
      if (!slot.modId || slot.activeStacks !== undefined) {
        return slot;
      }
      const mod = getMod(slot.modId);
      if (!mod) return slot;
      const hasGalvanizedStack = mod.effects.some((e) => e.condition === 'galvanized_stack');
      const maxStacks = getModMaxStacks(mod);
      if (hasGalvanizedStack && maxStacks > 1) {
        changed = true;
        return {
          ...slot,
          activeStacks: Math.max(0, Math.min(maxStacks, legacyStacks)),
        };
      }
      return slot;
    });
    if (!changed) {
      nextSlots = build.slots;
    }
  }

  return {
    ...build,
    slots: nextSlots,
    conditionalSettings: restCond,
  };
}

export function normalizeBuildSlots(build: Build): Build {
  if (build.itemCategory !== 'primary' && build.itemCategory !== 'secondary') {
    return build;
  }
  const nextSlots = build.slots.filter(
    (slot) => slot.slotIndex !== 9 || Boolean(slot.modId || slot.rivenId),
  );
  if (nextSlots.length === build.slots.length) {
    return build;
  }
  return {
    ...build,
    slots: nextSlots,
  };
}

export function createEmptyBuild(item: Item, name?: string): Build {
  const slots: BuildModSlot[] = [
    // 8 main slots (indices 0..7)
    ...Array.from({ length: 8 }, (_, idx): BuildModSlot => ({
      slotIndex: idx,
      kind: 'main',
    })),
    // Exilus slot (index 8)
    { slotIndex: 8, kind: 'exilus' },
    // Aura / Stance slot (index 9) only for warframes, melee, and exalted items
    ...(item.category === 'warframe'
      ? [{ slotIndex: 9, kind: 'aura' as const }]
      : item.category === 'melee' || item.category === 'exalted'
        ? [{ slotIndex: 9, kind: 'stance' as const }]
        : []),
  ];

  const arcaneCount = Math.min(Math.max(item.arcaneSlots ?? 1, 0), 3);
  const arcanes: BuildArcaneSlot[] = Array.from({ length: arcaneCount }, (_, idx) => ({
    slotIndex: idx,
    rank: 5,
  }));

  const defaultAttackId =
    item.category === 'warframe' ? undefined : item.attacks[0]?.id;

  const isWeapon = item.category !== 'warframe';

  return {
    id: generateBuildId(),
    schemaVersion: 1,
    name: name ?? `${item.name} Build`,
    updatedAt: Date.now(),
    itemId: item.id,
    itemCategory: item.category,
    itemRank: item.maxRank ?? 30,
    hasReactorOrCatalyst: true,
    slots,
    arcanes,
    selectedAttackId: defaultAttackId,
    incarnonChoices:
      isWeapon && item.incarnon
        ? { activeForm: 'normal', tier1: 0, tier2: 0, tier3: 0, tier4: 0 }
        : undefined,
    valence:
      isWeapon && item.isAdversary
        ? { element: 'heat', bonusPercent: 60 }
        : undefined,
    conditionalSettings: {
      activeStatusCount: 0,
      meleeComboMultiplier: 1,
      headshotRate: 0,
      includeConditionalMods: true,
      activeArcaneStacks: true,
    },
  };
}

export function generateBuildId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `build-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export interface EnemyPreset {
  id: string;
  name: string;
  faction: Faction;
  baseHealth: number;
  baseShield: number;
  baseArmor: number;
  level: number;
  isSteelPath: boolean;
}

export const ENEMY_PRESETS: EnemyPreset[] = [
  {
    id: 'corrupted_heavy_gunner',
    name: 'Corrupted Heavy Gunner',
    faction: 'corrupted',
    baseHealth: 700,
    baseShield: 0,
    baseArmor: 500,
    level: 150,
    isSteelPath: true,
  },
  {
    id: 'grineer_lancer',
    name: 'Grineer Heavy Gunner',
    faction: 'grineer',
    baseHealth: 700,
    baseShield: 0,
    baseArmor: 500,
    level: 150,
    isSteelPath: true,
  },
  {
    id: 'corpus_tech',
    name: 'Corpus Tech',
    faction: 'corpus',
    baseHealth: 700,
    baseShield: 250,
    baseArmor: 0,
    level: 150,
    isSteelPath: true,
  },
  {
    id: 'infested_ancient',
    name: 'Ancient Healer',
    faction: 'infested',
    baseHealth: 400,
    baseShield: 0,
    baseArmor: 0,
    level: 150,
    isSteelPath: true,
  },
  {
    id: 'murmur_anatomizer',
    name: 'Murmur Anatomizer',
    faction: 'murmur',
    baseHealth: 1000,
    baseShield: 0,
    baseArmor: 450,
    level: 150,
    isSteelPath: true,
  },
  {
    id: 'scaldra_dedicant',
    name: 'Scaldra Dedicated',
    faction: 'scaldra',
    baseHealth: 900,
    baseShield: 0,
    baseArmor: 500,
    level: 150,
    isSteelPath: true,
  },
  {
    id: 'techrot_babau',
    name: 'Techrot Babau',
    faction: 'techrot',
    baseHealth: 850,
    baseShield: 250,
    baseArmor: 150,
    level: 150,
    isSteelPath: true,
  },
];

export function createDefaultEnemyTarget(presetId = 'corrupted_heavy_gunner'): EnemyTarget {
  const preset = ENEMY_PRESETS.find((p) => p.id === presetId) ?? ENEMY_PRESETS[0]!;
  return {
    id: preset.id,
    name: preset.name,
    faction: preset.faction,
    level: preset.level,
    isSteelPath: preset.isSteelPath,
    baseHealth: preset.baseHealth,
    baseShield: preset.baseShield,
    baseArmor: preset.baseArmor,
    debuffs: {
      viralStacks: 0,
      corrosiveStacks: 0,
      heatProcActive: false,
      magneticStacks: 0,
      punctureStacks: 0,
      coldStacks: 0,
      armorStripPercent: 0,
    },
  };
}
