import { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import {
  Check,
  Download,
  FilePlus2,
  Flame,
  FolderOpen,
  Hammer,
  HardDrive,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Layers,
  Menu,
  Moon,
  Plus,
  Save,
  Search,
  Share2,
  Sigma,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type { Item, ItemCategory } from '@wf-builder/data';
import appPackage from '../../../package.json';
import { resolveItemForBuild, useBuilderStore, type ActiveView } from '../../store/useBuilderStore';
import { createEmptyBuild, findItemById, getAllItems } from '../../lib/data/loader';
import { getLocalizedName, t } from '../../i18n';
import { getLocalizedSubCategory } from '../../i18n/labels';
import { LazyGameImage, getPlatformAdapter } from '../../lib/platform/adapter';
import { buildToShareUrl, exportBuildJson, importBuildJson } from '../../lib/share/codec';
import type { ThemeMode } from '../../theme/useTheme';
import { ExternalBuffsDrawer } from '../../features/builder/ExternalBuffsDrawer';
import { ModularAssemblerModal } from '../../features/builder/ModularAssemblerModal';
import { BuildCardExportModal } from '../../features/export/BuildCardExportModal';
import { OfflineManagerDialog } from '../modals/OfflineManagerDialog';

const PICKER_CATEGORIES: readonly Exclude<ItemCategory, 'exalted'>[] = [
  'warframe',
  'primary',
  'secondary',
  'melee',
] as const;

interface TopBarProps {
  theme: ThemeMode;
  onSetTheme: (theme: ThemeMode) => void;
  onOpenAbout: () => void;
  onOpenFormulas: () => void;
  onReplayTour: () => void;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

export function TopBar({
  theme,
  onSetTheme,
  onOpenAbout,
  onOpenFormulas,
  onReplayTour,
  mobileOpen,
  onMobileOpenChange,
}: TopBarProps) {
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
      const localizedSubCat = getLocalizedSubCategory(item.subCategory).toLowerCase();
      return (
        localized.includes(query) ||
        item.name.toLowerCase().includes(query) ||
        item.subCategory.toLowerCase().includes(query) ||
        localizedSubCat.includes(query)
      );
    });
  }, [catalog, pickerTab, pickerQuery, localeStrings]);

  const handleOpenPicker = () => {
    if (currentItem && currentItem.category !== 'exalted') {
      setPickerTab(currentItem.category);
    }
    setPickerQuery('');
    setPickerOpen(true);
    onMobileOpenChange(false);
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

  const handleNewBuild = () => {
    if (!currentItem) return;
    setActiveBuild(createEmptyBuild(currentItem));
    setActiveView('builder');
  };

  const handleSave = async () => {
    await saveCurrentBuild();
    setSavedState('saved');
    setTimeout(() => setSavedState('idle'), 1600);
  };

  const handleExport = async () => {
    if (!activeBuild) return;
    setExportError(null);
    const slug =
      activeBuild.name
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

  const railContent = (
    <div className="flex h-full flex-col bg-void-deep">
      {/* Brand Lockup */}
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border-subtle px-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-orokin/50 bg-orokin/12 text-orokin">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
              <path d="M12 2L4 9l8 13 8-13-8-7zm0 3.3L16.7 9 12 16.5 7.3 9 12 5.3z" />
            </svg>
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[11px] font-bold tracking-[0.12em] text-ink uppercase">
              {t('app.title')}
            </div>
            <div className="flex items-center gap-1.5 text-[9.5px] tracking-[0.08em] text-ink-muted uppercase">
              <span className="truncate">{t('rail.subtitle')}</span>
              <span className="font-mono text-orokin-light">v{appPackage.version}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onMobileOpenChange(false)}
          aria-label={t('rail.closeMenu')}
          className="rounded-md p-1 text-ink-muted hover:bg-surface-hover hover:text-ink lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Rail Body */}
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-2.5 py-2.5">
        {/* Active Item Switcher Card */}
        <div data-tour="item-picker">
          <button
            type="button"
            onClick={handleOpenPicker}
            className="group flex w-full items-center gap-2 rounded-lg border border-border-bright bg-surface p-1.5 text-left transition hover:border-orokin/70 hover:bg-surface-hover"
          >
            <LazyGameImage
              src={currentItem?.imagePath}
              alt={currentItem ? getLocalizedName(currentItem, localeStrings) : t('topbar.selectItem')}
              className="h-8 w-8 shrink-0 rounded-md bg-void"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-bold text-ink">
                {currentItem ? getLocalizedName(currentItem, localeStrings) : t('topbar.selectItem')}
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-[10px] font-medium tracking-wider uppercase">
                <span className="text-orokin-light">
                  {currentItem ? t(`category.${currentItem.category}`) : ''}
                </span>
                {currentItem?.subCategory && (
                  <>
                    <span className="text-ink-subtle">·</span>
                    <span className="truncate text-ink-muted">{getLocalizedSubCategory(currentItem.subCategory)}</span>
                  </>
                )}
              </div>
            </div>
            <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted transition group-hover:text-orokin" />
          </button>
        </div>

        {/* Primary Workspace Navigation */}
        <nav data-tour="view-switcher" aria-label={t('rail.primaryViewsAria')} className="space-y-0.5">
          <div className="px-2 pb-0.5 text-[9px] font-bold tracking-[0.14em] text-ink-muted uppercase">
            {t('rail.sectionNav')}
          </div>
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
                onClick={() => {
                  setActiveView(viewId);
                  onMobileOpenChange(false);
                }}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-7.5 w-full items-center gap-2 rounded-md px-2.5 text-xs font-semibold transition ${
                  active
                    ? viewId === 'rivens'
                      ? 'bg-accent-riven-strong/15 text-accent-riven'
                      : 'bg-orokin/12 text-orokin-light'
                    : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                }`}
              >
                {active && (
                  <span
                    className={`absolute inset-y-1.5 left-0 w-0.5 rounded-full ${
                      viewId === 'rivens' ? 'bg-accent-riven-strong' : 'bg-orokin'
                    }`}
                  />
                )}
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Utility Tools */}
        <div className="space-y-0.5 border-t border-border-subtle pt-2">
          <div className="px-2 pb-0.5 text-[9px] font-bold tracking-[0.14em] text-ink-muted uppercase">
            {t('rail.sectionTools')}
          </div>

          <button
            type="button"
            onClick={() => {
              setBuffsOpen(true);
              onMobileOpenChange(false);
            }}
            disabled={!activeBuild}
            aria-label={t('topbar.externalBuffs')}
            className={`flex h-7 w-full items-center justify-between gap-2 rounded-md px-2.5 text-xs font-medium transition disabled:opacity-40 ${
              activeBuffCount > 0
                ? 'bg-energy/12 text-energy-bright'
                : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Flame className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t('topbar.externalBuffs')}</span>
            </span>
            {activeBuffCount > 0 && (
              <span className="rounded bg-energy/20 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-energy-bright">
                {activeBuffCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setModularOpen(true);
              onMobileOpenChange(false);
            }}
            className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-xs font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink"
          >
            <Hammer className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('topbar.modular')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSavedOpen(true);
              onMobileOpenChange(false);
            }}
            aria-label={t('topbar.savedBuilds')}
            className="flex h-7 w-full items-center justify-between gap-2 rounded-md px-2.5 text-xs font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink"
          >
            <span className="flex min-w-0 items-center gap-2">
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t('topbar.savedBuilds')}</span>
            </span>
            <span className="rounded bg-surface px-1.5 py-0.2 font-mono text-[10px] tabular-nums text-ink-muted ring-1 ring-border-subtle">
              {savedBuilds.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOfflineOpen(true);
              onMobileOpenChange(false);
            }}
            className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-xs font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink"
          >
            <HardDrive className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('topbar.offline')}</span>
          </button>
        </div>

        {/* Share & Export */}
        <div
          data-tour="tools-menu"
          className="space-y-0.5 border-t border-border-subtle pt-2"
        >
          <div className="px-2 pb-0.5 text-[9px] font-bold tracking-[0.14em] text-ink-muted uppercase">
            {t('rail.sectionExport')}
          </div>

          <button
            type="button"
            onClick={() => void handleShare()}
            disabled={!activeBuild}
            className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-xs font-medium text-ink-secondary transition hover:bg-orokin/12 hover:text-orokin-light disabled:opacity-40"
          >
            {copiedState === 'copied' ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-match" />
            ) : (
              <Share2 className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">
              {copiedState === 'copied' ? t('topbar.copied') : t('topbar.share')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCardExportOpen(true);
              onMobileOpenChange(false);
            }}
            disabled={!activeBuild}
            className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-xs font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink disabled:opacity-40"
          >
            <ImageIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('rail.exportPngShort')}</span>
          </button>

          <div className="grid grid-cols-2 gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={!activeBuild}
              title={t('topbar.exportJson')}
              className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-border-subtle bg-surface px-1.5 text-[11px] font-medium text-ink-secondary transition hover:border-border-bright hover:text-ink disabled:opacity-40"
            >
              <Download className="h-3 w-3 shrink-0" />
              <span>{t('topbar.exportJson')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleImport()}
              title={t('topbar.importJson')}
              className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-border-subtle bg-surface px-1.5 text-[11px] font-medium text-ink-secondary transition hover:border-border-bright hover:text-ink"
            >
              <Upload className="h-3 w-3 shrink-0" />
              <span>{t('topbar.importJson')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Rail: Reference + Theme Switcher */}
      <div className="shrink-0 space-y-2 border-t border-border-subtle bg-void-deep p-2.5">
        <div data-tour="help-buttons" className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => {
              onOpenFormulas();
              onMobileOpenChange(false);
            }}
            className="flex flex-col items-center justify-center gap-0.5 rounded-md border border-border-subtle bg-surface py-1.5 text-[10px] font-medium text-ink-secondary transition hover:border-orokin/50 hover:text-orokin-light"
          >
            <Sigma className="h-3.5 w-3.5" />
            <span>{t('rail.formulas')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onReplayTour();
              onMobileOpenChange(false);
            }}
            title={t('topbar.guide')}
            className="flex flex-col items-center justify-center gap-0.5 rounded-md border border-border-subtle bg-surface py-1.5 text-[10px] font-medium text-ink-secondary transition hover:border-orokin/50 hover:text-orokin-light"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>{t('rail.guide')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenAbout();
              onMobileOpenChange(false);
            }}
            className="flex flex-col items-center justify-center gap-0.5 rounded-md border border-border-subtle bg-surface py-1.5 text-[10px] font-medium text-ink-secondary transition hover:border-orokin/50 hover:text-orokin-light"
          >
            <Info className="h-3.5 w-3.5" />
            <span>{t('rail.about')}</span>
          </button>
        </div>

        {/* Segmented Light / Dark Toggle */}
        <div
          data-tour="theme-toggle"
          role="group"
          aria-label={t('theme.toggle')}
          className="grid grid-cols-2 gap-1 rounded-lg border border-border-subtle bg-void p-0.5"
        >
          <button
            type="button"
            onClick={() => onSetTheme('light')}
            aria-pressed={theme === 'light'}
            className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold transition ${
              theme === 'light'
                ? 'bg-surface text-orokin-light shadow-xs ring-1 ring-border-subtle'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            <span>{t('theme.light')}</span>
          </button>
          <button
            type="button"
            onClick={() => onSetTheme('dark')}
            aria-pressed={theme === 'dark'}
            className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold transition ${
              theme === 'dark'
                ? 'bg-surface text-orokin-light shadow-xs ring-1 ring-border-subtle'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            <span>{t('theme.dark')}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Left Rail */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-[236px] lg:flex-col lg:border-r lg:border-border-subtle">
        {railContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="dialog-overlay fixed inset-0 backdrop-blur-xs"
            onClick={() => onMobileOpenChange(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-[260px] max-w-[85vw] flex-col border-r border-border-bright shadow-2xl">
            {railContent}
          </aside>
        </div>
      )}

      {/* Slim Single-Line Top Context Header */}
      <header className="sticky top-0 z-30 h-[52px] border-b border-border-subtle bg-surface/95 backdrop-blur-md lg:pl-[236px]">
        <div className="flex h-full items-center justify-between gap-2 px-3 lg:px-4">
          {/* Left: Mobile Menu + View Badge + Inline Build Name */}
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() => onMobileOpenChange(true)}
              aria-label={t('rail.openMenu')}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-surface-elevated text-ink-secondary hover:border-border-bright hover:text-ink lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <span className="hidden shrink-0 rounded border border-orokin/40 bg-orokin/10 px-2 py-0.5 text-[10px] font-bold tracking-[0.1em] text-orokin-light uppercase whitespace-nowrap sm:inline-block">
              {activeView === 'builder'
                ? t('nav.builder')
                : activeView === 'loadouts'
                  ? t('nav.loadouts')
                  : t('nav.rivens')}
            </span>

            {activeView === 'builder' && activeBuild ? (
              <input
                type="text"
                value={activeBuild.name}
                onChange={(e) => setBuildName(e.target.value)}
                placeholder={t('topbar.buildName')}
                aria-label={t('topbar.buildName')}
                className="h-8 w-full max-w-[260px] min-w-[120px] rounded-md border border-border-subtle bg-void px-2.5 text-sm font-semibold text-ink placeholder:text-ink-subtle focus:border-orokin focus:outline-none"
              />
            ) : (
              <h1 className="truncate text-sm font-bold text-ink">
                {activeView === 'loadouts' ? t('loadout.pageTitle') : t('riven.pageTitle')}
              </h1>
            )}
          </div>

          {/* Right: Inline Errors + New + Save */}
          <div className="flex shrink-0 items-center gap-1.5">
            {importError && (
              <span
                role="alert"
                className="hidden rounded-md border border-mismatch/40 bg-mismatch/12 px-2 py-1 text-[11px] whitespace-nowrap text-mismatch md:inline"
              >
                {importError}
              </span>
            )}
            {exportError && (
              <span
                role="alert"
                className="hidden rounded-md border border-mismatch/40 bg-mismatch/12 px-2 py-1 text-[11px] whitespace-nowrap text-mismatch md:inline"
              >
                {exportError}
              </span>
            )}

            <button
              type="button"
              onClick={handleNewBuild}
              disabled={!currentItem}
              aria-label={t('topbar.newBuild')}
              title={t('topbar.newBuildTitle')}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border-subtle bg-surface-elevated px-2.5 text-xs font-semibold whitespace-nowrap text-ink-secondary transition hover:border-orokin/50 hover:text-orokin-light disabled:opacity-40"
            >
              <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{t('topbar.newBuild')}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!activeBuild}
              aria-label={savedState === 'saved' ? t('topbar.saved') : t('topbar.save')}
              title={savedState === 'saved' ? t('topbar.saved') : t('topbar.save')}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-orokin/55 bg-orokin px-2.5 text-xs font-semibold whitespace-nowrap text-white transition hover:opacity-90 disabled:opacity-40 dark:text-[#0b0e14]"
            >
              {savedState === 'saved' ? (
                <Check className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Save className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {savedState === 'saved' ? t('topbar.saved') : t('topbar.save')}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Item Picker Dialog */}
      <Dialog.Root open={pickerOpen} onOpenChange={setPickerOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 backdrop-blur-xs" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[82vh] w-[92vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-bright bg-surface p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <Dialog.Title className="text-base font-bold text-orokin">
                {t('topbar.selectItem')}
              </Dialog.Title>
              <Dialog.Close className="rounded-md p-1 text-ink-muted hover:bg-surface-hover hover:text-ink">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>

            <Tabs.Root value={pickerTab} onValueChange={setPickerTab} className="flex min-h-0 flex-1 flex-col">
              <Tabs.List className="mb-3 grid grid-cols-4 gap-1 rounded-lg border border-border-subtle bg-void p-1">
                {PICKER_CATEGORIES.map((cat) => (
                  <Tabs.Trigger
                    key={cat}
                    value={cat}
                    className="rounded-md px-2 py-1.5 text-xs font-semibold text-ink-muted transition data-[state=active]:bg-surface data-[state=active]:text-orokin-light data-[state=active]:shadow-xs"
                  >
                    {t(`category.${cat}`)}
                  </Tabs.Trigger>
                ))}
              </Tabs.List>

              <div className="relative mb-3">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                <input
                  type="text"
                  autoFocus
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder={t('topbar.searchItems')}
                  className="w-full rounded-lg border border-border-subtle bg-void py-2 pr-3 pl-9 text-sm text-ink placeholder:text-ink-subtle focus:border-energy focus:outline-none"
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
                          ? 'border-orokin/70 bg-orokin/10'
                          : 'border-border-subtle bg-surface-elevated hover:border-border-bright hover:bg-surface-hover'
                      }`}
                    >
                      <LazyGameImage
                        src={item.imagePath}
                        alt={getLocalizedName(item, localeStrings)}
                        className="h-10 w-10 shrink-0 rounded bg-void"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-ink">
                          {getLocalizedName(item, localeStrings)}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                          <span className="truncate">{getLocalizedSubCategory(item.subCategory)}</span>
                          {item.isAdversary && (
                            <span className="rounded bg-accent-amber-strong/15 px-1 py-0.2 text-[9px] font-semibold text-accent-amber uppercase">
                              {t('config.valenceShort')}
                            </span>
                          )}
                          {item.category !== 'warframe' && item.incarnon && (
                            <span className="rounded bg-energy/15 px-1 py-0.2 text-[9px] font-semibold text-energy-bright uppercase">
                              {t('config.incarnonForm')}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {filteredItems.length === 0 && (
                  <div className="col-span-full py-10 text-center text-sm text-ink-subtle">
                    {t('search.noResults')}
                  </div>
                )}
              </div>
            </Tabs.Root>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Saved Builds Dialog */}
      <Dialog.Root open={savedOpen} onOpenChange={setSavedOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 backdrop-blur-xs" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[80vh] w-[92vw] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-bright bg-surface p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <Dialog.Title className="text-base font-bold text-orokin">
                {t('topbar.savedBuilds')}
              </Dialog.Title>
              <Dialog.Close className="rounded-md p-1 text-ink-muted hover:bg-surface-hover hover:text-ink">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>

            <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
              {savedBuilds.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border-subtle bg-void/50 py-10 text-center text-sm text-ink-subtle">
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
                        <div className="truncate text-sm font-semibold text-ink">
                          {b.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-muted">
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
                          className="rounded-md border border-border-subtle bg-void p-1.5 text-ink-muted hover:border-border-bright hover:text-ink"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteSavedBuild(b.id)}
                          title={t('topbar.delete')}
                          className="rounded-md border border-border-subtle bg-void p-1.5 text-ink-muted hover:border-mismatch/50 hover:text-mismatch"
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

      <ExternalBuffsDrawer open={buffsOpen} onOpenChange={setBuffsOpen} />
      <ModularAssemblerModal open={modularOpen} onOpenChange={setModularOpen} />
      <BuildCardExportModal open={cardExportOpen} onOpenChange={setCardExportOpen} />
      <OfflineManagerDialog open={offlineOpen} onOpenChange={setOfflineOpen} />
    </>
  );
}
