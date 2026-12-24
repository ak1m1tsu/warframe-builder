import { useEffect, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import * as Tooltip from '@radix-ui/react-tooltip';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { useBuilderStore } from './store/useBuilderStore';
import { getLocalizedName, t } from './i18n';
import { TopBar } from './components/TopBar';
import { BuilderToolbar } from './components/BuilderToolbar';
import { WeaponConfigBar } from './components/WeaponConfigBar';
import { WarframeConfigBar } from './components/WarframeConfigBar';
import { ModGrid } from './components/ModGrid';
import { ModSearchPanel } from './components/ModSearchPanel';
import { StatPanel } from './components/StatPanel';
import { RivensPage } from './components/RivensPage';
import { LoadoutsPage } from './components/LoadoutsPage';

export function App() {
  const activeView = useBuilderStore((s) => s.activeView);
  const catalog = useBuilderStore((s) => s.catalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const isLoadingCatalog = useBuilderStore((s) => s.isLoadingCatalog);
  const catalogError = useBuilderStore((s) => s.catalogError);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const rivens = useBuilderStore((s) => s.rivens);

  const initCatalog = useBuilderStore((s) => s.initCatalog);
  const assignModToSlot = useBuilderStore((s) => s.assignModToSlot);
  const assignRivenToSlot = useBuilderStore((s) => s.assignRivenToSlot);
  const swapSlots = useBuilderStore((s) => s.swapSlots);
  const setHoveredCandidate = useBuilderStore((s) => s.setHoveredCandidate);

  const [draggingModId, setDraggingModId] = useState<string | null>(null);
  const [draggingRivenId, setDraggingRivenId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  useEffect(() => {
    void initCatalog();
  }, [initCatalog]);

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | { kind?: string; modId?: string; rivenId?: string }
      | undefined;
    if (data?.modId) {
      setDraggingModId(data.modId);
    }
    if (data?.rivenId) {
      setDraggingRivenId(data.rivenId);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    const activeData = event.active.data.current as
      | { kind?: string; modId?: string }
      | undefined;
    const overData = event.over?.data.current as
      | { kind?: string; slotIndex?: number }
      | undefined;
    if (activeData?.kind === 'catalog-mod' && activeData.modId) {
      setHoveredCandidate({
        modId: activeData.modId,
        targetSlotIndex: overData?.kind === 'slot' ? overData.slotIndex : undefined,
      });
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingModId(null);
    setDraggingRivenId(null);
    setHoveredCandidate(null);

    const activeData = event.active.data.current as
      | { kind?: string; modId?: string; rivenId?: string; slotIndex?: number }
      | undefined;
    const overData = event.over?.data.current as
      | { kind?: string; slotIndex?: number }
      | undefined;

    if (!activeData || !overData || overData.kind !== 'slot' || overData.slotIndex === undefined) {
      return;
    }

    if (activeData.kind === 'catalog-mod' && activeData.modId) {
      assignModToSlot(activeData.modId, overData.slotIndex);
    } else if (activeData.kind === 'catalog-riven' && activeData.rivenId) {
      assignRivenToSlot(activeData.rivenId, overData.slotIndex);
    } else if (activeData.kind === 'slot-mod' && activeData.slotIndex !== undefined) {
      swapSlots(activeData.slotIndex, overData.slotIndex);
    }
  };

  const draggingMod = draggingModId
    ? catalog?.mods.find((m) => m.id === draggingModId)
    : undefined;
  const draggingRiven = draggingRivenId
    ? rivens.find((r) => r.id === draggingRivenId)
    : undefined;

  return (
    <Tooltip.Provider delayDuration={200}>
      <div className="min-h-screen w-full overflow-x-hidden bg-void text-slate-100 grid-bg">
        <TopBar />

        <main className="mx-auto max-w-[1600px] px-3 py-3 lg:px-5 lg:py-4">
          {isLoadingCatalog ? (
            <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-slate-400">
              <Loader2 className="h-8 w-8 animate-spin text-orokin" />
              <p className="text-sm font-medium tracking-wide">{t('app.loading')}</p>
            </div>
          ) : catalogError ? (
            <div className="mx-auto mt-16 max-w-md rounded-xl border border-mismatch/40 bg-surface p-6 text-center">
              <AlertCircle className="mx-auto mb-3 h-8 w-8 text-mismatch" />
              <h1 className="text-base font-semibold text-slate-100">{t('app.error')}</h1>
              <p className="mt-1.5 font-mono text-xs text-slate-400">{catalogError}</p>
              <button
                type="button"
                onClick={() => void initCatalog()}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-orokin/50 bg-orokin/15 px-3 py-1.5 text-xs font-semibold text-orokin-light hover:bg-orokin/25"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t('app.retry')}</span>
              </button>
            </div>
          ) : !catalog || !activeBuild ? (
            <div className="mx-auto mt-16 max-w-md rounded-xl border border-border-subtle bg-surface p-6 text-center text-sm text-slate-400">
              {t('app.emptyData')}
            </div>
          ) : activeView === 'rivens' ? (
            <RivensPage />
          ) : activeView === 'loadouts' ? (
            <LoadoutsPage />
          ) : (
            <DndContext
              sensors={sensors}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
              onDragCancel={() => {
                setDraggingModId(null);
                setDraggingRivenId(null);
                setHoveredCandidate(null);
              }}
            >
              {/* Responsive workspace:
                  - 1024px (lg): 2-column center + right, mod search underneath or compact side
                  - 1440px (xl/2xl): crisp 3-column [ModSearch | Build+Grid | Stats+Enemy] */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[270px_minmax(0,1fr)_330px] xl:gap-4">
                {/* Left Column on xl+: Mod Search Panel */}
                <div className="order-3 xl:order-1">
                  <ModSearchPanel />
                </div>

                {/* Center Column: Toolbar + Config + Mod Grid */}
                <div className="order-1 flex min-w-0 flex-col gap-3 xl:order-2">
                  <BuilderToolbar />
                  <WarframeConfigBar />
                  <WeaponConfigBar />
                  <ModGrid />
                </div>

                {/* Right Column: Live Stats + Enemy Target */}
                <div className="order-2 min-w-0 xl:order-3">
                  <StatPanel />
                </div>
              </div>

              <DragOverlay dropAnimation={null}>
                {draggingRiven ? (
                  <div className="rounded-lg border border-purple-400 bg-surface-elevated px-3 py-2 shadow-2xl">
                    <div className="text-xs font-semibold text-purple-200">
                      {draggingRiven.name}
                    </div>
                    <div className="text-[10px] uppercase text-purple-400">
                      Riven
                    </div>
                  </div>
                ) : draggingMod ? (
                  <div className="rounded-lg border border-orokin bg-surface-elevated px-3 py-2 shadow-2xl orokin-glow">
                    <div className="text-xs font-semibold text-orokin-light">
                      {getLocalizedName(draggingMod, localeStrings)}
                    </div>
                    <div className="text-[10px] uppercase text-slate-400">
                      {draggingMod.rarity}
                    </div>
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          )}
        </main>
      </div>
    </Tooltip.Provider>
  );
}

export default App;
