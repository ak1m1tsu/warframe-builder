// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as Tooltip from '@radix-ui/react-tooltip';
import React from 'react';
import type {
  Arcane,
  Build,
  GameDataBundle,
  Item,
  Loadout,
  Mod,
  Riven,
  WarframeItem,
  WeaponItem,
} from '@wf-builder/data';
import {
  DEFAULT_DAMAGE30_CONFIG,
  type CachedPriceEntry,
  type MarketSlugMap,
} from '@wf-builder/engine';

// jsdom lacks ResizeObserver required by @radix-ui/react-slider
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const mockRuntime = { isTauri: false };

vi.mock('../src/lib/platform/adapter', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/platform/adapter')>('../src/lib/platform/adapter'); // eslint-disable-line @typescript-eslint/consistent-type-imports
  return {
    ...actual,
    isTauriRuntime: () => mockRuntime.isTauri,
    getPlatformAdapter: () => ({
      ...actual.getPlatformAdapter(),
      kind: mockRuntime.isTauri ? 'desktop' : 'web',
      fetchLiveMarketPrices: vi.fn(async () => []),
      fetchMarketSnapshot: vi.fn(async () => null),
    }),
  };
});

vi.mock('@dnd-kit/core', async () => {
  const actual = await vi.importActual<typeof import('@dnd-kit/core')>('@dnd-kit/core'); // eslint-disable-line @typescript-eslint/consistent-type-imports
  return {
    ...actual,
    useDraggable: () => ({
      attributes: {},
      listeners: {},
      setNodeRef: () => {},
      transform: null,
      isDragging: false,
    }),
    useDroppable: () => ({
      setNodeRef: () => {},
      isOver: false,
    }),
  };
});

import { StatPanel } from '../src/features/builder/StatPanel';
import { ModSlotCard } from '../src/features/builder/ModSlotCard';
import { BuildCardExportModal } from '../src/features/export/BuildCardExportModal';
import { LoadoutExportModal } from '../src/features/export/LoadoutExportModal';
import { createDefaultEnemyTarget, createEmptyBuild } from '../src/lib/data/loader';
import { useBuilderStore } from '../src/store/useBuilderStore';

const testWarframe: WarframeItem = {
  id: 'wf-excalibur-prime',
  uniqueName: '/Lotus/Powersuits/Excalibur/ExcaliburPrime',
  name: 'Excalibur Prime',
  category: 'warframe',
  subCategory: 'Warframe',
  masteryReq: 0,
  maxRank: 30,
  polarities: ['none', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  auraOrStancePolarity: 'madurai',
  arcaneSlots: 2,
  i18nKey: 'warframe.excalibur_prime',
  passive: { description: 'Sword bonus' },
  sourceRef: {},
  baseStats: { health: 270, shield: 270, armor: 240, energy: 100, sprintSpeed: 1 },
  rank30Stats: { health: 370, shield: 370, armor: 240, energy: 150, sprintSpeed: 1 },
  abilities: [],
};

const testRifle: WeaponItem = {
  id: 'wp-braton-prime',
  uniqueName: '/Lotus/Weapons/Tenno/Rifle/BratonPrime',
  name: 'Braton Prime',
  category: 'primary',
  subCategory: 'Rifle',
  masteryReq: 8,
  maxRank: 30,
  polarities: ['madurai', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  arcaneSlots: 1,
  i18nKey: 'weapon.braton_prime',
  sourceRef: {},
  gunCo: { directScaling: 'additive', radialAffected: false, source: 'test' },
  attacks: [
    {
      id: 'primary-attack',
      name: 'Primary',
      modeGroup: 'normal',
      damage: { impact: 10, puncture: 20, slash: 30 },
      critChance: 0.25,
      critMultiplier: 2.0,
      statusChance: 0.2,
      multishot: 1,
      fireRate: 5,
      magazineSize: 75,
      reloadTime: 2.0,
      triggerType: 'auto',
    },
  ],
};

const pricedMod: Mod = {
  id: 'mod-serration',
  uniqueName: '/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod',
  name: 'Serration',
  category: 'primary',
  compatibleWeaponTypes: ['Rifle'],
  rarity: 'uncommon',
  polarity: 'madurai',
  baseDrain: 4,
  maxRank: 10,
  isAura: false,
  isStance: false,
  isExilus: false,
  i18nKey: 'mod.serration',
  effects: [],
  rawDescription: '+165% Damage',
};

const fallbackMod: Mod = {
  id: 'mod-primed-cryo',
  uniqueName: '/Lotus/Upgrades/Mods/Rifle/PrimedCryoRounds',
  name: 'Primed Cryo Rounds',
  category: 'primary',
  compatibleWeaponTypes: ['Rifle'],
  rarity: 'legendary',
  polarity: 'vazarin',
  baseDrain: 6,
  maxRank: 10,
  isAura: false,
  isStance: false,
  isExilus: false,
  i18nKey: 'mod.primed_cryo_rounds',
  effects: [],
  rawDescription: '+165% Cold',
};

const noDataMod: Mod = {
  id: 'mod-obscure',
  uniqueName: '/Lotus/Upgrades/Mods/Rifle/ObscureMod',
  name: 'Obscure Mod',
  category: 'primary',
  compatibleWeaponTypes: ['Rifle'],
  rarity: 'rare',
  polarity: 'naramon',
  baseDrain: 4,
  maxRank: 5,
  isAura: false,
  isStance: false,
  isExilus: false,
  i18nKey: 'mod.obscure',
  effects: [],
  rawDescription: '+15% Reload',
};

const testRiven: Riven = {
  id: 'riven-braton-1',
  name: 'Braton Crita-Visi',
  weaponFamily: 'Braton',
  masteryReq: 8,
  polarity: 'madurai',
  rank: 8,
  drain: 18,
  rerolls: 0,
  stats: [{ stat: 'critChance', value: 1.5, isNegative: false }],
};

const testArcane: Arcane = {
  id: 'arcane-merciless',
  uniqueName: '/Lotus/Upgrades/CosmeticEnhancers/PrimaryMerciless',
  name: 'Primary Merciless',
  slotType: 'primary',
  rarity: 'rare',
  maxRank: 5,
  i18nKey: 'arcane.primary_merciless',
  rawDescription: 'On Kill increase damage.',
  effects: [],
};

const testBundle: GameDataBundle = {
  manifest: {
    version: 'test',
    generatedAt: '2026-12-24T00:00:00Z',
    counts: { warframes: 1, weapons: 1, mods: 3, arcanes: 1 },
    shards: {},
  },
  warframes: [testWarframe],
  weapons: [testRifle],
  mods: [pricedMod, fallbackMod, noDataMod],
  arcanes: [testArcane],
  damage30: DEFAULT_DAMAGE30_CONFIG,
};

const testSlugMap: MarketSlugMap = {
  schemaVersion: 1,
  updatedAt: '2026-12-24T00:00:00Z',
  warframes: {},
  weapons: {
    'wp-braton-prime': 'braton_prime_set',
  },
  mods: {
    'mod-serration': 'serration',
    'mod-primed-cryo': 'primed_cryo_rounds',
    'mod-obscure': 'obscure_mod',
  },
  arcanes: {
    'arcane-merciless': 'primary_merciless',
  },
};

const testPrices: Record<string, CachedPriceEntry> = {
  braton_prime_set: {
    slug: 'braton_prime_set',
    source: 'snapshot',
    fetchedAt: Date.now() - 120_000,
    price: 25,
    sampleCount: 12,
  },
  serration: {
    slug: 'serration',
    source: 'snapshot',
    fetchedAt: Date.now() - 120_000,
    ranks: { '10': 50 },
    rankSamples: { '10': 8 },
  },
  primed_cryo_rounds: {
    slug: 'primed_cryo_rounds',
    source: 'snapshot',
    fetchedAt: Date.now() - 120_000,
    // Intentionally only R0 so requesting R10 triggers rank fallback
    ranks: { '0': 40 },
    rankSamples: { '0': 5 },
  },
  primary_merciless: {
    slug: 'primary_merciless',
    source: 'snapshot',
    fetchedAt: Date.now() - 120_000,
    ranks: { '5': 30 },
    rankSamples: { '5': 10 },
  },
};

function makePricedWeaponBuild(): Build {
  const build = createEmptyBuild(testRifle);
  build.slots = build.slots.map((slot) => {
    if (slot.slotIndex === 0) return { ...slot, modId: pricedMod.id, modRank: 10 };
    if (slot.slotIndex === 1) return { ...slot, modId: fallbackMod.id, modRank: 10 };
    if (slot.slotIndex === 2) return { ...slot, modId: noDataMod.id, modRank: 5 };
    if (slot.slotIndex === 3) return { ...slot, rivenId: testRiven.id };
    return slot;
  });
  build.arcanes = [{ slotIndex: 0, arcaneId: testArcane.id, rank: 5 }];
  return build;
}

function wrapTooltip(node: React.ReactElement) {
  return <Tooltip.Provider delayDuration={0}>{node}</Tooltip.Provider>;
}

describe('Market Price UI Surfaces', () => {
  beforeEach(() => {
    mockRuntime.isTauri = false;
    useBuilderStore.setState({
      catalog: testBundle,
      modularCatalog: null,
      localeStrings: {},
      activeBuild: makePricedWeaponBuild(),
      rivens: [testRiven],
      calculation: null,
      enemyTarget: createDefaultEnemyTarget(),
      marketSlugMap: testSlugMap,
      marketPrices: testPrices,
      marketOwnedKeys: [],
      marketSnapshotGeneratedAt: new Date(Date.now() - 120_000).toISOString(),
      marketIsRefreshing: false,
      marketError: null,
      marketHydrated: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('StatPanel renders Build Price breakdown, statuses, fallback, WFM link, and owned toggle updates remaining cost', () => {
    render(wrapTooltip(<StatPanel />));

    // Full value = 25 (Braton Prime) + 50 (Serration R10) + 40 (Primed Cryo fallback R0) + 30 (Merciless R5) = 145p
    expect(screen.getByText('Build Price')).toBeTruthy();
    expect(screen.getAllByText('145p').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('+1 unpriced').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('No data')).toBeTruthy();
    expect(screen.getByText('Untradeable')).toBeTruthy();
    expect(screen.getByText('R0')).toBeTruthy();

    // WFM item link exists
    const link = screen.getByRole('link', { name: /View Serration on warframe\.market/i });
    expect(link.getAttribute('href')).toBe('https://warframe.market/items/serration');
    expect(link.getAttribute('target')).toBe('_blank');

    // Toggle owned checkbox on Serration (50p) -> remaining cost becomes 95p while full value stays 145p
    const serrationCheckbox = screen.getByRole('checkbox', { name: 'Mark Serration as owned' });
    fireEvent.click(serrationCheckbox);

    expect(useBuilderStore.getState().marketOwnedKeys).toContain('mod:mod-serration');
    expect(screen.getByText('95p')).toBeTruthy();
    expect(screen.getAllByText('145p').length).toBeGreaterThanOrEqual(2);
  });

  it('StatPanel shows manual Fetch/Refresh button on both web and desktop and does not auto-fetch on mount', () => {
    const origRefresh = useBuilderStore.getState().refreshMarketPrices;
    const refreshMock = vi.fn().mockResolvedValue(undefined);
    useBuilderStore.setState({ refreshMarketPrices: refreshMock });

    try {
      mockRuntime.isTauri = false;
      const { rerender } = render(wrapTooltip(<StatPanel />));
      expect(refreshMock).not.toHaveBeenCalled();
      const webButton = screen.getByRole('button', { name: /Refresh/i });
      fireEvent.click(webButton);
      expect(refreshMock).toHaveBeenCalledTimes(1);
      expect(refreshMock).toHaveBeenCalledWith(expect.any(Array), { force: true });

      mockRuntime.isTauri = true;
      useBuilderStore.setState({ marketPrices: {}, marketSnapshotGeneratedAt: null });
      rerender(wrapTooltip(<StatPanel />));
      expect(screen.getByRole('button', { name: /Fetch prices/i })).toBeTruthy();
      expect(refreshMock).toHaveBeenCalledTimes(1);
    } finally {
      useBuilderStore.setState({ refreshMarketPrices: origRefresh });
    }
  });

  it('ModSlotCard renders compact Platinum badges for priced, fallback rank, no_data, and untradeable', () => {
    const baseSlot = {
      slotIndex: 0,
      kind: 'main' as const,
      modId: pricedMod.id,
      modRank: 10,
    };
    const commonProps = {
      slot: baseSlot,
      mod: pricedMod,
      slotPolarity: 'madurai' as const,
      localeStrings: {},
      polarityEditMode: false,
      isSelected: false,
      onSelect: () => {},
      onCyclePolarity: () => {},
      onRemove: () => {},
      onRankChange: () => {},
      label: 'Slot 1',
    };

    const { rerender } = render(
      wrapTooltip(
        <ModSlotCard
          {...commonProps}
          priceBadge={{
            price: 50,
            status: 'priced',
            isFallbackRank: false,
            usedRank: 10,
            wfmUrl: 'https://warframe.market/items/serration',
          }}
        />,
      ),
    );
    expect(screen.getByText('50p')).toBeTruthy();

    rerender(
      wrapTooltip(
        <ModSlotCard
          {...commonProps}
          priceBadge={{
            price: 40,
            status: 'priced',
            isFallbackRank: true,
            usedRank: 0,
            wfmUrl: 'https://warframe.market/items/primed_cryo_rounds',
          }}
        />,
      ),
    );
    expect(screen.getByText('~40p')).toBeTruthy();
    expect(screen.getByText('R0')).toBeTruthy();

    rerender(
      wrapTooltip(
        <ModSlotCard
          {...commonProps}
          priceBadge={{
            price: null,
            status: 'no_data',
            isFallbackRank: false,
            wfmUrl: 'https://warframe.market/items/obscure_mod',
          }}
        />,
      ),
    );
    expect(screen.getByText('—')).toBeTruthy();

    rerender(
      wrapTooltip(
        <ModSlotCard
          {...commonProps}
          priceBadge={{
            price: null,
            status: 'untradeable',
            isFallbackRank: false,
            wfmUrl: null,
          }}
        />,
      ),
    );
    expect(screen.getByText('NT')).toBeTruthy();
  });

  it('BuildCardExportModal keeps "Include build price" unchecked by default, fetches prices when enabled, and toggles price strip', () => {
    const origRefresh = useBuilderStore.getState().refreshMarketPrices;
    const refreshMock = vi.fn().mockResolvedValue(undefined);
    useBuilderStore.setState({ refreshMarketPrices: refreshMock, marketSnapshotGeneratedAt: null });

    try {
      render(wrapTooltip(<BuildCardExportModal open onOpenChange={() => {}} />));

      const checkbox = screen.getByRole('checkbox', { name: 'Include build price' }) as HTMLInputElement;
      expect(checkbox.checked).toBe(false);
      expect(screen.queryByText('Full Build Value:')).toBeNull();
      expect(refreshMock).not.toHaveBeenCalled();

      fireEvent.click(checkbox);
      expect(checkbox.checked).toBe(true);
      expect(refreshMock).toHaveBeenCalledTimes(1);
      expect(refreshMock).toHaveBeenCalledWith(expect.any(Array), { force: true });
      expect(screen.getByText(/Full Build Value:/i)).toBeTruthy();
      expect(screen.getAllByText('145p').length).toBeGreaterThanOrEqual(2);

      fireEvent.click(checkbox);
      expect(screen.queryByText(/Full Build Value:/i)).toBeNull();
    } finally {
      useBuilderStore.setState({ refreshMarketPrices: origRefresh });
    }
  });

  it('LoadoutExportModal keeps "Include build price" unchecked by default, fetches prices when enabled, and toggles loadout price strip', () => {
    const origRefresh = useBuilderStore.getState().refreshMarketPrices;
    const refreshMock = vi.fn().mockResolvedValue(undefined);
    useBuilderStore.setState({ refreshMarketPrices: refreshMock, marketSnapshotGeneratedAt: null });

    const build = makePricedWeaponBuild();
    const buildsById: Record<string, Build> = { [build.id]: build };
    const itemsById: Record<string, Item> = {
      [testRifle.id]: testRifle,
      [testWarframe.id]: testWarframe,
    };
    const loadout: Loadout = {
      id: 'loadout-1',
      schemaVersion: 1,
      name: 'Test Loadout',
      updatedAt: Date.now(),
      primaryBuildId: build.id,
      activeAbilityBuffs: [],
    };

    try {
      render(
        wrapTooltip(
          <LoadoutExportModal
            open
            onOpenChange={() => {}}
            loadout={loadout}
            buildsById={buildsById}
            itemsById={itemsById}
            modsById={new Map([[pricedMod.id, pricedMod], [fallbackMod.id, fallbackMod], [noDataMod.id, noDataMod]])}
            rivensById={new Map([[testRiven.id, testRiven]])}
            arcanesById={new Map([[testArcane.id, testArcane]])}
            loadoutEval={null}
            combinedDps={0}
            enemyTarget={createDefaultEnemyTarget()}
            localeStrings={{}}
          />,
        ),
      );

      const checkbox = screen.getByRole('checkbox', { name: 'Include build price' }) as HTMLInputElement;
      expect(checkbox.checked).toBe(false);
      expect(screen.queryByText(/Full Loadout Value:/i)).toBeNull();
      expect(refreshMock).not.toHaveBeenCalled();

      fireEvent.click(checkbox);
      expect(checkbox.checked).toBe(true);
      expect(refreshMock).toHaveBeenCalledTimes(1);
      expect(refreshMock).toHaveBeenCalledWith(expect.any(Array), { force: true });
      expect(screen.getByText(/Full Loadout Value:/i)).toBeTruthy();
      expect(screen.getAllByText('145p').length).toBeGreaterThanOrEqual(2);

      fireEvent.click(checkbox);
      expect(screen.queryByText(/Full Loadout Value:/i)).toBeNull();
    } finally {
      useBuilderStore.setState({ refreshMarketPrices: origRefresh });
    }
  });
});
