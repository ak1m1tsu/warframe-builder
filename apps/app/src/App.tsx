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
import { AlertCircle, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import appPackage from '../package.json';
import { useBuilderStore } from './store/useBuilderStore';
import { getLocalizedName, t, useLocale } from './i18n';
import { getLocalizedRarity } from './i18n/labels';
import { useTheme } from './theme/useTheme';
import { TopBar } from './components/layout/TopBar';
import { BuilderTelemetryStrip } from './features/builder/BuilderTelemetryStrip';
import { BuilderToolbar } from './features/builder/BuilderToolbar';
import { WeaponConfigBar } from './features/builder/WeaponConfigBar';
import { WarframeConfigBar } from './features/builder/WarframeConfigBar';
import { ModGrid } from './features/builder/ModGrid';
import { ModSearchPanel } from './features/builder/ModSearchPanel';
import { StatPanel } from './features/builder/StatPanel';
import { RivensPage } from './features/rivens/RivensPage';
import { LoadoutsPage } from './features/loadouts/LoadoutsPage';
import { OnboardingGuide, shouldAutoOpenGuide } from './components/modals/OnboardingGuide';
import { AboutModal } from './components/modals/AboutModal';
import { FormulasModal } from './components/modals/FormulasModal';
import { useHydrateMarketData } from './features/pricing/useMarketPrices';

export function App() {
  const { theme, setTheme } = useTheme();
  const { locale } = useLocale();
  const activeView = useBuilderStore((s) => s.activeView);
  const catalog = useBuilderStore((s) => s.catalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const isLoadingCatalog = useBuilderStore((s) => s.isLoadingCatalog);
  const catalogError = useBuilderStore((s) => s.catalogError);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const rivens = useBuilderStore((s) => s.rivens);

  const initCatalog = useBuilderStore((s) => s.initCatalog);
  const setLocaleStringsFor = useBuilderStore((s) => s.setLocaleStringsFor);
  const assignModToSlot = useBuilderStore((s) => s.assignModToSlot);
  const assignRivenToSlot = useBuilderStore((s) => s.assignRivenToSlot);
  const swapSlots = useBuilderStore((s) => s.swapSlots);
  const setHoveredCandidate = useBuilderStore((s) => s.setHoveredCandidate);

  const [draggingModId, setDraggingModId] = useState<string | null>(null);
  const [draggingRivenId, setDraggingRivenId] = useState<string | null>(null);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [formulasOpen, setFormulasOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  useEffect(() => {
    void initCatalog();
  }, [initCatalog]);

  useEffect(() => {
    void setLocaleStringsFor(locale);
  }, [locale, setLocaleStringsFor]);

  useEffect(() => {
    if (!isLoadingCatalog && catalog && activeBuild && shouldAutoOpenGuide()) {
      const timer = window.setTimeout(() => setGuideOpen(true), 250);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isLoadingCatalog, catalog, activeBuild]);

  useHydrateMarketData();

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
      <div className="flex min-h-screen w-full flex-col overflow-x-hidden bg-void grid-bg text-ink">
        <TopBar
          theme={theme}
          onSetTheme={setTheme}
          onOpenAbout={() => setAboutOpen(true)}
          onOpenFormulas={() => setFormulasOpen(true)}
          onReplayTour={() => setGuideOpen(true)}
          mobileOpen={mobileRailOpen}
          onMobileOpenChange={setMobileRailOpen}
        />

        <main className="min-w-0 flex-1 px-3 py-3 lg:pl-[252px] lg:pr-4 lg:py-3.5">
          <div className="mx-auto max-w-[1480px]">
            {isLoadingCatalog ? (
              <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-ink-muted">
                <Loader2 className="h-8 w-8 animate-spin text-orokin" />
                <p className="text-sm font-medium tracking-wide">{t('app.loading')}</p>
              </div>
            ) : catalogError ? (
              <div className="mx-auto mt-16 max-w-md rounded-xl border border-mismatch/40 bg-surface p-6 text-center">
                <AlertCircle className="mx-auto mb-3 h-8 w-8 text-mismatch" />
                <h1 className="text-base font-semibold text-ink">{t('app.error')}</h1>
                <p className="mt-1.5 font-mono text-xs text-ink-muted">{catalogError}</p>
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
              <div className="mx-auto mt-16 max-w-md rounded-xl border border-border-subtle bg-surface p-6 text-center text-sm text-ink-muted">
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
                <div className="flex flex-col gap-3">
                  {/* Combo 3: Streamlined single-row live KPI telemetry strip */}
                  <BuilderTelemetryStrip />

                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_336px] xl:gap-4">
                    {/* Main Workbench Column */}
                    <div className="order-1 flex min-w-0 flex-col gap-3">
                      <div data-tour="config-and-buffs" className="flex flex-col gap-3">
                        <BuilderToolbar />
                        <WarframeConfigBar />
                        <WeaponConfigBar />
                      </div>
                      <div data-tour="mod-grid">
                        <ModGrid />
                      </div>
                      <ModSearchPanel />
                    </div>

                    {/* Right Telemetry Dock */}
                    <div data-tour="stat-panel" className="order-2 min-w-0">
                      <StatPanel />
                    </div>
                  </div>
                </div>

                <DragOverlay dropAnimation={null}>
                  {draggingRiven ? (
                    <div className="rounded-lg border border-accent-riven-strong bg-surface-elevated px-3 py-2 shadow-2xl">
                      <div className="text-xs font-semibold text-accent-riven">
                        {draggingRiven.name}
                      </div>
                      <div className="text-[10px] uppercase text-accent-riven-strong">{t('riven.badge')}</div>
                    </div>
                  ) : draggingMod ? (
                    <div className="rounded-lg border border-orokin bg-surface-elevated px-3 py-2 shadow-2xl orokin-glow">
                      <div className="text-xs font-semibold text-orokin-light">
                        {getLocalizedName(draggingMod, localeStrings)}
                      </div>
                      <div className="text-[10px] uppercase text-ink-muted">
                        {getLocalizedRarity(draggingMod.rarity)}
                      </div>
                    </div>
                  ) : null}
                </DragOverlay>
              </DndContext>
            )}
          </div>
        </main>

        <footer className="border-t border-border-subtle bg-void-deep/70 lg:pl-[236px]">
          <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-[11px] text-ink-muted lg:px-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold text-orokin">
                v{appPackage.version}
              </span>
              <span className="text-ink-faint">·</span>
              <span>ak1m1tsu</span>
              <span className="hidden text-ink-faint sm:inline">·</span>
              <span className="hidden sm:inline">{t('footer.unofficial')}</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setFormulasOpen(true)}
                className="transition hover:text-orokin-light"
              >
                {t('topbar.formulas')}
              </button>
              <button
                type="button"
                onClick={() => setAboutOpen(true)}
                className="transition hover:text-orokin-light"
              >
                {t('topbar.about')}
              </button>
              <a
                href="https://github.com/ak1m1tsu/warframe-builder"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 transition hover:text-energy-bright"
              >
                <span>{t('footer.source')}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </footer>

        <OnboardingGuide open={guideOpen} onClose={() => setGuideOpen(false)} />
        <FormulasModal open={formulasOpen} onOpenChange={setFormulasOpen} />
        <AboutModal open={aboutOpen} onOpenChange={setAboutOpen} />
      </div>
    </Tooltip.Provider>
  );
}

export default App;
