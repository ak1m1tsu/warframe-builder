import { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import {
  Check,
  Download,
  Flame,
  FolderOpen,
  Hammer,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Plus,
  Save,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type { Item, ItemCategory } from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore, type ActiveView } from '../store/useBuilderStore';
import { getAllItems, findItemById } from '../data/loader';
import { getLocalizedName, t } from '../i18n';
import { LazyGameImage, getPlatformAdapter } from '../platform/adapter';
import { buildToShareUrl, exportBuildJson, importBuildJson } from '../share/codec';
import { ExternalBuffsDrawer } from './ExternalBuffsDrawer';
import { ModularAssemblerModal } from './ModularAssemblerModal';
import { BuildCardExportModal } from './BuildCardExportModal';
import { OfflineManagerDialog } from './OfflineManagerDialog';

const PICKER_CATEGORIES: readonly Exclude<ItemCategory, 'exalted'>[] = [
  'warframe',
  'primary',
  'secondary',
  'melee',
] as const;

export function TopBar() {
  const activeView = useBuilderStore((s) => s.activeView);
  const setActiveView = useBuilderStore((s) => s.setActiveView);
  const catalog = useBuilderStore((s) => s.catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const savedBuilds = useBuilderStore((s) => s.savedBuilds);
  const rivens = useBuilderStore((s) => s.rivens);
  const selectItem = useBuilderStore((s) => s.selectItem);
  const setBuildName = useBuilderStore((s) => s.setBuildName);
  const saveCurrentBuild = useBuilderStore((s) => s.saveCurrentBuild);
  const loadBuildById = useBuilderStore((s) => s.loadBuildById);
  const duplicateSavedBuild = useBuilderStore((s) => s.duplicateSavedBuild);
  const deleteSavedBuild = useBuilderStore((s) => s.deleteSavedBuild);
  const setActiveBuild = useBuilderStore((s) => s.setActiveBuild);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<string>('primary');
  const [pickerQuery, setPickerQuery] = useState('');
  const [savedOpen, setSavedOpen] = useState(false);
  const [buffsOpen, setBuffsOpen] = useState(false);
  const [modularOpen, setModularOpen] = useState(false);
  const [cardExportOpen, setCardExportOpen] = useState(false);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [copiedState, setCopiedState] = useState<'idle' | 'copied'>('idle');
  const [savedState, setSavedState] = useState<'idle' | 'saved'>('idle');
  const [importError, setImportError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const activeBuffCount = useMemo(() => {
    const b = activeBuild?.standaloneBuffs;
    if (!b) return 0;
    const scalarCount = [
      b.roarPercent,
      b.nourishViralPercent,
      b.eclipsePercent,
      b.flatCritChance,
      b.additiveCritChance,
      b.critDamageAdditive,
      b.baseDamagePercent,
      b.fireRatePercent,
      b.reloadSpeedPercent,
      b.multishotPercent,
    ].filter((v) => typeof v === 'number' && v !== 0).length;
    const combiningCount = b.combiningElementalBuffs
      ? Object.values(b.combiningElementalBuffs).filter(
          (v) => typeof v === 'number' && v !== 0,
        ).length
      : 0;
    const standaloneCount = b.standaloneElementalBuffs
      ? Object.values(b.standaloneElementalBuffs).filter(
          (v) => typeof v === 'number' && v !== 0,
        ).length
      : 0;
    return scalarCount + combiningCount + standaloneCount;
  }, [activeBuild?.standaloneBuffs]);

  const currentItem = useMemo<Item | undefined>(() => {
    return resolveItemForBuild(catalog, modularCatalog, activeBuild);
  }, [catalog, modularCatalog, activeBuild]);

  const filteredItems = useMemo(() => {
    if (!catalog) return [];
    const query = pickerQuery.trim().toLowerCase();
    return getAllItems(catalog).filter((item) => {
      if (item.category !== pickerTab) return false;
      if (!query) return true;
      const localized = getLocalizedName(item, localeStrings).toLowerCase();
      return (
        localized.includes(query) ||
        item.name.toLowerCase().includes(query) ||
        item.subCategory.toLowerCase().includes(query)
      );
    });
  }, [catalog, pickerTab, pickerQuery, localeStrings]);

  const handleOpenPicker = () => {
    if (currentItem && currentItem.category !== 'exalted') {
      setPickerTab(currentItem.category);
    }
    setPickerQuery('');
    setPickerOpen(true);
  };

  const handleShare = async () => {
    if (!activeBuild) return;
    const url = buildToShareUrl(activeBuild, undefined, rivens);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback: still update hash
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${url.split('#')[1] ?? ''}`);
    }
    setCopiedState('copied');
    setTimeout(() => setCopiedState('idle'), 1800);
  };

  const handleSave = async () => {
    await saveCurrentBuild();
    setSavedState('saved');
    setTimeout(() => setSavedState('idle'), 1600);
  };

  const handleExport = async () => {
    if (!activeBuild) return;
    setExportError(null);
    const slug = activeBuild.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'warframe-build';
    try {
      await getPlatformAdapter().exportFile(`${slug}.json`, exportBuildJson(activeBuild));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('topbar.exportError');
      console.error('[TopBar] Export failed:', err);
      setExportError(msg);
      setTimeout(() => setExportError(null), 5000);
    }
  };

  const handleImport = async () => {
    setImportError(null);
    let raw: string | null = null;
    try {
      raw = await getPlatformAdapter().importFile();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('topbar.importError');
      console.error('[TopBar] Import failed:', err);
      setImportError(msg);
      setTimeout(() => setImportError(null), 5000);
      return;
    }
    if (!raw) return;
    const result = importBuildJson(raw);
    if (!result.ok) {
      setImportError(t('topbar.importError'));
      setTimeout(() => setImportError(null), 4000);
      return;
    }
    setActiveBuild(result.build);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-void-deep/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 lg:px-5">
        {/* Brand + Active Item Selector */}
        <div className="flex min-w-0 items-center gap-2.5 lg:gap-3">
          <div className="flex shrink-0 items-center gap-2 pr-1">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-orokin/40 bg-orokin/10 text-orokin">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
                <path d="M12 2L4 9l8 13 8-13-8-7zm0 3.3L16.7 9 12 16.5 7.3 9 12 5.3z" />
              </svg>
            </div>
            <div className="hidden leading-tight xl:block">
              <div className="text-xs font-bold tracking-[0.14em] text-orokin uppercase">
                {t('app.title')}
              </div>
              <div className="text-[10px] tracking-[0.18em] text-slate-500 uppercase">
                {t('app.subtitle')}
              </div>
            </div>
          </div>

          <Dialog.Root open={pickerOpen} onOpenChange={setPickerOpen}>
            <button
              type="button"
              onClick={handleOpenPicker}
              className="group flex min-w-0 items-center gap-2.5 rounded-lg border border-border-bright bg-surface-elevated px-2.5 py-1.5 text-left transition hover:border-orokin/60 hover:bg-surface-hover"
            >
              <LazyGameImage
                src={currentItem?.imagePath}
                alt={currentItem ? getLocalizedName(currentItem, localeStrings) : t('topbar.selectItem')}
                className="h-7 w-7 shrink-0"
              />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-100">
                  {currentItem ? getLocalizedName(currentItem, localeStrings) : t('topbar.selectItem')}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
                  <span className="text-energy">
                    {currentItem ? t(`category.${currentItem.category}`) : ''}
                  </span>
                  {currentItem?.subCategory && (
                    <>
                      <span>•</span>
                      <span className="truncate">{currentItem.subCategory}</span>
                    </>
                  )}
                </div>
              </div>
              <Search className="ml-1 h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-orokin" />
            </button>

            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs" />
              <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[82vh] w-[92vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-bright bg-surface p-4 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <Dialog.Title className="text-base font-semibold tracking-wide text-orokin">
                    {t('topbar.selectItem')}
                  </Dialog.Title>
                  <Dialog.Close className="rounded-md p-1 text-slate-400 hover:bg-surface-hover hover:text-slate-100">
                    <X className="h-4 w-4" />
                  </Dialog.Close>
                </div>

                <Tabs.Root value={pickerTab} onValueChange={setPickerTab} className="flex min-h-0 flex-1 flex-col">
                  <Tabs.List className="mb-3 grid grid-cols-4 gap-1 rounded-lg border border-border-subtle bg-void p-1">
                    {PICKER_CATEGORIES.map((cat) => (
                      <Tabs.Trigger
                        key={cat}
                        value={cat}
                        className="rounded-md px-2 py-1.5 text-xs font-medium text-slate-400 transition data-[state=active]:bg-surface-elevated data-[state=active]:text-orokin data-[state=active]:shadow-xs"
                      >
                        {t(`category.${cat}`)}
                      </Tabs.Trigger>
                    ))}
                  </Tabs.List>

                  <div className="relative mb-3">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      autoFocus
                      value={pickerQuery}
                      onChange={(e) => setPickerQuery(e.target.value)}
                      placeholder={t('topbar.searchItems')}
                      className="w-full rounded-lg border border-border-subtle bg-void py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-energy focus:outline-none"
                    />
                  </div>

                  <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                    {filteredItems.map((item) => {
                      const isSelected = item.id === activeBuild?.itemId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            selectItem(item.id);
                            setPickerOpen(false);
                          }}
                          className={`flex items-center gap-3 rounded-lg border p-2.5 text-left transition ${
                            isSelected
                              ? 'border-orokin/60 bg-orokin/10'
                              : 'border-border-subtle bg-surface-elevated/70 hover:border-border-bright hover:bg-surface-hover'
                          }`}
                        >
                          <LazyGameImage
                            src={item.imagePath}
                            alt={getLocalizedName(item, localeStrings)}
                            className="h-10 w-10 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium text-slate-100">
                              {getLocalizedName(item, localeStrings)}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                              <span className="truncate">{item.subCategory}</span>
                              {item.isAdversary && (
                                <span className="rounded bg-amber-500/20 px-1 py-0.2 text-[9px] font-semibold text-amber-300 uppercase">
                                  Valence
                                </span>
                              )}
                              {item.category !== 'warframe' && item.incarnon && (
                                <span className="rounded bg-energy/20 px-1 py-0.2 text-[9px] font-semibold text-energy-bright uppercase">
                                  Incarnon
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                    {filteredItems.length === 0 && (
                      <div className="col-span-full py-10 text-center text-sm text-slate-500">
                        {t('search.noResults')}
                      </div>
                    )}
                  </div>
                </Tabs.Root>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>

          {/* Build Name Input */}
          <input
            type="text"
            value={activeBuild?.name ?? ''}
            onChange={(e) => setBuildName(e.target.value)}
            placeholder={t('topbar.buildName')}
            aria-label={t('topbar.buildName')}
            className="hidden h-9 w-36 rounded-lg border border-border-subtle bg-void px-2.5 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:border-orokin/70 focus:outline-none md:block xl:w-48"
          />

          {/* Phase 2 View Switcher Tabs */}
          <nav
            aria-label="Primary Views"
            className="flex items-center gap-0.5 rounded-lg border border-border-subtle bg-void p-0.5"
          >
            {(
              [
                ['builder', t('nav.builder'), Wrench],
                ['loadouts', t('nav.loadouts'), Layers],
                ['rivens', t('nav.rivens'), Sparkles],
              ] as const satisfies readonly [ActiveView, string, typeof Wrench][]
            ).map(([viewId, label, Icon]) => {
              const active = activeView === viewId;
              return (
                <button
                  key={viewId}
                  type="button"
                  onClick={() => setActiveView(viewId)}
                  aria-label={label}
                  title={label}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition lg:px-2.5 ${
                    active
                      ? viewId === 'rivens'
                        ? 'bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/40'
                        : 'bg-surface-elevated text-orokin-light ring-1 ring-orokin/35'
                      : 'text-slate-400 hover:bg-surface-elevated/60 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {importError && (
            <span
              role="alert"
              className="rounded-md border border-mismatch/40 bg-mismatch/15 px-2 py-1 text-[11px] text-mismatch"
            >
              {importError}
            </span>
          )}
          {exportError && (
            <span
              role="alert"
              className="rounded-md border border-mismatch/40 bg-mismatch/15 px-2 py-1 text-[11px] text-mismatch"
            >
              {exportError}
            </span>
          )}

          {/* Modular Assembler button */}
          <button
            type="button"
            onClick={() => setModularOpen(true)}
            title={t('topbar.modular')}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-surface-elevated px-2 text-xs font-medium text-slate-200 transition hover:border-orokin/50 hover:text-orokin"
          >
            <Hammer className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{t('topbar.modular')}</span>
          </button>

          {/* External Buffs button */}
          <button
            type="button"
            onClick={() => setBuffsOpen(true)}
            disabled={!activeBuild}
            aria-label={t('topbar.externalBuffs')}
            title={t('topbar.externalBuffs')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition disabled:opacity-40 ${
              activeBuffCount > 0
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                : 'border-border-subtle bg-surface-elevated text-slate-200 hover:border-amber-400/50 hover:text-amber-200'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{t('topbar.externalBuffs')}</span>
            {activeBuffCount > 0 && (
              <span className="rounded bg-void/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-amber-300">
                {activeBuffCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!activeBuild}
            aria-label={savedState === 'saved' ? t('topbar.saved') : t('topbar.save')}
            title={savedState === 'saved' ? t('topbar.saved') : t('topbar.save')}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-2.5 text-xs font-medium text-slate-200 transition hover:border-orokin/50 hover:text-orokin disabled:opacity-40"
          >
            {savedState === 'saved' ? (
              <Check className="h-3.5 w-3.5 text-match" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {savedState === 'saved' ? t('topbar.saved') : t('topbar.save')}
            </span>
          </button>

          {/* Saved Builds Drawer / Dialog */}
          <Dialog.Root open={savedOpen} onOpenChange={setSavedOpen}>
            <Dialog.Trigger asChild>
              <button
                type="button"
                aria-label={t('topbar.savedBuilds')}
                title={t('topbar.savedBuilds')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-2.5 text-xs font-medium text-slate-200 transition hover:border-energy/50 hover:text-energy-bright"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('topbar.savedBuilds')}</span>
                <span className="rounded bg-void px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-400">
                  {savedBuilds.length}
                </span>
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs" />
              <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[80vh] w-[92vw] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-bright bg-surface p-4 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <Dialog.Title className="text-base font-semibold text-orokin">
                    {t('topbar.savedBuilds')}
                  </Dialog.Title>
                  <Dialog.Close className="rounded-md p-1 text-slate-400 hover:bg-surface-hover hover:text-slate-100">
                    <X className="h-4 w-4" />
                  </Dialog.Close>
                </div>

                <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
                  {savedBuilds.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border-subtle bg-void/50 py-10 text-center text-sm text-slate-500">
                      {t('topbar.noSavedBuilds')}
                    </div>
                  ) : (
                    savedBuilds.map((b) => {
                      const item = catalog ? findItemById(catalog, b.itemId) : undefined;
                      return (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-elevated p-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-slate-100">
                              {b.name}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                              <span className="text-energy">
                                {item ? getLocalizedName(item, localeStrings) : b.itemId}
                              </span>
                              <span>•</span>
                              <span>
                                {t('topbar.updateTime', {
                                  date: new Date(b.updatedAt).toLocaleDateString(),
                                })}
                              </span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                loadBuildById(b.id);
                                setSavedOpen(false);
                              }}
                              className="rounded-md border border-energy/40 bg-energy/15 px-2.5 py-1 text-xs font-medium text-energy-bright hover:bg-energy/25"
                            >
                              {t('topbar.load')}
                            </button>
                            <button
                              type="button"
                              onClick={() => void duplicateSavedBuild(b)}
                              title={t('topbar.duplicate')}
                              className="rounded-md border border-border-subtle bg-void p-1.5 text-slate-400 hover:border-border-bright hover:text-slate-100"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteSavedBuild(b.id)}
                              title={t('topbar.delete')}
                              className="rounded-md border border-border-subtle bg-void p-1.5 text-slate-400 hover:border-mismatch/50 hover:text-mismatch"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>

          <button
            type="button"
            onClick={() => void handleShare()}
            disabled={!activeBuild}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-orokin/40 bg-orokin/15 px-2.5 text-xs font-semibold text-orokin-light transition hover:bg-orokin/25 disabled:opacity-40"
          >
            {copiedState === 'copied' ? (
              <Check className="h-3.5 w-3.5 text-match" />
            ) : (
              <Share2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {copiedState === 'copied' ? t('topbar.copied') : t('topbar.share')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setCardExportOpen(true)}
            disabled={!activeBuild}
            title={t('topbar.exportPng')}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-surface-elevated px-2 text-xs font-medium text-slate-300 transition hover:border-orokin/50 hover:text-orokin-light disabled:opacity-40"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{t('topbar.exportPng')}</span>
          </button>

          <button
            type="button"
            onClick={() => setOfflineOpen(true)}
            title={t('topbar.offline')}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-surface-elevated px-2 text-xs font-medium text-slate-300 transition hover:border-energy/50 hover:text-energy-bright"
          >
            <HardDrive className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={!activeBuild}
            title={t('topbar.exportJson')}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-surface-elevated px-2 text-xs font-medium text-slate-300 transition hover:border-border-bright hover:text-slate-100 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{t('topbar.exportJson')}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleImport()}
            title={t('topbar.importJson')}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-surface-elevated px-2 text-xs font-medium text-slate-300 transition hover:border-border-bright hover:text-slate-100"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{t('topbar.importJson')}</span>
          </button>
        </div>
      </div>

      <ExternalBuffsDrawer open={buffsOpen} onOpenChange={setBuffsOpen} />
      <ModularAssemblerModal open={modularOpen} onOpenChange={setModularOpen} />
      <BuildCardExportModal open={cardExportOpen} onOpenChange={setCardExportOpen} />
      <OfflineManagerDialog open={offlineOpen} onOpenChange={setOfflineOpen} />
    </header>
  );
}
