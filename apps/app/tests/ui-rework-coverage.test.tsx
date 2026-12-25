// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Tooltip from '@radix-ui/react-tooltip';
import React from 'react';
import type {
  Arcane,
  Build,
  CalculationResult,
  EnemyTarget,
  GameDataBundle,
  Item,
  Loadout,
  Mod,
  Riven,
  WarframeItem,
  WeaponItem,
} from '@wf-builder/data';
import { DEFAULT_DAMAGE30_CONFIG, type LoadoutEvaluationResult } from '@wf-builder/engine';

// jsdom lacks ResizeObserver required by @radix-ui/react-slider
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Controllable drag state mock for @dnd-kit/core so we can verify tooltip suppression mid-drag
const mockDragState = { isDragging: false };
vi.mock('@dnd-kit/core', async () => {
  const actual = await vi.importActual<typeof import('@dnd-kit/core')>('@dnd-kit/core');
  return {
    ...actual,
    useDraggable: () => ({
      attributes: {},
      listeners: {},
      setNodeRef: () => {},
      transform: null,
      isDragging: mockDragState.isDragging,
    }),
    useDroppable: () => ({
      setNodeRef: () => {},
      isOver: false,
    }),
  };
});

import { ModSlotCard } from '../src/features/builder/ModSlotCard';
import { ModSearchPanel } from '../src/features/builder/ModSearchPanel';
import { ModGrid } from '../src/features/builder/ModGrid';
import {
  BuildCardSurface,
  getActiveExternalBuffPills,
  inlineImageAsDataUrl,
} from '../src/features/export/exportCardShared';
import { LoadoutExportModal } from '../src/features/export/LoadoutExportModal';
import { createDefaultEnemyTarget, createEmptyBuild } from '../src/lib/data/loader';
import { useBuilderStore } from '../src/store/useBuilderStore';
import { getPlatformAdapter } from '../src/lib/platform/adapter';

const sampleWarframe: WarframeItem = {
  id: 'wf-excalibur',
  uniqueName: '/Lotus/Powersuits/Excalibur/Excalibur',
  name: 'Excalibur',
  category: 'warframe',
  subCategory: 'Warframe',
  masteryReq: 0,
  maxRank: 30,
  polarities: ['none', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  auraOrStancePolarity: 'madurai',
  arcaneSlots: 2,
  i18nKey: 'warframe.excalibur',
  passive: { description: 'Sword bonus' },
  sourceRef: {},
  baseStats: { health: 270, shield: 270, armor: 240, energy: 100, sprintSpeed: 1 },
  rank30Stats: { health: 370, shield: 370, armor: 240, energy: 150, sprintSpeed: 1 },
  abilities: [],
  exaltedWeaponIds: ['exalted-blade'],
  imagePath: '/Lotus/Interface/Icons/Store/Excalibur.png',
};

const makeWeapon = (
  id: string,
  name: string,
  category: 'primary' | 'secondary' | 'melee' | 'exalted',
  subCategory: string,
  imagePath?: string,
): WeaponItem => ({
  id,
  uniqueName: `/Lotus/Weapons/${category}/${id}`,
  name,
  category,
  subCategory,
  masteryReq: 0,
  maxRank: 30,
  polarities: ['madurai', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  auraOrStancePolarity: category === 'melee' || category === 'exalted' ? 'madurai' : undefined,
  arcaneSlots: 1,
  i18nKey: `weapon.${id}`,
  sourceRef: {},
  imagePath,
  gunCo: {
    directScaling: 'additive',
    radialAffected: false,
    source: 'test',
  },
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
      magazineSize: 30,
      reloadTime: 1.5,
      triggerType: 'auto',
    },
  ],
});

const primaryRifle = makeWeapon('braton-prime', 'Braton Prime', 'primary', 'Rifle', '/Lotus/Weapons/BratonPrime.png');
const secondaryPistol = makeWeapon('lato', 'Lato', 'secondary', 'Pistol');
const meleePolearm = makeWeapon('orthos-prime', 'Orthos Prime', 'melee', 'Polearm');
const meleeStaff = makeWeapon('bo-prime', 'Bo Prime', 'melee', 'Staff');
const exaltedBlade = makeWeapon('exalted-blade', 'Exalted Blade', 'exalted', 'Exalted Weapon');

const taggedHeatMod: Mod = {
  id: 'hellfire',
  uniqueName: '/Lotus/Upgrades/Mods/Rifle/Hellfire',
  name: 'Hellfire',
  category: 'primary',
  compatibleWeaponTypes: ['Rifle'],
  polarity: 'naramon',
  rarity: 'uncommon',
  baseDrain: 6,
  maxRank: 5,
  isExilus: false,
  isAura: false,
  isStance: false,
  i18nKey: 'mod.hellfire',
  rawDescription: '+90% <DT_FIRE_COLOR>Heat\r\n<LINE_SEPARATOR>Matches <MADURAI_CLEAN> slot <UNKNOWN_TAG>',
  effects: [{ stat: 'heat', operation: 'additive', valuePerRank: 0.15, condition: 'always' }],
};

const taggedPunctureMod: Mod = {
  id: 'piercing-hit',
  uniqueName: '/Lotus/Upgrades/Mods/Rifle/PiercingHit',
  name: 'Piercing Hit',
  category: 'primary',
  compatibleWeaponTypes: ['Rifle'],
  polarity: 'naramon',
  rarity: 'common',
  baseDrain: 4,
  maxRank: 5,
  isExilus: false,
  isAura: false,
  isStance: false,
  i18nKey: 'mod.piercing-hit',
  rawDescription: '+30% <DT_PUNCTURE_COLOR>Puncture',
  effects: [{ stat: 'puncture', operation: 'additive', valuePerRank: 0.05, condition: 'always' }],
};

const auraMod: Mod = {
  id: 'corrosive-projection',
  uniqueName: '/Lotus/Upgrades/Mods/Aura/CorrosiveProjection',
  name: 'Corrosive Projection',
  category: 'Aura',
  compatibleWeaponTypes: ['AURA'],
  polarity: 'naramon',
  rarity: 'uncommon',
  baseDrain: -2,
  maxRank: 5,
  isExilus: false,
  isAura: true,
  isStance: false,
  i18nKey: 'mod.corrosive-projection',
  rawDescription: 'Enemies lose -18% Armor',
  effects: [],
};

const polearmStanceMod: Mod = {
  id: 'bleeding-willow',
  uniqueName: '/Lotus/Upgrades/Mods/DataSpike/Assassin/PolearmStance',
  name: 'Bleeding Willow',
  category: 'Polearms',
  compatibleWeaponTypes: ['Polearms'],
  polarity: 'naramon',
  rarity: 'rare',
  baseDrain: -2,
  maxRank: 3,
  isExilus: false,
  isAura: false,
  isStance: true,
  i18nKey: 'mod.bleeding-willow',
  rawDescription: 'Polearm stance combos',
  effects: [],
};

const staffStanceMod: Mod = {
  id: 'clashing-forest',
  uniqueName: '/Lotus/Upgrades/Mods/DataSpike/Assassin/StaffStance',
  name: 'Clashing Forest',
  category: 'Staves',
  compatibleWeaponTypes: ['Staves'],
  polarity: 'madurai',
  rarity: 'uncommon',
  baseDrain: -2,
  maxRank: 3,
  isExilus: false,
  isAura: false,
  isStance: true,
  i18nKey: 'mod.clashing-forest',
  rawDescription: 'Staff stance combos',
  effects: [],
};

const wfVitalityMod: Mod = {
  id: 'vitality',
  uniqueName: '/Lotus/Upgrades/Mods/Warframe/Vitality',
  name: 'Vitality',
  category: 'warframe',
  compatibleWeaponTypes: ['warframe'],
  polarity: 'vazarin',
  rarity: 'common',
  baseDrain: 2,
  maxRank: 10,
  isExilus: false,
  isAura: false,
  isStance: false,
  i18nKey: 'mod.vitality',
  rawDescription: '+100% Health',
  effects: [{ stat: 'health', operation: 'additive', valuePerRank: 0.1, condition: 'always' }],
};

const sampleRiven: Riven = {
  id: 'riven-braton-1',
  name: 'Braton Visi-Crita',
  weaponFamily: 'Braton',
  masteryReq: 8,
  polarity: 'madurai',
  rank: 8,
  drain: 18,
  rerolls: 12,
  stats: [
    { stat: 'damage', value: 1.85, isNegative: false },
    { stat: 'critChance', value: 1.4, isNegative: false },
    { stat: 'statusChance', value: -0.45, isNegative: true },
  ],
};

const sampleArcane: Arcane = {
  id: 'arcane-energize',
  uniqueName: '/Lotus/Upgrades/CosmeticEnhancers/Utility/Energy',
  name: 'Arcane Energize',
  slotType: 'warframe',
  rarity: 'legendary',
  maxRank: 5,
  i18nKey: 'arcane.energize',
  rawDescription: 'On Energy Pickup restore energy.',
  effects: [],
};

const weaponArcane: Arcane = {
  id: 'primary-merciless',
  uniqueName: '/Lotus/Upgrades/CosmeticEnhancers/Offensive/PrimaryMerciless',
  name: 'Primary Merciless',
  slotType: 'primary',
  rarity: 'rare',
  maxRank: 5,
  i18nKey: 'arcane.merciless',
  rawDescription: 'On Kill increase damage.',
  effects: [],
};

const mockCatalog: GameDataBundle = {
  manifest: {
    version: 'test',
    generatedAt: '2026-12-24T00:00:00Z',
    counts: { warframes: 1, weapons: 5, mods: 6, arcanes: 2 },
    shards: {},
  },
  warframes: [sampleWarframe],
  weapons: [primaryRifle, secondaryPistol, meleePolearm, meleeStaff, exaltedBlade],
  mods: [
    taggedHeatMod,
    taggedPunctureMod,
    auraMod,
    polearmStanceMod,
    staffStanceMod,
    wfVitalityMod,
  ],
  arcanes: [sampleArcane, weaponArcane],
  damage30: DEFAULT_DAMAGE30_CONFIG,
};

const makeWeaponCalculation = (used = 11, max = 60): CalculationResult => ({
  capacity: {
    used,
    max,
    remaining: max - used,
    isOverCapacity: used > max,
    formaRequiredEstimate: 0,
    slotDrains: [
      {
        slotIndex: 0,
        kind: 'main',
        rawDrain: 11,
        effectiveDrain: 11,
        polarityMatch: 'neutral',
      },
    ],
  },
  warnings: [],
  weaponStats: {
    activeAttackId: 'primary-attack',
    elementalOrder: [],
    damageBreakdown: {
      direct: { heat: 90, slash: 30, puncture: 20, impact: 10 },
      totalPerProjectile: 150,
      totalPerShot: 150,
    },
    critChance: 0.25,
    critTierAverage: 0,
    critMultiplier: 2.0,
    effectiveCritMultiplier: 1.25,
    statusChancePerProjectile: 0.2,
    statusPerShot: 0.2,
    statusProcsPerSecond: 1.0,
    statusWeighting: { heat: 0.6, slash: 0.2, puncture: 0.13, impact: 0.07 },
    multishot: 1,
    fireRate: 5,
    magazineSize: 30,
    reloadTime: 1.5,
    gunCoApplied: { mode: 'none', directBonus: 0, radialBonus: 0 },
    dps: {
      rawBurstDps: 937.5,
      rawSustainedDps: 750,
      directBurstDps: 937.5,
      radialBurstDps: 0,
      enemyAdjustedBurstDps: 1200,
      enemyAdjustedSustainedDps: 960,
      totalEffectiveDps: 1350,
    },
    enemySummary: {
      effectiveArmor: 500,
      armorDrPercent: 62.5,
      factionDamageMultiplier: 1,
      viralMultiplier: 1,
      magneticMultiplier: 1,
    },
  },
});

const makeWarframeCalculation = (): CalculationResult => ({
  capacity: {
    used: 12,
    max: 60,
    remaining: 48,
    isOverCapacity: false,
    formaRequiredEstimate: 0,
    slotDrains: [],
  },
  warnings: [],
  warframeStats: {
    health: 740,
    shield: 370,
    armor: 240,
    energy: 150,
    sprintSpeed: 1,
    abilityStats: {
      strength: 1.3,
      duration: 1.0,
      efficiency: 1.0,
      range: 1.0,
    },
    abilities: [],
    derivedWeaponBuffs: {},
    survivability: {
      armorDrPercent: 44,
      totalDrPercent: 44,
      healthEhp: 1321,
      shieldEhp: 493,
      totalEhp: 1814,
      shieldGateDurationSeconds: 1.33,
      fullShieldGateCapSeconds: 2.5,
      adaptationAverageDrPercent: 0,
      shieldInnateDrPercent: 50,
      shieldRechargePerSec: 30,
      shieldRechargeDelaySec: 1.0,
      catalyzingShieldsActive: false,
    },
  },
});

const enemyTarget: EnemyTarget = createDefaultEnemyTarget();

function seedStoreForItem(item: Item, buildOverride?: Partial<Build>) {
  const base = createEmptyBuild(item);
  const build: Build = { ...base, ...buildOverride };
  useBuilderStore.setState({
    catalog: mockCatalog,
    modularCatalog: null,
    localeStrings: {},
    activeBuild: build,
    enemyTarget,
    rivens: [sampleRiven],
    selectedSlotIndex: null,
    hoveredCandidate: null,
    polarityEditMode: false,
    calculation:
      item.category === 'warframe' ? makeWarframeCalculation() : makeWeaponCalculation(),
    deltaPreview: null,
    isComparingRiven: false,
    rivenComparisonResult: null,
    rivenComparisonError: null,
  });
  return build;
}

afterEach(() => {
  cleanup();
  mockDragState.isDragging = false;
  vi.restoreAllMocks();
});

describe('ModSlotCard + ModDescription', () => {
  it('renders clamped description with no raw <...> tags and uniform min-h-[128px] on normal, empty, and Riven cards', () => {
    const noop = () => {};
    const { container } = render(
      <Tooltip.Provider delayDuration={0}>
        <ModSlotCard
          slot={{ slotIndex: 0, kind: 'main', modId: taggedHeatMod.id, modRank: 5 }}
          mod={taggedHeatMod}
          slotPolarity="naramon"
          drainInfo={{
            slotIndex: 0,
            kind: 'main',
            rawDrain: 11,
            effectiveDrain: 6,
            polarityMatch: 'match',
          }}
          localeStrings={{}}
          polarityEditMode={false}
          isSelected={false}
          onSelect={noop}
          onCyclePolarity={noop}
          onRemove={noop}
          onRankChange={noop}
          label="Slot 1"
          orderNumber={1}
        />
        <ModSlotCard
          slot={{ slotIndex: 1, kind: 'main', rivenId: sampleRiven.id, modRank: 8 }}
          riven={sampleRiven}
          slotPolarity="madurai"
          localeStrings={{}}
          polarityEditMode={false}
          isSelected={false}
          onSelect={noop}
          onCyclePolarity={noop}
          onRemove={noop}
          onRankChange={noop}
          onCompareRiven={noop}
          label="Slot 2"
          orderNumber={2}
        />
        <ModSlotCard
          slot={{ slotIndex: 2, kind: 'main' }}
          slotPolarity="none"
          localeStrings={{}}
          polarityEditMode={false}
          isSelected={false}
          onSelect={noop}
          onCyclePolarity={noop}
          onRemove={noop}
          onRankChange={noop}
          label="Slot 3"
          orderNumber={3}
        />
      </Tooltip.Provider>,
    );

    const cards = container.querySelectorAll('.min-h-\\[128px\\]');
    expect(cards).toHaveLength(3);

    // Clamped 2-line preview on normal mod
    expect(cards[0]?.querySelector('.line-clamp-2')).not.toBeNull();
    expect(cards[0]?.textContent).toContain('Heat');
    expect(cards[0]?.textContent).not.toMatch(/<[^>]+>/);
    expect(cards[0]?.textContent).not.toContain('DT_FIRE_COLOR');
    expect(cards[0]?.textContent).not.toContain('UNKNOWN_TAG');

    // Riven card path stays intact with stats & Compare button
    expect(cards[1]?.textContent).toContain('Braton Visi-Crita');
    expect(cards[1]?.textContent).toContain('+185% Damage');
    expect(cards[1]?.textContent).toContain('-45% Status Chance');
    expect(screen.getByRole('button', { name: /Compare vs Normal/i })).toBeTruthy();

    // Empty slot card renders placeholder
    expect(cards[2]?.textContent).toContain('Drop or select mod');
  });

  it('shows Radix tooltip on hover when idle and suppresses tooltip mid-drag', async () => {
    const noop = () => {};
    mockDragState.isDragging = false;
    const { rerender } = render(
      <Tooltip.Provider delayDuration={0}>
        <ModSlotCard
          slot={{ slotIndex: 0, kind: 'main', modId: taggedHeatMod.id, modRank: 5 }}
          mod={taggedHeatMod}
          slotPolarity="naramon"
          localeStrings={{}}
          polarityEditMode={false}
          isSelected={false}
          onSelect={noop}
          onCyclePolarity={noop}
          onRemove={noop}
          onRankChange={noop}
          label="Slot 1"
          orderNumber={1}
        />
      </Tooltip.Provider>,
    );

    const trigger = screen.getByText('Hellfire');
    fireEvent.pointerMove(trigger);
    await waitFor(() => {
      expect(document.body.querySelector('[role="tooltip"]')).not.toBeNull();
    });
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).not.toMatch(/<[^>]+>/);

    // Mid-drag: Tooltip.Content should NOT render
    mockDragState.isDragging = true;
    rerender(
      <Tooltip.Provider delayDuration={0}>
        <ModSlotCard
          slot={{ slotIndex: 0, kind: 'main', modId: taggedHeatMod.id, modRank: 5 }}
          mod={taggedHeatMod}
          slotPolarity="naramon"
          localeStrings={{}}
          polarityEditMode={false}
          isSelected={false}
          onSelect={noop}
          onCyclePolarity={noop}
          onRemove={noop}
          onRankChange={noop}
          label="Slot 1"
          orderNumber={1}
        />
      </Tooltip.Provider>,
    );
    fireEvent.pointerMove(screen.getByText('Hellfire'));
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
  });
});

describe('ModSearchPanel', () => {
  it('focuses search input on / hotkey only when not typing in form controls', () => {
    seedStoreForItem(primaryRifle);
    render(
      <div>
        <input data-testid="other-input" />
        <ModSearchPanel />
      </div>,
    );

    const searchInput = screen.getByPlaceholderText('Search mods... (press /)');
    expect(document.activeElement).not.toBe(searchInput);

    // Pressing / inside another input must not steal focus
    const other = screen.getByTestId('other-input');
    other.focus();
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement).toBe(other);

    // Pressing / outside inputs focuses mod search
    other.blur();
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement).toBe(searchInput);
  });

  it('matches stripped description terms without matching raw tags and keeps fixed h-[30px] delta strip', () => {
    seedStoreForItem(primaryRifle);
    const { container } = render(<ModSearchPanel />);

    // Fixed-height delta preview strip present in idle state
    const deltaStrip = container.querySelector('.h-\\[30px\\]');
    expect(deltaStrip).not.toBeNull();
    expect(deltaStrip?.textContent).toContain('Hover a mod to preview stat changes');

    const searchInput = screen.getByPlaceholderText('Search mods... (press /)');

    fireEvent.change(searchInput, { target: { value: 'heat' } });
    expect(screen.getByText('Hellfire')).toBeTruthy();
    expect(screen.queryByText('Piercing Hit')).toBeNull();

    fireEvent.change(searchInput, { target: { value: 'puncture' } });
    expect(screen.getByText('Piercing Hit')).toBeTruthy();
    expect(screen.queryByText('Hellfire')).toBeNull();

    // Raw tags must NOT match
    fireEvent.change(searchInput, { target: { value: 'DT_FIRE_COLOR' } });
    expect(screen.queryByText('Hellfire')).toBeNull();
    expect(screen.getByText('No compatible mods match your filter.')).toBeTruthy();

    fireEvent.change(searchInput, { target: { value: 'LINE_SEPARATOR' } });
    expect(screen.queryByText('Hellfire')).toBeNull();

    // Populated delta preview keeps the same h-[30px] strip
    act(() => {
      useBuilderStore.setState({
        hoveredCandidate: { modId: taggedHeatMod.id },
        deltaPreview: {
          dpsDelta: 300,
          dpsDeltaPercent: 25.0,
          statusPerSecDelta: 0.5,
          ehpDelta: 0,
          capacityDelta: 11,
        },
      });
    });
    expect(container.querySelector('.h-\\[30px\\]')?.textContent).toContain('Delta Preview');
    expect(container.querySelector('.h-\\[30px\\]')?.textContent).toContain('+25.0%');
    expect(container.querySelector('.h-\\[30px\\]')?.textContent).toContain('11.0');
  });

  it('shows Aura only on Warframes and matches Stance mods by singular/plural melee subCategory', () => {
    seedStoreForItem(sampleWarframe);
    const { rerender } = render(<ModSearchPanel />);
    expect(screen.getByText('Corrosive Projection')).toBeTruthy();
    expect(screen.queryByText('Bleeding Willow')).toBeNull();

    seedStoreForItem(primaryRifle);
    rerender(<ModSearchPanel />);
    expect(screen.queryByText('Corrosive Projection')).toBeNull();
    expect(screen.queryByText('Bleeding Willow')).toBeNull();

    seedStoreForItem(meleePolearm);
    rerender(<ModSearchPanel />);
    expect(screen.queryByText('Corrosive Projection')).toBeNull();
    expect(screen.getByText('Bleeding Willow')).toBeTruthy();
    expect(screen.queryByText('Clashing Forest')).toBeNull();

    seedStoreForItem(meleeStaff);
    rerender(<ModSearchPanel />);
    expect(screen.getByText('Clashing Forest')).toBeTruthy();
    expect(screen.queryByText('Bleeding Willow')).toBeNull();
  });
});

describe('ModGrid + useBuilderStore', () => {
  it('hides empty slot 9 on primary/secondary with single-column top row, and shows occupied legacy slot 9', () => {
    seedStoreForItem(primaryRifle);
    const { container, rerender } = render(
      <Tooltip.Provider delayDuration={0}>
        <ModGrid />
      </Tooltip.Provider>,
    );

    expect(screen.queryByText('Aura')).toBeNull();
    expect(screen.getByText('Exilus')).toBeTruthy();
    // Top row wrapper should be 1-column (no sm:grid-cols-2)
    const exilusWrapper = screen.getByText('Exilus').closest('.grid');
    expect(exilusWrapper?.className).toContain('grid-cols-1');
    expect(exilusWrapper?.className).not.toContain('sm:grid-cols-2');

    // Legacy occupied slot 9 on primary stays visible with 2-column top row
    const legacyBase = createEmptyBuild(primaryRifle);
    seedStoreForItem(primaryRifle, {
      slots: [
        ...legacyBase.slots,
        { slotIndex: 9, kind: 'aura', modId: auraMod.id, modRank: 5 },
      ],
    });
    rerender(
      <Tooltip.Provider delayDuration={0}>
        <ModGrid />
      </Tooltip.Provider>,
    );
    expect(screen.getByText('Aura')).toBeTruthy();
    expect(container.querySelector('.sm\\:grid-cols-2')).not.toBeNull();
  });

  it('routes clicking Aura (Warframe) or Stance (Melee) into slot 9 even when a main slot is selected', () => {
    // Warframe with main slot 2 selected
    seedStoreForItem(sampleWarframe);
    useBuilderStore.getState().setSelectedSlotIndex(2);
    const { rerender } = render(<ModSearchPanel />);

    fireEvent.click(screen.getByText('Corrosive Projection'));
    let slots = useBuilderStore.getState().activeBuild?.slots ?? [];
    expect(slots.find((s) => s.slotIndex === 9)?.modId).toBe(auraMod.id);
    expect(slots.find((s) => s.slotIndex === 2)?.modId).toBeUndefined();

    // Melee with main slot 0 selected
    seedStoreForItem(meleePolearm);
    useBuilderStore.getState().setSelectedSlotIndex(0);
    rerender(<ModSearchPanel />);

    fireEvent.click(screen.getByText('Bleeding Willow'));
    slots = useBuilderStore.getState().activeBuild?.slots ?? [];
    expect(slots.find((s) => s.slotIndex === 9)?.modId).toBe(polearmStanceMod.id);
    expect(slots.find((s) => s.slotIndex === 0)?.modId).toBeUndefined();
  });
});

describe('exportCardShared helpers & BuildCardSurface & LoadoutExportModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('inlineImageAsDataUrl handles data URIs, CORS fetch caching, non-caching failures, and bare filenames', async () => {
    const adapter = getPlatformAdapter();
    const fetchAdapterSpy = vi.spyOn(adapter, 'fetchAssetUrl');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // Bare wiki filename -> returns null without fetching
    expect(await inlineImageAsDataUrl('Enkaus.png')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Empty string -> null without fetching
    expect(await inlineImageAsDataUrl('')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    // data: URI returned by adapter -> returned as-is & cached
    const directDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    const dataPath = `/Lotus/test-direct-${Date.now()}.png`;
    fetchAdapterSpy.mockResolvedValueOnce(directDataUrl);
    expect(await inlineImageAsDataUrl(dataPath)).toBe(directDataUrl);
    expect(await inlineImageAsDataUrl(dataPath)).toBe(directDataUrl);
    expect(fetchAdapterSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();

    // CORS fetch success -> converted to data: URL and cached
    const okPath = `/Lotus/test-cors-ok-${Date.now()}.png`;
    fetchAdapterSpy.mockImplementation(async (url) => url);
    fetchSpy.mockResolvedValueOnce(
      new Response('hello', {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }),
    );
    const res1 = await inlineImageAsDataUrl(okPath);
    const res2 = await inlineImageAsDataUrl(okPath);
    expect(res1).toBe('data:image/png;base64,aGVsbG8=');
    expect(res2).toBe(res1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining(okPath), { mode: 'cors' });

    // CORS / network failure -> returns null AND is NOT cached (retry triggers fetch again)
    const failPath = `/Lotus/test-cors-fail-${Date.now()}.png`;
    fetchSpy.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await inlineImageAsDataUrl(failPath)).toBeNull();
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 500 }));
    expect(await inlineImageAsDataUrl(failPath)).toBeNull();
    fetchSpy.mockResolvedValueOnce(
      new Response('ok', {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }),
    );
    const retryRes = await inlineImageAsDataUrl(failPath);
    expect(retryRes).toBe('data:image/png;base64,b2s=');
    // Concurrent in-flight deduplication for the same image path
    const dedupPath = `/Lotus/test-dedup-${Date.now()}.png`;
    let resolveDeferred!: (r: Response) => void;
    fetchSpy.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveDeferred = resolve;
        }),
    );
    const p1 = inlineImageAsDataUrl(dedupPath);
    const p2 = inlineImageAsDataUrl(dedupPath);
    await Promise.resolve();
    await Promise.resolve();
    resolveDeferred(
      new Response('same', {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }),
    );
    const [d1, d2] = await Promise.all([p1, p2]);
    expect(d1).toBe('data:image/png;base64,c2FtZQ==');
    expect(d1).toBe(d2);
    expect(fetchSpy).toHaveBeenCalledTimes(5); // 1 ok + 3 fail/retry + 1 deduped in-flight
  });

  it('inlineImageAsDataUrl sniffs PNG/JPEG magic bytes and URL extensions when Content-Type is missing or octet-stream', async () => {
    const adapter = getPlatformAdapter();
    vi.spyOn(adapter, 'fetchAssetUrl').mockImplementation(async (url) => url);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // PNG bytes with NO Content-Type header (matches content.warframe.com/PublicExport behavior)
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const pngPath = `/Lotus/test-no-ct-${Date.now()}.png!00_hash`;
    fetchSpy.mockResolvedValueOnce(new Response(pngBytes, { status: 200 }));
    const pngDataUrl = await inlineImageAsDataUrl(pngPath);
    expect(pngDataUrl?.startsWith('data:image/png;base64,')).toBe(true);

    // JPEG bytes with application/octet-stream Content-Type header
    const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const jpgPath = `/Lotus/test-octet-${Date.now()}.jpg!00_hash`;
    fetchSpy.mockResolvedValueOnce(
      new Response(jpgBytes, {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream' },
      }),
    );
    const jpgDataUrl = await inlineImageAsDataUrl(jpgPath);
    expect(jpgDataUrl?.startsWith('data:image/jpeg;base64,')).toBe(true);

    // Non-image bytes with NO Content-Type falls back to URL extension (stripping !<hash>)
    const extPath = `/Lotus/test-ext-${Date.now()}.webp!00_abc`;
    fetchSpy.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }));
    const webpDataUrl = await inlineImageAsDataUrl(extPath);
    expect(webpDataUrl?.startsWith('data:image/webp;base64,')).toBe(true);

    // Self-heals stale data:application/octet-stream URI returned by adapter
    const stalePath = `/Lotus/test-stale-${Date.now()}.png!00_xyz`;
    vi.spyOn(adapter, 'fetchAssetUrl').mockResolvedValueOnce(
      'data:application/octet-stream;base64,iVBORw0KGgoAAAANSUhEUg==',
    );
    const healed = await inlineImageAsDataUrl(stalePath);
    expect(healed).toBe('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==');
  });

  it('BuildCardSurface displays accurate applied and estimated Forma counts', () => {
    const base = createEmptyBuild(primaryRifle, 'Forma Card');
    // primaryRifle has slot 0 = 'madurai', slots 1..7 = 'none', exilus = 'none'
    const calcFit = makeWeaponCalculation(50, 60);
    const { rerender } = render(
      <BuildCardSurface
        item={primaryRifle}
        build={base}
        calculation={calcFit}
        enemyTarget={enemyTarget}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        localeStrings={{}}
        imageMap={{}}
      />,
    );
    // Unpolarized and within capacity -> 0 Forma (not ~0 Forma)
    expect(screen.getByText('0 Forma')).toBeTruthy();

    // 2 slots polarized (override differs from native), 1 override matches native -> 2 Forma
    const polarizedBuild: Build = {
      ...base,
      slots: base.slots.map((s) =>
        s.slotIndex === 0
          ? { ...s, polarityOverride: 'madurai' } // matches native -> not counted
          : s.slotIndex === 1
            ? { ...s, polarityOverride: 'vazarin' } // +1
            : s.slotIndex === 2
              ? { ...s, polarityOverride: 'naramon' } // +1
              : s,
      ),
    };
    rerender(
      <BuildCardSurface
        item={primaryRifle}
        build={polarizedBuild}
        calculation={calcFit}
        enemyTarget={enemyTarget}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        localeStrings={{}}
        imageMap={{}}
      />,
    );
    expect(screen.getByText('2 Forma')).toBeTruthy();

    // Over capacity with 0 applied and 2 estimated -> ~2 Forma
    const calcOver: CalculationResult = {
      ...calcFit,
      capacity: { ...calcFit.capacity, used: 76, isOverCapacity: true, formaRequiredEstimate: 2 },
    };
    rerender(
      <BuildCardSurface
        item={primaryRifle}
        build={base}
        calculation={calcOver}
        enemyTarget={enemyTarget}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        localeStrings={{}}
        imageMap={{}}
      />,
    );
    expect(screen.getByText('~2 Forma')).toBeTruthy();

    // 2 applied + 1 more estimated -> 2 Forma (+~1)
    const calcPartial: CalculationResult = {
      ...calcFit,
      capacity: { ...calcFit.capacity, used: 68, isOverCapacity: true, formaRequiredEstimate: 1 },
    };
    rerender(
      <BuildCardSurface
        item={primaryRifle}
        build={polarizedBuild}
        calculation={calcPartial}
        enemyTarget={enemyTarget}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        localeStrings={{}}
        imageMap={{}}
      />,
    );
    expect(screen.getByText('2 Forma (+~1)')).toBeTruthy();
  });

  it('getActiveExternalBuffPills handles percent and decimal units and omits zero/empty values', () => {
    expect(getActiveExternalBuffPills(undefined, 'percent')).toEqual([]);
    expect(
      getActiveExternalBuffPills(
        { roarPercent: 0, nourishViralPercent: Number.NaN, eclipsePercent: Number.POSITIVE_INFINITY },
        'percent',
      ),
    ).toEqual([]);

    const pctPills = getActiveExternalBuffPills(
      { roarPercent: 30, nourishViralPercent: 45, flatCritChance: 4.5, eclipsePercent: -10 },
      'percent',
    );
    expect(pctPills.map((p) => `${p.label} ${p.valueText}`)).toEqual([
      'Roar +30%',
      'Nourish +45%',
      'Eclipse -10%',
      'Flat CC +4.5%',
    ]);

    const decPills = getActiveExternalBuffPills(
      {
        roarPercent: 0.5,
        nourishViralPercent: 0.045,
        multishotPercent: 0.6,
        additiveCritChance: 2.0,
        critDamageAdditive: 2.0,
        reloadSpeedPercent: 0.3,
        combiningElementalBuffs: { electricity: 1.0 },
        standaloneElementalBuffs: { corrosive: 1.0 },
      },
      'decimal',
    );
    expect(decPills.map((p) => `${p.label} ${p.valueText}`)).toEqual([
      'Roar +50%',
      'Nourish +4.5%',
      'Add CC +200%',
      'Add CD +200%',
      'Reload +30%',
      'Multishot +60%',
      'Comb. Elec +100%',
      'Corrosive +100%',
    ]);
  });

  it('BuildCardSurface hides empty slot 9 on primary/secondary, preserves Riven accent, renders arcane initials, buffs, and stats footer', () => {
    const base = createEmptyBuild(primaryRifle, 'Test Rifle Card');
    const build: Build = {
      ...base,
      slots: base.slots.map((s) =>
        s.slotIndex === 0
          ? { ...s, modId: taggedHeatMod.id, modRank: 5 }
          : s.slotIndex === 1
            ? { ...s, rivenId: sampleRiven.id, modRank: 8 }
            : s,
      ),
      arcanes: [{ slotIndex: 0, arcaneId: weaponArcane.id, rank: 5 }],
      standaloneBuffs: { roarPercent: 0.3, nourishViralPercent: 0.45 },
    };

    const { container, rerender } = render(
      <BuildCardSurface
        item={primaryRifle}
        build={build}
        calculation={makeWeaponCalculation()}
        enemyTarget={enemyTarget}
        modsById={new Map([[taggedHeatMod.id, taggedHeatMod]])}
        rivensById={new Map([[sampleRiven.id, sampleRiven]])}
        arcanesById={new Map([[weaponArcane.id, weaponArcane]])}
        localeStrings={{}}
        imageMap={{}}
      />,
    );

    // No Aura/Stance slot rendered for primary
    expect(screen.queryByText('Aura')).toBeNull();
    expect(screen.getByText('Exilus')).toBeTruthy();

    // Riven accent preserved
    expect(container.querySelector('.bg-rarity-riven')).not.toBeNull();
    expect(screen.getByText('Braton Visi-Crita')).toBeTruthy();
    expect(screen.getByText(/RIVEN/i)).toBeTruthy();

    // Arcane fallback initials ("Primary Merciless" -> "PM")
    expect(screen.getByText('PM')).toBeTruthy();
    expect(screen.getByText('Primary Merciless')).toBeTruthy();

    // Active standalone buff pills rendered in percent units
    expect(screen.getByText('Roar +30%')).toBeTruthy();
    expect(screen.getByText('Nourish +45%')).toBeTruthy();

    // Stats footer rendered
    expect(screen.getByText('Total Effective DPS')).toBeTruthy();
    expect(screen.getByText('1,350')).toBeTruthy();
    expect(screen.getByText(enemyTarget.name)).toBeTruthy();

    // Buff strip omitted when standaloneBuffs is empty/undefined
    rerender(
      <BuildCardSurface
        item={primaryRifle}
        build={{ ...build, standaloneBuffs: undefined }}
        calculation={makeWeaponCalculation()}
        enemyTarget={enemyTarget}
        modsById={new Map([[taggedHeatMod.id, taggedHeatMod]])}
        rivensById={new Map([[sampleRiven.id, sampleRiven]])}
        arcanesById={new Map([[weaponArcane.id, weaponArcane]])}
        localeStrings={{}}
        imageMap={{}}
      />,
    );
    expect(screen.queryByText('Buffs')).toBeNull();

    // Occupied legacy slot 9 on primary stays visible in BuildCardSurface
    const legacyOccupied: Build = {
      ...build,
      slots: [
        ...build.slots,
        { slotIndex: 9, kind: 'aura', modId: auraMod.id, modRank: 5 },
      ],
    };
    rerender(
      <BuildCardSurface
        item={primaryRifle}
        build={legacyOccupied}
        calculation={makeWeaponCalculation()}
        enemyTarget={enemyTarget}
        modsById={new Map([[taggedHeatMod.id, taggedHeatMod], [auraMod.id, auraMod]])}
        rivensById={new Map([[sampleRiven.id, sampleRiven]])}
        arcanesById={new Map([[weaponArcane.id, weaponArcane]])}
        localeStrings={{}}
        imageMap={{}}
      />,
    );
    expect(screen.getByText('Corrosive Projection')).toBeTruthy();

    // Warframe stats footer renders EHP, Shield Gate, and STR/DUR/EFF/RNG
    const wfBuild = createEmptyBuild(sampleWarframe, 'Excalibur Card');
    rerender(
      <BuildCardSurface
        item={sampleWarframe}
        build={wfBuild}
        calculation={makeWarframeCalculation()}
        enemyTarget={enemyTarget}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        localeStrings={{}}
        imageMap={{}}
      />,
    );
    expect(screen.getByText('Total EHP')).toBeTruthy();
    expect(screen.getByText('1,814')).toBeTruthy();
    expect(screen.getByText('1.33s')).toBeTruthy();
    expect(screen.getByText('STR 130%')).toBeTruthy();
    expect(screen.getByText('DUR 100%')).toBeTruthy();
    expect(screen.getByText('EFF 100%')).toBeTruthy();
    expect(screen.getByText('RNG 100%')).toBeTruthy();
  });

  it('LoadoutExportModal stacks WF/Primary/Secondary/Melee/Exalted, formats derived buffs as decimal, and disables export when empty', async () => {
    const wfBuild = createEmptyBuild(sampleWarframe, 'WF Build');
    const pBuild = createEmptyBuild(primaryRifle, 'Primary Build');
    const sBuild = createEmptyBuild(secondaryPistol, 'Secondary Build');
    const mBuild = createEmptyBuild(meleePolearm, 'Melee Build');
    const exBuild = createEmptyBuild(exaltedBlade, 'Exalted Build');

    const fullLoadout: Loadout = {
      id: 'loadout-full',
      schemaVersion: 1,
      name: 'Full Test Loadout',
      updatedAt: Date.now(),
      warframeBuildId: wfBuild.id,
      primaryBuildId: pBuild.id,
      secondaryBuildId: sBuild.id,
      meleeBuildId: mBuild.id,
      exaltedBuildIds: { [exaltedBlade.id]: exBuild.id },
      activeAbilityBuffs: ['roar', 'nourish'],
    };

    const buildsById = {
      [wfBuild.id]: wfBuild,
      [pBuild.id]: pBuild,
      [sBuild.id]: sBuild,
      [mBuild.id]: mBuild,
      [exBuild.id]: exBuild,
    };
    const itemsById: Record<string, Item> = {
      [sampleWarframe.id]: sampleWarframe,
      [primaryRifle.id]: primaryRifle,
      [secondaryPistol.id]: secondaryPistol,
      [meleePolearm.id]: meleePolearm,
      [exaltedBlade.id]: exaltedBlade,
    };

    const loadoutEval: LoadoutEvaluationResult = {
      warframe: makeWarframeCalculation(),
      primary: makeWeaponCalculation(),
      secondary: makeWeaponCalculation(),
      melee: makeWeaponCalculation(),
      exalted: { [exaltedBlade.id]: makeWeaponCalculation() },
      derivedWeaponBuffs: { roarPercent: 0.5, nourishViralPercent: 0.75 },
      abilityStrength: 1.5,
      corrosiveMaxStacks: 10,
    };

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Offline'));

    const { rerender } = render(
      <LoadoutExportModal
        open
        onOpenChange={() => {}}
        loadout={fullLoadout}
        buildsById={buildsById}
        itemsById={itemsById}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        loadoutEval={loadoutEval}
        combinedDps={4050}
        enemyTarget={enemyTarget}
        localeStrings={{}}
      />,
    );

    expect(screen.getByText('WF Build')).toBeTruthy();
    expect(screen.getByText('Primary Build')).toBeTruthy();
    expect(screen.getByText('Secondary Build')).toBeTruthy();
    expect(screen.getByText('Melee Build')).toBeTruthy();
    expect(screen.getByText('Exalted Build')).toBeTruthy();

    // Derived buffs formatted from decimal -> percent
    expect(screen.getByText('Roar +50%')).toBeTruthy();
    expect(screen.getByText('Nourish +75%')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Download PNG/i })).not.toHaveProperty('disabled', true);
    });

    // Empty loadout shows empty state and disables Download PNG
    const emptyLoadout: Loadout = {
      id: 'loadout-empty',
      schemaVersion: 1,
      name: 'Empty Loadout',
      updatedAt: Date.now(),
      activeAbilityBuffs: [],
    };
    rerender(
      <LoadoutExportModal
        open
        onOpenChange={() => {}}
        loadout={emptyLoadout}
        buildsById={{}}
        itemsById={{}}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        loadoutEval={null}
        combinedDps={0}
        enemyTarget={enemyTarget}
        localeStrings={{}}
      />,
    );
    expect(screen.getByText('No builds equipped in this loadout')).toBeTruthy();
    expect((screen.getByRole('button', { name: /Download PNG/i }) as HTMLButtonElement).disabled).toBe(true);
  });
});
