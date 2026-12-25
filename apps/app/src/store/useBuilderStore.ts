import { create } from 'zustand';
import {
  assembleKitgun,
  assembleZaw,
  evaluateBuild,
  evaluateDeltaPreview,
  isPriceEntryStale,
  type CachedPriceEntry,
  type EvaluationContext,
  type FormaOptimizationResult,
  type MarketSlugMap,
  type RivenComparisonResult,
} from '@wf-builder/engine';
import {
  getModMaxStacks,
  type ArchonShardSlot,
  type Build,
  type CalculationResult,
  type ConditionalSettings,
  type DeltaPreview,
  type EnemyDebuffs,
  type EnemyTarget,
  type ExternalBuffs,
  type GameDataBundle,
  type HelminthConfig,
  type IncarnonChoices,
  type Item,
  type Loadout,
  type Mod,
  type ModularCatalog,
  type ModularPartsSelection,
  type Phase2Catalog,
  type Polarity,
  type Riven,
  type ValenceConfig,
  type WeaponItem,
} from '@wf-builder/data';
import {
  createDefaultEnemyTarget,
  createEmptyBuild,
  findItemById,
  loadGameData,
  loadLocaleStrings,
  migrateLegacyBuild,
  normalizeBuildSlots,
  type LoadedGameData,
} from '../lib/data/loader';
import type { Locale } from '../i18n';
import {
  deleteBuildFromDb,
  deleteLoadoutFromDb,
  deleteRivenFromDb,
  duplicateBuildInDb,
  getAllBuildsFromDb,
  getAllCachedPricesFromDb,
  getAllLoadoutsFromDb,
  getAllOwnedKeysFromDb,
  getAllRivensFromDb,
  saveBuildToDb,
  saveLoadoutToDb,
  saveRivenToDb,
  setOwnedItemInDb,
  upsertCachedPricesInDb,
} from '../lib/db/database';
import { getPlatformAdapter, type LivePriceRequest } from '../lib/platform/adapter';
import {
  loadMarketSlugMap,
  loadPriceSnapshot,
  mergeLiveResultsIntoCache,
  mergeSnapshotIntoCache,
} from '../features/pricing/service';
import {
  decodeBuildBundleFromHash,
  decodeLoadoutFromHash,
} from '../lib/share/codec';
import { nextPolarity } from '../components/ui/PolarityIcon';
import { sendWorkerRequest } from '../workers/workerClient';

export type ActiveView = 'builder' | 'loadouts' | 'rivens';

export interface HoveredCandidate {
  modId: string;
  targetSlotIndex?: number;
}

export interface BuilderState {
  // Navigation
  activeView: ActiveView;

  // Catalog
  catalog: GameDataBundle | null;
  phase2Catalog: Phase2Catalog | null;
  modularCatalog: ModularCatalog | null;
  localeStrings: Record<string, string>;
  isLoadingCatalog: boolean;
  catalogError: string | null;

  // Active workspace
  activeBuild: Build | null;
  enemyTarget: EnemyTarget;
  hoveredCandidate: HoveredCandidate | null;
  polarityEditMode: boolean;
  selectedSlotIndex: number | null;

  // Engine outputs
  calculation: CalculationResult | null;
  deltaPreview: DeltaPreview | null;

  // Async Web Worker states
  isOptimizingForma: boolean;
  formaOptimizationResult: FormaOptimizationResult | null;
  formaOptimizerError: string | null;

  isComparingRiven: boolean;
  comparedRivenSlotIndex: number | null;
  rivenComparisonResult: RivenComparisonResult | null;
  rivenComparisonError: string | null;

  // Persistence
  savedBuilds: Build[];
  rivens: Riven[];
  loadouts: Loadout[];
  activeLoadoutId: string | null;

  // Market pricing
  marketSlugMap: MarketSlugMap | null;
  marketPrices: Record<string, CachedPriceEntry>;
  marketOwnedKeys: string[];
  marketSnapshotGeneratedAt: string | null;
  marketIsRefreshing: boolean;
  marketError: string | null;
  marketHydrated: boolean;

  // Navigation actions
  setActiveView: (view: ActiveView) => void;

  // Actions
  initCatalog: (preloaded?: LoadedGameData) => Promise<void>;
  setLocaleStringsFor: (locale: Locale) => Promise<void>;
  loadSavedBuilds: () => Promise<void>;
  loadRivens: () => Promise<void>;
  loadLoadouts: () => Promise<void>;
  selectItem: (itemId: string) => void;
  createModularBuild: (
    kind: 'kitgun' | 'zaw',
    selection: ModularPartsSelection,
    name?: string,
  ) => Build | null;
  setActiveBuild: (build: Build) => void;
  restoreFromHash: (hash: string) => boolean;

  // Build mutations
  setBuildName: (name: string) => void;
  setItemRank: (rank: number) => void;
  toggleReactorOrCatalyst: () => void;
  togglePolarityEditMode: () => void;
  cycleSlotPolarity: (slotIndex: number) => void;
  setSlotPolarity: (slotIndex: number, polarity: Polarity) => void;
  setSelectedSlotIndex: (slotIndex: number | null) => void;

  // External buffs
  setStandaloneBuffs: (buffs: ExternalBuffs | undefined) => void;
  clearStandaloneBuffs: () => void;

  // Warframe Phase 2 mutators
  setHelminth: (helminth: HelminthConfig | undefined) => void;
  setArchonShard: (shard: ArchonShardSlot) => void;
  removeArchonShard: (slotIndex: 0 | 1 | 2 | 3 | 4) => void;

  // Mod & Riven slots
  assignModToSlot: (modId: string, targetSlotIndex?: number) => void;
  assignRivenToSlot: (rivenId: string, targetSlotIndex?: number) => void;
  swapSlots: (sourceSlotIndex: number, targetSlotIndex: number) => void;
  removeModFromSlot: (slotIndex: number) => void;
  setSlotModRank: (slotIndex: number, rank: number) => void;
  setSlotActiveStacks: (slotIndex: number, stacks: number) => void;

  // Arcanes
  assignArcane: (slotIndex: number, arcaneId: string | undefined, rank?: number) => void;
  setArcaneRank: (slotIndex: number, rank: number) => void;

  // Weapon & Conditionals
  setSelectedAttackId: (attackId: string) => void;
  setIncarnonChoices: (patch: Partial<IncarnonChoices>) => void;
  setValenceConfig: (valence: ValenceConfig | undefined) => void;
  setConditionalSettings: (patch: Partial<ConditionalSettings>) => void;

  // Enemy target
  setEnemyTarget: (target: EnemyTarget) => void;
  updateEnemyTarget: (patch: Partial<EnemyTarget>) => void;
  updateEnemyDebuffs: (patch: Partial<EnemyDebuffs>) => void;

  // Hover preview
  setHoveredCandidate: (candidate: HoveredCandidate | null) => void;

  // Persistence: Builds
  saveCurrentBuild: () => Promise<Build | null>;
  loadBuildById: (id: string) => void;
  duplicateSavedBuild: (build: Build) => Promise<void>;
  deleteSavedBuild: (id: string) => Promise<void>;

  // Persistence: Rivens
  saveRiven: (riven: Riven) => Promise<Riven>;
  deleteRiven: (id: string) => Promise<void>;

  // Persistence: Loadouts
  setActiveLoadoutId: (id: string | null) => void;
  saveLoadout: (loadout: Loadout) => Promise<Loadout>;
  deleteLoadout: (id: string) => Promise<void>;

  // Async Web Worker actions
  runFormaOptimizer: (options?: { allowUmbraForma?: boolean; allowOmniForma?: boolean }) => Promise<FormaOptimizationResult | null>;
  applyFormaPolarities: (result?: FormaOptimizationResult) => void;
  clearFormaResult: () => void;

  runRivenComparison: (slotIndex: number, rivenId?: string) => Promise<RivenComparisonResult | null>;
  clearRivenComparison: () => void;

  // Market pricing actions
  hydrateMarketData: (options?: { force?: boolean }) => Promise<void>;
  toggleMarketOwned: (key: string) => Promise<void>;
  refreshMarketPrices: (
    requests: LivePriceRequest[],
    options?: { force?: boolean },
  ) => Promise<void>;
}

function buildModsAndArcanesMaps(catalog: GameDataBundle, rivens: Riven[]) {
  const modsById: Record<string, Mod> = {};
  for (const mod of catalog.mods) {
    modsById[mod.id] = mod;
  }
  const arcanesById: Record<string, (typeof catalog.arcanes)[number]> = {};
  for (const arcane of catalog.arcanes) {
    arcanesById[arcane.id] = arcane;
  }
  const rivensById: Record<string, Riven> = {};
  for (const riven of rivens) {
    rivensById[riven.id] = riven;
  }
  return { modsById, arcanesById, rivensById };
}

export function assembleModularWeapon(
  modularCatalog: ModularCatalog | null,
  selection: ModularPartsSelection,
): WeaponItem | undefined {
  if (!modularCatalog) return undefined;

  const kitgunChamber = modularCatalog.kitgun.chambers.find(
    (p) => p.id === selection.chamberOrStrikeId,
  );
  if (kitgunChamber) {
    const grip = modularCatalog.kitgun.grips.find((p) => p.id === selection.gripId);
    const loader = modularCatalog.kitgun.loaders.find(
      (p) => p.id === selection.loaderOrLinkId,
    );
    if (grip && loader) {
      return assembleKitgun(kitgunChamber, grip, loader, selection.isGilded);
    }
    return undefined;
  }

  const zawStrike = modularCatalog.zaw.strikes.find(
    (p) => p.id === selection.chamberOrStrikeId,
  );
  if (zawStrike) {
    const grip = modularCatalog.zaw.grips.find((p) => p.id === selection.gripId);
    const link = modularCatalog.zaw.links.find((p) => p.id === selection.loaderOrLinkId);
    if (grip && link) {
      return assembleZaw(zawStrike, grip, link, selection.isGilded);
    }
  }

  return undefined;
}

export function resolveItemForBuild(
  catalog: GameDataBundle | null,
  modularCatalog: ModularCatalog | null,
  build: Build | null,
): Item | undefined {
  if (!build) return undefined;
  if (build.modularParts) {
    const assembled = assembleModularWeapon(modularCatalog, build.modularParts);
    if (assembled) return assembled;
  }
  return catalog ? findItemById(catalog, build.itemId) : undefined;
}

function buildEngineContext(
  catalog: GameDataBundle,
  modularCatalog: ModularCatalog | null,
  build: Build,
  enemyTarget: EnemyTarget,
  rivens: Riven[],
  phase2Catalog?: Phase2Catalog | null,
): { ctx: EvaluationContext; item: Item } | null {
  const item = resolveItemForBuild(catalog, modularCatalog, build);
  if (!item) return null;

  const { modsById, arcanesById, rivensById } = buildModsAndArcanesMaps(catalog, rivens);

  return {
    item,
    ctx: {
      item,
      build,
      modsById,
      arcanesById,
      rivensById,
      damage30: catalog.damage30,
      enemy: enemyTarget,
      extraExternalBuffs: build.standaloneBuffs,
      phase2Catalog: phase2Catalog ?? undefined,
    },
  };
}

function recomputeCalculation(
  catalog: GameDataBundle | null,
  modularCatalog: ModularCatalog | null,
  build: Build | null,
  enemyTarget: EnemyTarget,
  rivens: Riven[],
  phase2Catalog?: Phase2Catalog | null,
): CalculationResult | null {
  if (!catalog || !build) return null;
  const resolved = buildEngineContext(
    catalog,
    modularCatalog,
    build,
    enemyTarget,
    rivens,
    phase2Catalog,
  );
  if (!resolved) return null;
  try {
    return evaluateBuild(resolved.ctx);
  } catch {
    return null;
  }
}

export function resolveCandidateSlotIndex(
  build: Build,
  mod: Mod,
  explicitSlotIndex?: number,
): number {
  if ((mod.isAura || mod.isStance) && build.slots.some((s) => s.slotIndex === 9)) {
    return 9;
  }
  if (explicitSlotIndex !== undefined) return explicitSlotIndex;
  if (mod.isExilus) {
    const exilusSlot = build.slots.find((s) => s.slotIndex === 8);
    if (exilusSlot && !exilusSlot.modId && !exilusSlot.rivenId) return 8;
  }
  const alreadyEquipped = build.slots.find((s) => s.modId === mod.id);
  if (alreadyEquipped) return alreadyEquipped.slotIndex;
  const firstEmptyMain = build.slots.find(
    (s) => s.kind === 'main' && !s.modId && !s.rivenId,
  );
  if (firstEmptyMain) return firstEmptyMain.slotIndex;
  return 7;
}

function recomputeDeltaPreview(
  catalog: GameDataBundle | null,
  modularCatalog: ModularCatalog | null,
  build: Build | null,
  enemyTarget: EnemyTarget,
  rivens: Riven[],
  hoveredCandidate: HoveredCandidate | null,
  phase2Catalog?: Phase2Catalog | null,
): DeltaPreview | null {
  if (!catalog || !build || !hoveredCandidate) return null;
  const mod = catalog.mods.find((m) => m.id === hoveredCandidate.modId);
  if (!mod) return null;
  const resolved = buildEngineContext(
    catalog,
    modularCatalog,
    build,
    enemyTarget,
    rivens,
    phase2Catalog,
  );
  if (!resolved) return null;

  const targetSlotIndex = resolveCandidateSlotIndex(
    build,
    mod,
    hoveredCandidate.targetSlotIndex,
  );

  const maxStacks = getModMaxStacks(mod);
  const candidateBuild: Build = {
    ...build,
    slots: build.slots.map((slot) => {
      if (slot.slotIndex === targetSlotIndex) {
        return {
          ...slot,
          modId: mod.id,
          rivenId: undefined,
          modRank: mod.maxRank,
          activeStacks: maxStacks > 1 ? maxStacks : undefined,
        };
      }
      if (slot.modId === mod.id) {
        return { ...slot, modId: undefined, modRank: undefined, activeStacks: undefined };
      }
      return slot;
    }),
  };

  try {
    return evaluateDeltaPreview(resolved.ctx, candidateBuild);
  } catch {
    return null;
  }
}

export const useBuilderStore = create<BuilderState>((set, get) => ({
  activeView: 'builder',

  catalog: null,
  phase2Catalog: null,
  modularCatalog: null,
  localeStrings: {},
  isLoadingCatalog: false,
  catalogError: null,

  activeBuild: null,
  enemyTarget: createDefaultEnemyTarget(),
  hoveredCandidate: null,
  polarityEditMode: false,
  selectedSlotIndex: null,

  calculation: null,
  deltaPreview: null,

  isOptimizingForma: false,
  formaOptimizationResult: null,
  formaOptimizerError: null,

  isComparingRiven: false,
  comparedRivenSlotIndex: null,
  rivenComparisonResult: null,
  rivenComparisonError: null,

  savedBuilds: [],
  rivens: [],
  loadouts: [],
  activeLoadoutId: null,

  marketSlugMap: null,
  marketPrices: {},
  marketOwnedKeys: [],
  marketSnapshotGeneratedAt: null,
  marketIsRefreshing: false,
  marketError: null,
  marketHydrated: false,

  setActiveView(view) {
    set({ activeView: view });
  },

  async initCatalog(preloaded) {
    set({ isLoadingCatalog: true, catalogError: null });
    try {
      const data = await loadGameData(preloaded);
      const { bundle, localeStrings, phase2Catalog, modularCatalog } = data;

      // Load persisted IndexedDB records BEFORE applying URL hash bundles so
      // hash-embedded Rivens (#b=) and linked loadouts (#l=) are never wiped.
      let persistedBuilds: Build[] = [];
      let persistedRivens: Riven[] = [];
      let persistedLoadouts: Loadout[] = [];
      if (typeof indexedDB !== 'undefined') {
        const [bRes, rRes, lRes] = await Promise.allSettled([
          getAllBuildsFromDb(),
          getAllRivensFromDb(),
          getAllLoadoutsFromDb(),
        ]);
        if (bRes.status === 'fulfilled') {
          persistedBuilds = bRes.value.map((b) =>
            migrateLegacyBuild(normalizeBuildSlots(b), bundle.mods),
          );
        }
        if (rRes.status === 'fulfilled') persistedRivens = rRes.value;
        if (lRes.status === 'fulfilled') persistedLoadouts = lRes.value;
      }

      const currentHash = typeof window !== 'undefined' ? window.location.hash : '';
      const loadoutBundle = decodeLoadoutFromHash(currentHash);
      const buildBundle = !loadoutBundle ? decodeBuildBundleFromHash(currentHash) : null;

      const rivenMap = new Map<string, Riven>();
      for (const r of persistedRivens) rivenMap.set(r.id, r);
      for (const r of get().rivens) rivenMap.set(r.id, r);

      const buildMap = new Map<string, Build>();
      for (const b of persistedBuilds) buildMap.set(b.id, b);
      for (const b of get().savedBuilds) buildMap.set(b.id, b);

      const loadoutMap = new Map<string, Loadout>();
      for (const l of persistedLoadouts) loadoutMap.set(l.id, l);
      for (const l of get().loadouts) loadoutMap.set(l.id, l);

      let activeLoadoutId = get().activeLoadoutId;
      let activeView: ActiveView = get().activeView;

      if (loadoutBundle) {
        if (loadoutBundle.rivens) {
          for (const r of loadoutBundle.rivens) rivenMap.set(r.id, r);
        }
        for (const b of loadoutBundle.builds) {
          buildMap.set(b.id, migrateLegacyBuild(normalizeBuildSlots(b), bundle.mods));
        }
        loadoutMap.set(loadoutBundle.loadout.id, loadoutBundle.loadout);
        activeLoadoutId = loadoutBundle.loadout.id;
        activeView = 'loadouts';
      } else if (buildBundle?.rivens) {
        for (const r of buildBundle.rivens) rivenMap.set(r.id, r);
      }

      const initialRivens = Array.from(rivenMap.values());
      const initialBuilds = Array.from(buildMap.values());
      const initialLoadouts = Array.from(loadoutMap.values());

      const rawActiveBuild =
        buildBundle?.build ??
        loadoutBundle?.builds[0] ??
        get().activeBuild;
      let activeBuild = rawActiveBuild
        ? migrateLegacyBuild(normalizeBuildSlots(rawActiveBuild), bundle.mods)
        : null;

      if (
        !activeBuild ||
        !resolveItemForBuild(bundle, modularCatalog ?? null, activeBuild)
      ) {
        const defaultItem = bundle.weapons[0] ?? bundle.warframes[0];
        activeBuild = defaultItem ? createEmptyBuild(defaultItem) : null;
      }

      const enemyTarget = get().enemyTarget;
      const calculation = recomputeCalculation(
        bundle,
        modularCatalog ?? null,
        activeBuild,
        enemyTarget,
        initialRivens,
        phase2Catalog ?? null,
      );

      set({
        catalog: bundle,
        phase2Catalog: phase2Catalog ?? null,
        modularCatalog: modularCatalog ?? null,
        localeStrings,
        activeBuild,
        activeView,
        rivens: initialRivens,
        savedBuilds: initialBuilds,
        loadouts: initialLoadouts,
        activeLoadoutId,
        calculation,
        deltaPreview: null,
        isLoadingCatalog: false,
      });
    } catch (err) {
      set({
        isLoadingCatalog: false,
        catalogError: err instanceof Error ? err.message : 'Failed to load catalog',
      });
    }
  },

  async setLocaleStringsFor(locale) {
    try {
      const nextStrings = await loadLocaleStrings(locale);
      set({ localeStrings: nextStrings });
    } catch {
      // Keep existing localeStrings on error
    }
  },

  async loadSavedBuilds() {
    try {
      const builds = await getAllBuildsFromDb();
      const mods = get().catalog?.mods;
      set({
        savedBuilds: builds.map((b) => migrateLegacyBuild(normalizeBuildSlots(b), mods)),
      });
    } catch {
      // Ignore IndexedDB errors in restricted contexts
    }
  },

  async loadRivens() {
    try {
      const rivens = await getAllRivensFromDb();
      const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget } = get();
      set({
        rivens,
        calculation: recomputeCalculation(catalog, modularCatalog, activeBuild, enemyTarget, rivens, phase2Catalog),
      });
    } catch {
      // Ignore IndexedDB errors in restricted contexts
    }
  },

  async loadLoadouts() {
    try {
      const loadouts = await getAllLoadoutsFromDb();
      set({ loadouts });
    } catch {
      // Ignore IndexedDB errors in restricted contexts
    }
  },

  selectItem(itemId) {
    const { catalog, modularCatalog, phase2Catalog, enemyTarget, rivens } = get();
    if (!catalog) return;
    const item = findItemById(catalog, itemId);
    if (!item) return;
    const nextBuild = createEmptyBuild(item);
    set({
      activeBuild: nextBuild,
      activeView: 'builder',
      selectedSlotIndex: null,
      hoveredCandidate: null,
      formaOptimizationResult: null,
      rivenComparisonResult: null,
      comparedRivenSlotIndex: null,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
      deltaPreview: null,
    });
  },

  createModularBuild(kind, selection, name) {
    const { catalog, modularCatalog, phase2Catalog, enemyTarget, rivens } = get();
    if (!catalog || !modularCatalog) return null;

    let assembled: WeaponItem | undefined;
    if (kind === 'kitgun') {
      const chamber = modularCatalog.kitgun.chambers.find(
        (p) => p.id === selection.chamberOrStrikeId,
      );
      const grip = modularCatalog.kitgun.grips.find((p) => p.id === selection.gripId);
      const loader = modularCatalog.kitgun.loaders.find(
        (p) => p.id === selection.loaderOrLinkId,
      );
      if (chamber && grip && loader) {
        assembled = assembleKitgun(chamber, grip, loader, selection.isGilded);
      }
    } else {
      const strike = modularCatalog.zaw.strikes.find(
        (p) => p.id === selection.chamberOrStrikeId,
      );
      const grip = modularCatalog.zaw.grips.find((p) => p.id === selection.gripId);
      const link = modularCatalog.zaw.links.find((p) => p.id === selection.loaderOrLinkId);
      if (strike && grip && link) {
        assembled = assembleZaw(strike, grip, link, selection.isGilded);
      }
    }

    if (!assembled) return null;
    const empty = createEmptyBuild(assembled, name ?? `${assembled.name} Build`);
    const nextBuild: Build = {
      ...empty,
      modularParts: { ...selection },
    };

    set({
      activeBuild: nextBuild,
      activeView: 'builder',
      selectedSlotIndex: null,
      hoveredCandidate: null,
      formaOptimizationResult: null,
      rivenComparisonResult: null,
      comparedRivenSlotIndex: null,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
      deltaPreview: null,
    });
    return nextBuild;
  },

  setActiveBuild(build) {
    const { catalog, modularCatalog, phase2Catalog, enemyTarget, rivens } = get();
    const normalized = migrateLegacyBuild(normalizeBuildSlots(build), catalog?.mods);
    set({
      activeBuild: normalized,
      hoveredCandidate: null,
      formaOptimizationResult: null,
      rivenComparisonResult: null,
      comparedRivenSlotIndex: null,
      calculation: recomputeCalculation(catalog, modularCatalog, normalized, enemyTarget, rivens, phase2Catalog),
      deltaPreview: null,
    });
  },

  restoreFromHash(hash) {
    const mods = get().catalog?.mods;
    const loadoutBundle = decodeLoadoutFromHash(hash);
    if (loadoutBundle) {
      const currentRivens = new Map(get().rivens.map((r) => [r.id, r]));
      for (const r of loadoutBundle.rivens ?? []) currentRivens.set(r.id, r);
      const currentBuilds = new Map(get().savedBuilds.map((b) => [b.id, b]));
      for (const b of loadoutBundle.builds) {
        currentBuilds.set(b.id, migrateLegacyBuild(normalizeBuildSlots(b), mods));
      }
      const currentLoadouts = new Map(get().loadouts.map((l) => [l.id, l]));
      currentLoadouts.set(loadoutBundle.loadout.id, loadoutBundle.loadout);

      set({
        rivens: Array.from(currentRivens.values()),
        savedBuilds: Array.from(currentBuilds.values()),
        loadouts: Array.from(currentLoadouts.values()),
        activeLoadoutId: loadoutBundle.loadout.id,
        activeView: 'loadouts',
      });
      return true;
    }

    const decoded = decodeBuildBundleFromHash(hash);
    if (!decoded) return false;
    if (decoded.rivens && decoded.rivens.length > 0) {
      const rMap = new Map(get().rivens.map((r) => [r.id, r]));
      for (const r of decoded.rivens) rMap.set(r.id, r);
      set({ rivens: Array.from(rMap.values()) });
    }
    get().setActiveBuild(migrateLegacyBuild(normalizeBuildSlots(decoded.build), mods));
    return true;
  },

  setBuildName(name) {
    const { activeBuild } = get();
    if (!activeBuild) return;
    set({ activeBuild: { ...activeBuild, name, updatedAt: Date.now() } });
  },

  setItemRank(rank) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = { ...activeBuild, itemRank: rank, updatedAt: Date.now() };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  toggleReactorOrCatalyst() {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      hasReactorOrCatalyst: !activeBuild.hasReactorOrCatalyst,
      updatedAt: Date.now(),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  togglePolarityEditMode() {
    set((s) => ({ polarityEditMode: !s.polarityEditMode }));
  },

  cycleSlotPolarity(slotIndex) {
    const { catalog, modularCatalog, activeBuild } = get();
    if (!catalog || !activeBuild) return;
    const item = resolveItemForBuild(catalog, modularCatalog, activeBuild);
    const slot = activeBuild.slots.find((s) => s.slotIndex === slotIndex);
    if (!slot) return;

    let basePolarity: Polarity = 'none';
    if (item) {
      if (slot.kind === 'aura' || slot.kind === 'stance') {
        basePolarity = item.auraOrStancePolarity ?? 'none';
      } else if (slot.kind === 'exilus') {
        basePolarity = item.exilusPolarity ?? 'none';
      } else {
        basePolarity = item.polarities[slot.slotIndex] ?? 'none';
      }
    }

    const current = slot.polarityOverride ?? basePolarity;
    const next = nextPolarity(current);
    get().setSlotPolarity(slotIndex, next);
  },

  setSlotPolarity(slotIndex, polarity) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      updatedAt: Date.now(),
      slots: activeBuild.slots.map((slot) =>
        slot.slotIndex === slotIndex ? { ...slot, polarityOverride: polarity } : slot,
      ),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setSelectedSlotIndex(slotIndex) {
    set({ selectedSlotIndex: slotIndex });
  },

  setStandaloneBuffs(buffs) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      standaloneBuffs: buffs,
      updatedAt: Date.now(),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  clearStandaloneBuffs() {
    get().setStandaloneBuffs(undefined);
  },

  setHelminth(helminth) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      helminth,
      updatedAt: Date.now(),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setArchonShard(shard) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const existing = activeBuild.archonShards ?? [];
    const filtered = existing.filter((s) => s.slotIndex !== shard.slotIndex);
    const nextShards = [...filtered, shard].sort((a, b) => a.slotIndex - b.slotIndex);
    const nextBuild: Build = {
      ...activeBuild,
      archonShards: nextShards,
      updatedAt: Date.now(),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  removeArchonShard(slotIndex) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextShards = (activeBuild.archonShards ?? []).filter(
      (s) => s.slotIndex !== slotIndex,
    );
    const nextBuild: Build = {
      ...activeBuild,
      archonShards: nextShards.length > 0 ? nextShards : undefined,
      updatedAt: Date.now(),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  assignModToSlot(modId, targetSlotIndex) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, selectedSlotIndex, rivens } = get();
    if (!catalog || !activeBuild) return;
    const mod = catalog.mods.find((m) => m.id === modId);
    if (!mod) return;

    const preferredSlot = targetSlotIndex ?? selectedSlotIndex ?? undefined;
    const resolvedSlot = resolveCandidateSlotIndex(activeBuild, mod, preferredSlot);
    const maxStacks = getModMaxStacks(mod);

    const nextBuild: Build = {
      ...activeBuild,
      updatedAt: Date.now(),
      slots: activeBuild.slots.map((slot) => {
        if (slot.slotIndex === resolvedSlot) {
          return {
            ...slot,
            modId: mod.id,
            rivenId: undefined,
            modRank: mod.maxRank,
            activeStacks: maxStacks > 1 ? maxStacks : undefined,
          };
        }
        if (slot.modId === mod.id) {
          return { ...slot, modId: undefined, modRank: undefined, activeStacks: undefined };
        }
        return slot;
      }),
    };

    set({
      activeBuild: nextBuild,
      hoveredCandidate: null,
      formaOptimizationResult: null,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
      deltaPreview: null,
    });
  },

  assignRivenToSlot(rivenId, targetSlotIndex) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, selectedSlotIndex, rivens } = get();
    if (!catalog || !activeBuild) return;
    const riven = rivens.find((r) => r.id === rivenId);
    if (!riven) return;

    let resolvedSlot = targetSlotIndex ?? selectedSlotIndex ?? undefined;
    if (resolvedSlot === undefined || resolvedSlot > 7) {
      const already = activeBuild.slots.find((s) => s.rivenId === riven.id);
      if (already) {
        resolvedSlot = already.slotIndex;
      } else {
        const firstEmpty = activeBuild.slots.find(
          (s) => s.kind === 'main' && !s.modId && !s.rivenId,
        );
        resolvedSlot = firstEmpty ? firstEmpty.slotIndex : 7;
      }
    }

    const nextBuild: Build = {
      ...activeBuild,
      updatedAt: Date.now(),
      slots: activeBuild.slots.map((slot) => {
        if (slot.slotIndex === resolvedSlot) {
          return {
            ...slot,
            modId: undefined,
            rivenId: riven.id,
            modRank: riven.rank,
            activeStacks: undefined,
          };
        }
        // Only one Riven per build
        if (slot.rivenId) {
          return { ...slot, rivenId: undefined, modRank: undefined, activeStacks: undefined };
        }
        return slot;
      }),
    };

    set({
      activeBuild: nextBuild,
      hoveredCandidate: null,
      formaOptimizationResult: null,
      rivenComparisonResult: null,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
      deltaPreview: null,
    });
  },

  swapSlots(sourceSlotIndex, targetSlotIndex) {
    if (sourceSlotIndex === targetSlotIndex) return;
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const sourceSlot = activeBuild.slots.find((s) => s.slotIndex === sourceSlotIndex);
    const targetSlot = activeBuild.slots.find((s) => s.slotIndex === targetSlotIndex);
    if (!sourceSlot || !targetSlot) return;

    const nextBuild: Build = {
      ...activeBuild,
      updatedAt: Date.now(),
      slots: activeBuild.slots.map((slot) => {
        if (slot.slotIndex === sourceSlotIndex) {
          return {
            ...slot,
            modId: targetSlot.modId,
            rivenId: targetSlot.rivenId,
            modRank: targetSlot.modRank,
            activeStacks: targetSlot.activeStacks,
          };
        }
        if (slot.slotIndex === targetSlotIndex) {
          return {
            ...slot,
            modId: sourceSlot.modId,
            rivenId: sourceSlot.rivenId,
            modRank: sourceSlot.modRank,
            activeStacks: sourceSlot.activeStacks,
          };
        }
        return slot;
      }),
    };

    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  removeModFromSlot(slotIndex) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      updatedAt: Date.now(),
      slots: activeBuild.slots.map((slot) =>
        slot.slotIndex === slotIndex
          ? {
              ...slot,
              modId: undefined,
              rivenId: undefined,
              modRank: undefined,
              activeStacks: undefined,
            }
          : slot,
      ),
    };
    set({
      activeBuild: nextBuild,
      formaOptimizationResult: null,
      rivenComparisonResult:
        get().comparedRivenSlotIndex === slotIndex ? null : get().rivenComparisonResult,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setSlotModRank(slotIndex, rank) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      updatedAt: Date.now(),
      slots: activeBuild.slots.map((slot) =>
        slot.slotIndex === slotIndex ? { ...slot, modRank: rank } : slot,
      ),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setSlotActiveStacks(slotIndex, stacks) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!catalog || !activeBuild) return;
    const slot = activeBuild.slots.find((s) => s.slotIndex === slotIndex);
    if (!slot?.modId) return;
    const mod = catalog.mods.find((m) => m.id === slot.modId);
    if (!mod) return;
    const maxStacks = getModMaxStacks(mod);
    if (maxStacks <= 1) return;
    const clamped = Math.max(0, Math.min(maxStacks, Math.round(stacks)));
    const nextBuild: Build = {
      ...activeBuild,
      updatedAt: Date.now(),
      slots: activeBuild.slots.map((s) =>
        s.slotIndex === slotIndex ? { ...s, activeStacks: clamped } : s,
      ),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  assignArcane(slotIndex, arcaneId, rank) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const arcane = arcaneId ? catalog?.arcanes.find((a) => a.id === arcaneId) : undefined;
    const nextBuild: Build = {
      ...activeBuild,
      updatedAt: Date.now(),
      arcanes: activeBuild.arcanes.map((slot) =>
        slot.slotIndex === slotIndex
          ? { ...slot, arcaneId, rank: rank ?? arcane?.maxRank ?? slot.rank }
          : slot,
      ),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setArcaneRank(slotIndex, rank) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      updatedAt: Date.now(),
      arcanes: activeBuild.arcanes.map((slot) =>
        slot.slotIndex === slotIndex ? { ...slot, rank } : slot,
      ),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setSelectedAttackId(attackId) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      selectedAttackId: attackId,
      updatedAt: Date.now(),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setIncarnonChoices(patch) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const current: IncarnonChoices = activeBuild.incarnonChoices ?? { activeForm: 'normal' };
    const nextBuild: Build = {
      ...activeBuild,
      incarnonChoices: { ...current, ...patch },
      updatedAt: Date.now(),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setValenceConfig(valence) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      valence,
      updatedAt: Date.now(),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setConditionalSettings(patch) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!activeBuild) return;
    const nextBuild: Build = {
      ...activeBuild,
      conditionalSettings: { ...activeBuild.conditionalSettings, ...patch },
      updatedAt: Date.now(),
    };
    set({
      activeBuild: nextBuild,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  setEnemyTarget(enemyTarget) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, hoveredCandidate, rivens } = get();
    set({
      enemyTarget,
      calculation: recomputeCalculation(catalog, modularCatalog, activeBuild, enemyTarget, rivens, phase2Catalog),
      deltaPreview: recomputeDeltaPreview(
        catalog,
        modularCatalog,
        activeBuild,
        enemyTarget,
        rivens,
        hoveredCandidate,
        phase2Catalog,
      ),
    });
  },

  updateEnemyTarget(patch) {
    const next = { ...get().enemyTarget, ...patch };
    get().setEnemyTarget(next);
  },

  updateEnemyDebuffs(patch) {
    const current = get().enemyTarget;
    get().setEnemyTarget({
      ...current,
      debuffs: { ...current.debuffs, ...patch },
    });
  },

  setHoveredCandidate(hoveredCandidate) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    const deltaPreview = recomputeDeltaPreview(
      catalog,
      modularCatalog,
      activeBuild,
      enemyTarget,
      rivens,
      hoveredCandidate,
      phase2Catalog,
    );
    set({ hoveredCandidate, deltaPreview });
  },

  async saveCurrentBuild() {
    const { activeBuild } = get();
    if (!activeBuild) return null;
    const saved = await saveBuildToDb(activeBuild);
    const savedBuilds = await getAllBuildsFromDb();
    set({ activeBuild: saved, savedBuilds });
    return saved;
  },

  loadBuildById(id) {
    const found = get().savedBuilds.find((b) => b.id === id);
    if (found) {
      get().setActiveBuild(structuredClone(found));
      set({ activeView: 'builder' });
    }
  },

  async duplicateSavedBuild(build) {
    await duplicateBuildInDb(build);
    const savedBuilds = await getAllBuildsFromDb();
    set({ savedBuilds });
  },

  async deleteSavedBuild(id) {
    await deleteBuildFromDb(id);
    const savedBuilds = await getAllBuildsFromDb();
    set({ savedBuilds });
  },

  async saveRiven(riven) {
    if (typeof indexedDB !== 'undefined') {
      await saveRivenToDb(riven);
      const rivens = await getAllRivensFromDb();
      const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget } = get();
      set({
        rivens,
        calculation: recomputeCalculation(catalog, modularCatalog, activeBuild, enemyTarget, rivens, phase2Catalog),
      });
      return riven;
    }
    const existing = get().rivens.filter((r) => r.id !== riven.id);
    const nextRivens = [...existing, riven];
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget } = get();
    set({
      rivens: nextRivens,
      calculation: recomputeCalculation(catalog, modularCatalog, activeBuild, enemyTarget, nextRivens, phase2Catalog),
    });
    return riven;
  },

  async deleteRiven(id) {
    if (typeof indexedDB !== 'undefined') {
      await deleteRivenFromDb(id);
      const rivens = await getAllRivensFromDb();
      const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget } = get();
      set({
        rivens,
        calculation: recomputeCalculation(catalog, modularCatalog, activeBuild, enemyTarget, rivens, phase2Catalog),
      });
      return;
    }
    const nextRivens = get().rivens.filter((r) => r.id !== id);
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget } = get();
    set({
      rivens: nextRivens,
      calculation: recomputeCalculation(catalog, modularCatalog, activeBuild, enemyTarget, nextRivens, phase2Catalog),
    });
  },

  setActiveLoadoutId(id) {
    set({ activeLoadoutId: id });
  },

  async saveLoadout(loadout) {
    const stamped: Loadout = { ...loadout, updatedAt: Date.now() };
    if (typeof indexedDB !== 'undefined') {
      await saveLoadoutToDb(stamped);
      const loadouts = await getAllLoadoutsFromDb();
      set({ loadouts, activeLoadoutId: stamped.id });
      return stamped;
    }
    const existing = get().loadouts.filter((l) => l.id !== stamped.id);
    set({ loadouts: [stamped, ...existing], activeLoadoutId: stamped.id });
    return stamped;
  },

  async deleteLoadout(id) {
    if (typeof indexedDB !== 'undefined') {
      await deleteLoadoutFromDb(id);
      const loadouts = await getAllLoadoutsFromDb();
      set({
        loadouts,
        activeLoadoutId: get().activeLoadoutId === id ? null : get().activeLoadoutId,
      });
      return;
    }
    const next = get().loadouts.filter((l) => l.id !== id);
    set({
      loadouts: next,
      activeLoadoutId: get().activeLoadoutId === id ? null : get().activeLoadoutId,
    });
  },

  async runFormaOptimizer(options) {
    const { catalog, modularCatalog, activeBuild, rivens } = get();
    if (!catalog || !activeBuild) return null;
    const item = resolveItemForBuild(catalog, modularCatalog, activeBuild);
    if (!item) return null;

    const { modsById, rivensById } = buildModsAndArcanesMaps(catalog, rivens);

    set({
      isOptimizingForma: true,
      formaOptimizerError: null,
      formaOptimizationResult: null,
    });

    try {
      const response = await sendWorkerRequest({
        type: 'optimize_forma',
        payload: {
          item,
          build: activeBuild,
          modsById,
          rivensById,
          options,
        },
      });

      if (response.type === 'optimize_forma' && response.ok) {
        set({
          isOptimizingForma: false,
          formaOptimizationResult: response.result,
        });
        return response.result;
      }
      if (!response.ok) {
        set({
          isOptimizingForma: false,
          formaOptimizerError: response.error,
        });
      } else {
        set({ isOptimizingForma: false });
      }
      return null;
    } catch (err) {
      set({
        isOptimizingForma: false,
        formaOptimizerError: err instanceof Error ? err.message : 'Forma optimization failed',
      });
      return null;
    }
  },

  applyFormaPolarities(resultArg) {
    const result = resultArg ?? get().formaOptimizationResult;
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!result || !activeBuild) return;

    const nextBuild: Build = {
      ...activeBuild,
      slots: result.optimizedSlots.map((s) => ({ ...s })),
      updatedAt: Date.now(),
    };

    set({
      activeBuild: nextBuild,
      formaOptimizationResult: null,
      calculation: recomputeCalculation(catalog, modularCatalog, nextBuild, enemyTarget, rivens, phase2Catalog),
    });
  },

  clearFormaResult() {
    set({ formaOptimizationResult: null, formaOptimizerError: null });
  },

  async runRivenComparison(slotIndex, rivenIdArg) {
    const { catalog, modularCatalog, phase2Catalog, activeBuild, enemyTarget, rivens } = get();
    if (!catalog || !activeBuild) return null;
    const slot = activeBuild.slots.find((s) => s.slotIndex === slotIndex);
    const rivenId = rivenIdArg ?? slot?.rivenId;
    const riven = rivenId ? rivens.find((r) => r.id === rivenId) : undefined;
    if (!riven) return null;

    const resolved = buildEngineContext(
      catalog,
      modularCatalog,
      activeBuild,
      enemyTarget,
      rivens,
      phase2Catalog,
    );
    if (!resolved) return null;

    set({
      isComparingRiven: true,
      comparedRivenSlotIndex: slotIndex,
      rivenComparisonError: null,
      rivenComparisonResult: null,
    });

    try {
      const response = await sendWorkerRequest({
        type: 'evaluate_riven_vs_normal',
        payload: {
          context: resolved.ctx,
          slotIndex,
          candidateMods: catalog.mods,
          riven,
        },
      });

      if (response.type === 'evaluate_riven_vs_normal' && response.ok) {
        set({
          isComparingRiven: false,
          rivenComparisonResult: response.result,
        });
        return response.result;
      }
      if (!response.ok) {
        set({
          isComparingRiven: false,
          rivenComparisonError: response.error,
        });
      } else {
        set({ isComparingRiven: false });
      }
      return null;
    } catch (err) {
      set({
        isComparingRiven: false,
        rivenComparisonError: err instanceof Error ? err.message : 'Riven comparison failed',
      });
      return null;
    }
  },

  clearRivenComparison() {
    set({
      rivenComparisonResult: null,
      comparedRivenSlotIndex: null,
      rivenComparisonError: null,
    });
  },

  async hydrateMarketData(options) {
    if (get().marketHydrated && !options?.force) return;

    const [slugMap, ownedRes, cacheRes] = await Promise.all([
      loadMarketSlugMap(),
      typeof indexedDB !== 'undefined'
        ? getAllOwnedKeysFromDb().catch(() => [] as string[])
        : Promise.resolve([] as string[]),
      typeof indexedDB !== 'undefined'
        ? getAllCachedPricesFromDb().catch(() => [] as CachedPriceEntry[])
        : Promise.resolve([] as CachedPriceEntry[]),
    ]);

    const mergedPrices: Record<string, CachedPriceEntry> = { ...get().marketPrices };
    for (const entry of cacheRes) {
      mergedPrices[entry.slug] = entry;
    }

    const ownedSet = new Set<string>([...get().marketOwnedKeys, ...ownedRes]);
    set({
      marketSlugMap: slugMap ?? get().marketSlugMap,
      marketPrices: mergedPrices,
      marketOwnedKeys: Array.from(ownedSet),
      marketHydrated: true,
    });
  },

  async toggleMarketOwned(key) {
    const current = get().marketOwnedKeys;
    const exists = current.includes(key);
    const nextOwned = !exists;
    const nextKeys = nextOwned
      ? [...current, key]
      : current.filter((item) => item !== key);
    set({ marketOwnedKeys: nextKeys });

    if (typeof indexedDB !== 'undefined') {
      try {
        await setOwnedItemInDb(key, nextOwned);
      } catch {
        // Ignore persistence errors in restricted contexts
      }
    }
  },

  async refreshMarketPrices(requests, options) {
    const adapter = getPlatformAdapter();
    const force = options?.force ?? false;

    if (adapter.kind === 'web') {
      if (!force) return;
      set({ marketIsRefreshing: true, marketError: null });
      try {
        const snapshot = await loadPriceSnapshot();
        if (!snapshot) {
          set({ marketError: 'Unable to refresh market snapshot' });
          return;
        }
        const currentPrices = get().marketPrices;
        const updatedEntries = mergeSnapshotIntoCache(currentPrices, snapshot);
        if (updatedEntries.length > 0) {
          const nextPrices: Record<string, CachedPriceEntry> = { ...currentPrices };
          for (const entry of updatedEntries) {
            nextPrices[entry.slug] = entry;
          }
          set({
            marketPrices: nextPrices,
            marketSnapshotGeneratedAt: snapshot.generatedAt,
          });
          if (typeof indexedDB !== 'undefined') {
            await upsertCachedPricesInDb(updatedEntries).catch(() => {});
          }
        } else {
          set({ marketSnapshotGeneratedAt: snapshot.generatedAt });
        }
      } catch (err) {
        set({
          marketError: err instanceof Error ? err.message : 'Failed to refresh market snapshot',
        });
      } finally {
        set({ marketIsRefreshing: false });
      }
      return;
    }

    const currentPrices = get().marketPrices;
    const seen = new Set<string>();
    const toFetch: LivePriceRequest[] = [];
    for (const req of requests) {
      if (!req.slug) continue;
      const dedupeKey = `${req.slug}:${req.targetRank ?? ''}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      if (force || isPriceEntryStale(currentPrices[req.slug])) {
        toFetch.push(req);
      }
    }

    if (toFetch.length === 0) return;

    set({ marketIsRefreshing: true, marketError: null });
    try {
      const results = await adapter.fetchLiveMarketPrices(toFetch);
      const updatedEntries = mergeLiveResultsIntoCache(get().marketPrices, results);
      if (updatedEntries.length > 0) {
        const nextPrices: Record<string, CachedPriceEntry> = { ...get().marketPrices };
        for (const entry of updatedEntries) {
          nextPrices[entry.slug] = entry;
        }
        set({ marketPrices: nextPrices });
        if (typeof indexedDB !== 'undefined') {
          await upsertCachedPricesInDb(updatedEntries).catch(() => {});
        }
      }
    } catch (err) {
      set({
        marketError: err instanceof Error ? err.message : 'Failed to fetch live market prices',
      });
    } finally {
      set({ marketIsRefreshing: false });
    }
  },
}));
