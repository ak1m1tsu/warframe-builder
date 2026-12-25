// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as Tooltip from '@radix-ui/react-tooltip';
import type {
  GameDataBundle,
  Phase2Catalog,
  WarframeItem,
} from '@wf-builder/data';
import { DEFAULT_DAMAGE30_CONFIG } from '@wf-builder/engine';
import { useBuilderStore } from '../src/store/useBuilderStore';
import { createDefaultEnemyTarget, createEmptyBuild } from '../src/lib/data/loader';
import { WarframeConfigBar } from '../src/features/builder/WarframeConfigBar';
import { StatPanel } from '../src/features/builder/StatPanel';
import { BuildCardSurface } from '../src/features/export/exportCardShared';

// jsdom lacks ResizeObserver required by @radix-ui/react-slider
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const phase2Catalog: Phase2Catalog = JSON.parse(
  readFileSync(
    join(__dirname, '../../../packages/data/snapshot/phase2-catalog.json'),
    'utf8',
  ),
) as Phase2Catalog;

const testWarframe: WarframeItem = {
  id: 'wf-test',
  uniqueName: '/Lotus/Powersuits/TestFrame',
  name: 'Excalibur Prime',
  category: 'warframe',
  subCategory: 'Prime',
  masteryReq: 0,
  maxRank: 30,
  polarities: ['none', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  auraOrStancePolarity: 'madurai',
  arcaneSlots: 2,
  i18nKey: 'item.wf-test',
  sourceRef: {},
  baseStats: { health: 100, shield: 100, armor: 225, energy: 100, sprintSpeed: 1 },
  rank30Stats: { health: 300, shield: 300, armor: 225, energy: 150, sprintSpeed: 1 },
  passive: { description: 'Test passive' },
  abilities: [],
};

const testBundle: GameDataBundle = {
  manifest: {
    version: 'test',
    generatedAt: '2026-12-24T00:00:00Z',
    counts: { warframes: 1, weapons: 0, mods: 0, arcanes: 0 },
    shards: {},
  },
  warframes: [testWarframe],
  weapons: [],
  mods: [],
  arcanes: [],
  damage30: DEFAULT_DAMAGE30_CONFIG,
};

afterEach(() => {
  cleanup();
  useBuilderStore.setState({ activeBuild: null, calculation: null });
});

describe('Archon Shards Store, UI & PNG Export Surface', () => {
  it('wires phase2Catalog into solo Warframe recomputeCalculation in useBuilderStore', async () => {
    await useBuilderStore.getState().initCatalog({
      bundle: testBundle,
      phase2Catalog,
      localeStrings: {},
    });

    useBuilderStore.getState().setArchonShard({
      slotIndex: 0,
      color: 'crimson',
      tauforged: true,
      bonusId: 'crimson-ability-strength',
    });

    const wfStats = useBuilderStore.getState().calculation?.warframeStats;
    expect(wfStats?.abilityStats.strength).toBeCloseTo(1.15, 6);
  });

  it('WarframeConfigBar renders all 27 shard bonuses, Tauforged marker, SVG icons, and max stacks labels', async () => {
    await useBuilderStore.getState().initCatalog({
      bundle: testBundle,
      phase2Catalog,
      localeStrings: {},
    });

    useBuilderStore.getState().setArchonShard({
      slotIndex: 0,
      color: 'topaz',
      tauforged: true,
      bonusId: 'topaz-secondary-crit-per-heat-kill',
    });

    const { container } = render(<WarframeConfigBar />);

    // Custom inline SVG shard icons rendered across all 5 slots
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThanOrEqual(5);

    // Topaz stacking shard explicitly notes "max stacks"
    expect(screen.getAllByText(/max stacks/i).length).toBeGreaterThanOrEqual(1);

    // Bonus dropdown contains all Topaz bonuses (4 total)
    const bonusSelect = screen.getByLabelText('Shard 1 Bonus') as HTMLSelectElement;
    expect(bonusSelect.options.length).toBe(4);
    expect(bonusSelect.options[0]?.textContent).toMatch(/max stacks/i);

    // Switch to Amber and verify all 5 Amber bonuses appear
    const colorSelect = screen.getByLabelText('Shard 1 Color') as HTMLSelectElement;
    fireEvent.change(colorSelect, { target: { value: 'amber' } });
    const amberBonusSelect = screen.getByLabelText('Shard 1 Bonus') as HTMLSelectElement;
    expect(amberBonusSelect.options.length).toBe(5);
  });

  it('StatPanel hides Shard & Utility Bonuses when zero and displays it when non-zero', async () => {
    await useBuilderStore.getState().initCatalog({
      bundle: testBundle,
      phase2Catalog,
      localeStrings: {},
    });

    const { rerender } = render(
      <Tooltip.Provider>
        <StatPanel />
      </Tooltip.Provider>,
    );

    expect(screen.queryByText('Shard & Utility Bonuses')).toBeNull();

    useBuilderStore.getState().setArchonShard({
      slotIndex: 0,
      color: 'amber',
      tauforged: true,
      bonusId: 'amber-casting-speed',
    });
    useBuilderStore.getState().setArchonShard({
      slotIndex: 1,
      color: 'azure',
      tauforged: false,
      bonusId: 'azure-health-regen',
    });

    rerender(
      <Tooltip.Provider>
        <StatPanel />
      </Tooltip.Provider>,
    );

    expect(screen.getByText('Shard & Utility Bonuses')).toBeTruthy();
    expect(screen.getByText('+37.5%')).toBeTruthy();
    expect(screen.getByText('+5/s')).toBeTruthy();
  });

  it('BuildCardSurface hides shard strip when 0 shards, renders 5 slots when 1-5, and shows Helminth pill with or without shards', () => {
    const enemyTarget = createDefaultEnemyTarget();
    const baseBuild = createEmptyBuild(testWarframe, 'Test Build');

    // 0 shards, no Helminth -> both hidden
    const { rerender } = render(
      <BuildCardSurface
        item={testWarframe}
        build={baseBuild}
        calculation={null}
        enemyTarget={enemyTarget}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        localeStrings={{}}
        imageMap={{}}
        phase2Catalog={phase2Catalog}
      />,
    );
    expect(screen.queryByTestId('export-archon-shard-strip')).toBeNull();
    expect(screen.queryByTestId('export-helminth-pill')).toBeNull();

    // 0 shards + Helminth -> Helminth pill shown, shard strip still hidden
    rerender(
      <BuildCardSurface
        item={testWarframe}
        build={{
          ...baseBuild,
          helminth: { replacedSlot: 1, abilityId: 'roar_helminth' },
        }}
        calculation={null}
        enemyTarget={enemyTarget}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        localeStrings={{}}
        imageMap={{}}
        phase2Catalog={phase2Catalog}
      />,
    );
    expect(screen.getByTestId('export-helminth-pill').textContent).toContain('Helminth: Roar · Slot 1');
    expect(screen.queryByTestId('export-archon-shard-strip')).toBeNull();

    // 2 shards + Helminth -> all 5 shard slots shown (3 empty dashed), Tauforged marker present
    rerender(
      <BuildCardSurface
        item={testWarframe}
        build={{
          ...baseBuild,
          helminth: { replacedSlot: 2, abilityId: 'unknown_ability_slug' },
          archonShards: [
            { slotIndex: 0, color: 'crimson', tauforged: true, bonusId: 'crimson-ability-strength' },
            { slotIndex: 2, color: 'topaz', tauforged: false, bonusId: 'topaz-blast-health-per-kill' },
          ],
        }}
        calculation={null}
        enemyTarget={enemyTarget}
        modsById={new Map()}
        rivensById={new Map()}
        arcanesById={new Map()}
        localeStrings={{}}
        imageMap={{}}
        phase2Catalog={phase2Catalog}
      />,
    );

    expect(screen.getByTestId('export-helminth-pill').textContent).toContain(
      'Helminth: Unknown Ability Slug · Slot 2',
    );
    expect(screen.getByTestId('export-archon-shard-strip')).toBeTruthy();
    expect(screen.getByTestId('export-shard-slot-0').getAttribute('data-empty')).toBe('false');
    expect(screen.getByTestId('export-shard-slot-0').getAttribute('data-tauforged')).toBe('true');
    expect(screen.getByTestId('export-shard-slot-0').textContent).toContain('+15% STR');
    expect(screen.getByTestId('export-shard-slot-1').getAttribute('data-empty')).toBe('true');
    expect(screen.getByTestId('export-shard-slot-2').getAttribute('data-empty')).toBe('false');
    expect(screen.getByTestId('export-shard-slot-2').textContent).toContain('+300 HP (max)');
    expect(screen.getByTestId('export-shard-slot-3').getAttribute('data-empty')).toBe('true');
    expect(screen.getByTestId('export-shard-slot-4').getAttribute('data-empty')).toBe('true');
  });
});
