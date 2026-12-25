// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import * as Tooltip from '@radix-ui/react-tooltip';
import React from 'react';
import type {
  Build,
  GameDataBundle,
  Loadout,
  Mod,
  WarframeItem,
  WeaponItem,
} from '@wf-builder/data';
import { DEFAULT_DAMAGE30_CONFIG } from '@wf-builder/engine';
import modsSnapshot from '@wf-builder/data/snapshot/mods.json';
import weaponsSnapshot from '@wf-builder/data/snapshot/weapons.json';
import warframesSnapshot from '@wf-builder/data/snapshot/warframes.json';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

vi.mock('@dnd-kit/core', async () => {
  const actual = await vi.importActual<typeof import('@dnd-kit/core')>('@dnd-kit/core');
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

import { ModSlotCard } from '../src/features/builder/ModSlotCard';
import { ModSearchPanel, isModCompatible } from '../src/features/builder/ModSearchPanel';
import { ExternalBuffsDrawer } from '../src/features/builder/ExternalBuffsDrawer';
import { LoadoutsPage } from '../src/features/loadouts/LoadoutsPage';
import { createEmptyBuild, migrateLegacyBuild } from '../src/lib/data/loader';
import { useBuilderStore } from '../src/store/useBuilderStore';

const snapshotMods = modsSnapshot as unknown as Mod[];
const snapshotWeapons = weaponsSnapshot as unknown as WeaponItem[];
const snapshotWarframes = warframesSnapshot as unknown as WarframeItem[];

const kuvaSobek = snapshotWeapons.find((w) => w.name === 'Kuva Sobek')!;
const burstonPrime = snapshotWeapons.find((w) => w.name === 'Burston Prime')!;
const burstonBase = snapshotWeapons.find((w) => w.name === 'Burston')!;
const voltPrime = snapshotWarframes.find((w) => w.name === 'Volt Prime')!;
const galvChamber = snapshotMods.find((m) => m.name === 'Galvanized Chamber')!;
const galvAptitude = snapshotMods.find((m) => m.name === 'Galvanized Aptitude')!;
const bloodRush = snapshotMods.find((m) => m.name === 'Blood Rush')!;
const acidShells = snapshotMods.find((m) => m.name === 'Acid Shells')!;
const clipDelegation = snapshotMods.find((m) => m.name === 'Clip Delegation')!;
const shockTrooper = snapshotMods.find((m) => m.name === 'Shock Trooper')!;
const gildedTruth = snapshotMods.find((m) => m.name === 'Gilded Truth')!;

const testBundle: GameDataBundle = {
  manifest: {
    version: 'test',
    generatedAt: '2026-01-01T00:00:00Z',
    shards: {},
    counts: {
      warframes: snapshotWarframes.length,
      weapons: snapshotWeapons.length,
      mods: snapshotMods.length,
      arcanes: 0,
    },
  },
  warframes: snapshotWarframes,
  weapons: snapshotWeapons,
  mods: snapshotMods,
  arcanes: [],
  damage30: DEFAULT_DAMAGE30_CONFIG,
};

function resetStore(activeBuild?: Build, extra?: { savedBuilds?: Build[]; loadouts?: Loadout[]; activeLoadoutId?: string | null }) {
  useBuilderStore.setState({
    catalog: testBundle,
    modularCatalog: null,
    phase2Catalog: null,
    localeStrings: {},
    activeBuild: activeBuild ?? createEmptyBuild(burstonPrime),
    savedBuilds: extra?.savedBuilds ?? [],
    loadouts: extra?.loadouts ?? [],
    activeLoadoutId: extra?.activeLoadoutId ?? null,
    rivens: [],
    selectedSlotIndex: null,
    hoveredCandidate: null,
    deltaPreview: null,
  });
}

afterEach(() => {
  cleanup();
});

describe('Track 1 — Per-Mod activeStacks & Legacy Migration', () => {
  beforeEach(() => {
    resetStore(createEmptyBuild(burstonPrime));
  });

  it('createEmptyBuild omits legacy galvanizedStacks', () => {
    const build = createEmptyBuild(burstonPrime);
    expect('galvanizedStacks' in build.conditionalSettings).toBe(false);
    expect(build.conditionalSettings.galvanizedStacks).toBeUndefined();
  });

  it('defaults newly equipped stacking mods to maxStacks, excludes combo_multiplier, clamps, swaps, and clears', () => {
    const store = useBuilderStore.getState();

    // Galvanized Chamber maxStacks = 5
    store.assignModToSlot(galvChamber.id, 0);
    expect(useBuilderStore.getState().activeBuild?.slots.find((s) => s.slotIndex === 0)?.activeStacks).toBe(5);

    // Galvanized Aptitude maxStacks = 2
    store.assignModToSlot(galvAptitude.id, 1);
    expect(useBuilderStore.getState().activeBuild?.slots.find((s) => s.slotIndex === 1)?.activeStacks).toBe(2);

    // Clamping
    store.setSlotActiveStacks(0, 99);
    expect(useBuilderStore.getState().activeBuild?.slots.find((s) => s.slotIndex === 0)?.activeStacks).toBe(5);
    store.setSlotActiveStacks(0, -3);
    expect(useBuilderStore.getState().activeBuild?.slots.find((s) => s.slotIndex === 0)?.activeStacks).toBe(0);
    store.setSlotActiveStacks(0, 3);
    expect(useBuilderStore.getState().activeBuild?.slots.find((s) => s.slotIndex === 0)?.activeStacks).toBe(3);

    // Swapping preserves activeStacks with its mod
    store.swapSlots(0, 2);
    expect(useBuilderStore.getState().activeBuild?.slots.find((s) => s.slotIndex === 0)?.activeStacks).toBeUndefined();
    expect(useBuilderStore.getState().activeBuild?.slots.find((s) => s.slotIndex === 2)?.activeStacks).toBe(3);

    // Removing clears activeStacks
    store.removeModFromSlot(2);
    expect(useBuilderStore.getState().activeBuild?.slots.find((s) => s.slotIndex === 2)?.activeStacks).toBeUndefined();

    // Blood Rush (combo_multiplier) does not get activeStacks
    const melee = snapshotWeapons.find((w) => w.category === 'melee')!;
    useBuilderStore.getState().selectItem(melee.id);
    useBuilderStore.getState().assignModToSlot(bloodRush.id, 0);
    expect(useBuilderStore.getState().activeBuild?.slots.find((s) => s.slotIndex === 0)?.activeStacks).toBeUndefined();
  });

  it('migrates legacy galvanizedStacks to per-slot activeStacks and omits galvanizedStacks', () => {
    const base = createEmptyBuild(burstonPrime);
    const legacyBuild: Build = {
      ...base,
      slots: base.slots.map((s) => {
        if (s.slotIndex === 0) return { ...s, modId: galvChamber.id, modRank: 10 };
        if (s.slotIndex === 1) return { ...s, modId: galvAptitude.id, modRank: 10 };
        if (s.slotIndex === 2) return { ...s, modId: galvChamber.id, modRank: 10, activeStacks: 1 };
        return s;
      }),
      conditionalSettings: {
        ...base.conditionalSettings,
        galvanizedStacks: 3,
      },
    };

    const migrated = migrateLegacyBuild(legacyBuild, snapshotMods);
    expect('galvanizedStacks' in migrated.conditionalSettings).toBe(false);
    // Galvanized Chamber capped at 5 -> 3
    expect(migrated.slots.find((s) => s.slotIndex === 0)?.activeStacks).toBe(3);
    // Galvanized Aptitude capped at 2 -> min(2, 3) = 2
    expect(migrated.slots.find((s) => s.slotIndex === 1)?.activeStacks).toBe(2);
    // Explicit activeStacks preserved
    expect(migrated.slots.find((s) => s.slotIndex === 2)?.activeStacks).toBe(1);

    // Also verifies store.setActiveBuild migrates automatically
    useBuilderStore.getState().setActiveBuild(legacyBuild);
    const inStore = useBuilderStore.getState().activeBuild!;
    expect('galvanizedStacks' in inStore.conditionalSettings).toBe(false);
    expect(inStore.slots.find((s) => s.slotIndex === 0)?.activeStacks).toBe(3);
    expect(inStore.slots.find((s) => s.slotIndex === 1)?.activeStacks).toBe(2);
  });

  it('ModSlotCard renders inline stack stepper, dims when conditionals off, and stops click propagation', () => {
    const onSelect = vi.fn();
    const onActiveStacksChange = vi.fn();
    const slot = { slotIndex: 0, kind: 'main' as const, modId: galvChamber.id, modRank: 10, activeStacks: 3 };

    const { rerender } = render(
      <Tooltip.Provider>
        <ModSlotCard
          slot={slot}
          mod={galvChamber}
          slotPolarity="madurai"
          localeStrings={{}}
          polarityEditMode={false}
          isSelected={false}
          onSelect={onSelect}
          onCyclePolarity={() => {}}
          onRemove={() => {}}
          onRankChange={() => {}}
          onActiveStacksChange={onActiveStacksChange}
          includeConditionalMods={true}
          label="Slot 1"
        />
      </Tooltip.Provider>,
    );

    expect(screen.getByTestId('slot-0-stacks').textContent).toBe('3/5');
    fireEvent.click(screen.getByRole('button', { name: 'Increase stacks' }));
    expect(onActiveStacksChange).toHaveBeenCalledWith(4);
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Decrease stacks' }));
    expect(onActiveStacksChange).toHaveBeenCalledWith(2);
    expect(onSelect).not.toHaveBeenCalled();

    // Dimmed when includeConditionalMods is false
    rerender(
      <Tooltip.Provider>
        <ModSlotCard
          slot={slot}
          mod={galvChamber}
          slotPolarity="madurai"
          localeStrings={{}}
          polarityEditMode={false}
          isSelected={false}
          onSelect={onSelect}
          onCyclePolarity={() => {}}
          onRemove={() => {}}
          onRankChange={() => {}}
          onActiveStacksChange={onActiveStacksChange}
          includeConditionalMods={false}
          label="Slot 1"
        />
      </Tooltip.Provider>,
    );
    const stepper = screen.getByLabelText('Conditional mods are currently turned off');
    expect(stepper.className).toContain('opacity-45');

    // No stepper on Blood Rush (combo_multiplier)
    rerender(
      <Tooltip.Provider>
        <ModSlotCard
          slot={{ slotIndex: 0, kind: 'main', modId: bloodRush.id, modRank: 10 }}
          mod={bloodRush}
          slotPolarity="madurai"
          localeStrings={{}}
          polarityEditMode={false}
          isSelected={false}
          onSelect={onSelect}
          onCyclePolarity={() => {}}
          onRemove={() => {}}
          onRankChange={() => {}}
          onActiveStacksChange={onActiveStacksChange}
          includeConditionalMods={true}
          label="Slot 1"
        />
      </Tooltip.Provider>,
    );
    expect(screen.queryByTestId('slot-0-stacks')).toBeNull();
  });
});

describe('Track 2 — Variant-Aware Augment Discoverability, Badge & Filter', () => {
  it('matches variant augments accurately via fallback name matching and exclusive IDs', () => {
    expect(isModCompatible(acidShells, kuvaSobek.category, kuvaSobek.subCategory, kuvaSobek)).toBe(true);
    expect(isModCompatible(clipDelegation, kuvaSobek.category, kuvaSobek.subCategory, kuvaSobek)).toBe(true);
    expect(isModCompatible(shockTrooper, voltPrime.category, voltPrime.subCategory, voltPrime)).toBe(true);
    expect(isModCompatible(gildedTruth, burstonPrime.category, burstonPrime.subCategory, burstonPrime)).toBe(true);
    expect(isModCompatible(gildedTruth, burstonBase.category, burstonBase.subCategory, burstonBase)).toBe(false);

    // Populated exclusiveWeaponIds takes precedence
    const idGatedMod: Mod = {
      ...acidShells,
      exclusiveWeaponIds: [kuvaSobek.id],
    };
    expect(isModCompatible(idGatedMod, kuvaSobek.category, kuvaSobek.subCategory, kuvaSobek)).toBe(true);
    expect(isModCompatible(idGatedMod, burstonPrime.category, burstonPrime.subCategory, burstonPrime)).toBe(false);
  });

  it('ModSearchPanel shows Acid Shells & Clip Delegation for Kuva Sobek with Augment badge and filter', () => {
    resetStore(createEmptyBuild(kuvaSobek));
    render(<ModSearchPanel />);

    // Filter to augments only
    fireEvent.click(screen.getByRole('button', { name: 'Augment' }));
    expect(screen.getByText('Acid Shells')).toBeTruthy();
    expect(screen.getByText('Clip Delegation')).toBeTruthy();

    // Check Augment badge is present on rows
    const acidRow = screen.getByText('Acid Shells').closest('div')!;
    expect(within(acidRow).getByText('Augment')).toBeTruthy();
  });

  it('ModSearchPanel shows Shock Trooper for Volt Prime under Augment filter', () => {
    resetStore(createEmptyBuild(voltPrime));
    render(<ModSearchPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Augment' }));
    expect(screen.getByText('Shock Trooper')).toBeTruthy();
  });
});

describe('Track 3 — ExternalBuffsDrawer Unit Conversion & Presets', () => {
  it('displays 30 for 0.3, stores 0.3 on Apply, and handles presets with Strength & Helminth without double-counting', () => {
    const build = createEmptyBuild(burstonPrime);
    build.standaloneBuffs = { roarPercent: 0.3 };
    resetStore(build);

    const onOpenChange = vi.fn();
    const { rerender } = render(<ExternalBuffsDrawer open={true} onOpenChange={onOpenChange} />);

    const roarInput = screen.getByLabelText('Roar (%)') as HTMLInputElement;
    expect(roarInput.value).toBe('30');

    // Change manual Roar to 45% -> stores 0.45
    fireEvent.change(roarInput, { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply Buffs' }));
    expect(useBuilderStore.getState().activeBuild?.standaloneBuffs?.roarPercent).toBe(0.45);

    // Clear manual and enable Roar preset at 200% Ability Strength
    fireEvent.click(screen.getByRole('button', { name: 'Reset All' }));
    rerender(<ExternalBuffsDrawer open={false} onOpenChange={onOpenChange} />);
    rerender(<ExternalBuffsDrawer open={true} onOpenChange={onOpenChange} />);

    const strengthInput = screen.getByLabelText('Ability Strength') as HTMLInputElement;
    fireEvent.change(strengthInput, { target: { value: '200' } });

    const roarPresetBtn = screen.getByRole('button', { name: /Roar \+100%/i });
    fireEvent.click(roarPresetBtn);
    fireEvent.click(screen.getByRole('button', { name: 'Apply Buffs' }));

    expect(useBuilderStore.getState().activeBuild?.standaloneBuffs?.roarPercent).toBe(1);
    expect(useBuilderStore.getState().activeBuild?.standaloneBuffs?.params?.activePresetIds).toContain('roar');
    expect(useBuilderStore.getState().activeBuild?.standaloneBuffs?.params?.abilityStrengthPercent).toBe(200);

    // Re-open: manual Roar input must remain empty (no double counting!)
    rerender(<ExternalBuffsDrawer open={false} onOpenChange={onOpenChange} />);
    rerender(<ExternalBuffsDrawer open={true} onOpenChange={onOpenChange} />);
    expect((screen.getByLabelText('Roar (%)') as HTMLInputElement).value).toBe('');

    // Toggle Helminth on Roar (0.3 * 2.0 = 0.6)
    const helminthButtons = screen.getAllByRole('button', { name: 'Helminth' });
    fireEvent.click(helminthButtons[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Apply Buffs' }));
    expect(useBuilderStore.getState().activeBuild?.standaloneBuffs?.roarPercent).toBe(0.6);
  });
});

describe('Track 3 — LoadoutsPage Grouped BUFF_REGISTRY & Auto Augment Detection', () => {
  it('renders grouped buffs, auto-enables equipped Shock Trooper augment, and toggles opt-out cleanly', () => {
    const wfBuild = createEmptyBuild(voltPrime, 'Volt Shock Build');
    wfBuild.slots = wfBuild.slots.map((s) =>
      s.slotIndex === 0 ? { ...s, modId: shockTrooper.id, modRank: shockTrooper.maxRank } : s,
    );
    const primaryBuild = createEmptyBuild(burstonPrime, 'Burston Build');
    const loadout: Loadout = {
      id: 'loadout-1',
      schemaVersion: 1,
      name: 'Volt Loadout',
      updatedAt: Date.now(),
      warframeBuildId: wfBuild.id,
      primaryBuildId: primaryBuild.id,
      activeAbilityBuffs: [],
    };

    resetStore(wfBuild, {
      savedBuilds: [wfBuild, primaryBuild],
      loadouts: [loadout],
      activeLoadoutId: loadout.id,
    });

    render(<LoadoutsPage />);

    // Both group headings exist
    expect(screen.getByText('Warframe / Augment Buffs')).toBeTruthy();
    expect(screen.getByText('Squad / External Buffs')).toBeTruthy();

    // Shock Trooper is auto-enabled with Auto badge
    const shockBtn = screen.getByRole('button', { name: /Shock Trooper/i });
    expect(shockBtn.getAttribute('aria-pressed')).toBe('true');
    expect(within(shockBtn).getByText('Auto')).toBeTruthy();

    // Clicking OFF opts out
    fireEvent.click(shockBtn);
    expect(shockBtn.getAttribute('aria-pressed')).toBe('false');

    // Clicking ON removes opt-out
    fireEvent.click(shockBtn);
    expect(shockBtn.getAttribute('aria-pressed')).toBe('true');
  });
});
