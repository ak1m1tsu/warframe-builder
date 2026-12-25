import * as Dialog from '@radix-ui/react-dialog';
import { Code2, Database, ExternalLink, Globe, Info, ShieldAlert, User, X } from 'lucide-react';
import appPackage from '../../../package.json';
import { t, useLocale, type Locale } from '../../i18n';

const REPO_URL = 'https://github.com/ak1m1tsu/warframe-builder';
const AUTHOR = 'ak1m1tsu';

interface AboutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AboutModal({ open, onOpenChange }: AboutModalProps) {
  const version = appPackage.version;
  const { locale, setLocale } = useLocale();

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[88vh] w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-bright bg-surface p-5 shadow-2xl">
          <div className="mb-3 flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-orokin/45 bg-orokin/12 text-orokin">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
                  <path d="M12 2L4 9l8 13 8-13-8-7zm0 3.3L16.7 9 12 16.5 7.3 9 12 5.3z" />
                </svg>
              </div>
              <div>
                <Dialog.Title className="flex items-center gap-2 text-base font-bold text-ink">
                  <span>{t('about.title')}</span>
                  <span className="rounded border border-orokin/40 bg-orokin/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-orokin-light">
                    v{version}
                  </span>
                </Dialog.Title>
                <Dialog.Description className="text-xs text-ink-muted">
                  {t('rail.subtitle')}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              aria-label={t('about.close')}
              className="rounded-md p-1 text-ink-muted transition hover:bg-surface-hover hover:text-ink"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <div className="space-y-4 overflow-y-auto pr-1 text-xs leading-relaxed text-ink-secondary">
            <p>{t('about.description')}</p>

            {/* Language Selector */}
            <label className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-elevated p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-ink-muted uppercase">
                <Globe className="h-3.5 w-3.5 text-orokin" />
                <span>{t('about.language')}</span>
              </div>
              <select
                value={locale}
                onChange={(e) => setLocale(e.target.value as Locale)}
                aria-label={t('about.language')}
                className="h-8 w-full rounded-md border border-border-subtle bg-void px-2.5 text-xs font-semibold text-ink focus:border-orokin focus:outline-none sm:w-auto sm:min-w-[160px]"
              >
                <option value="en">{t('about.langEn')}</option>
                <option value="ru">{t('about.langRu')}</option>
              </select>
            </label>

            {/* Metadata Grid */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-border-subtle bg-surface-elevated p-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                  <Info className="h-3 w-3 text-orokin" />
                  <span>{t('about.version')}</span>
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-ink">
                  {version}
                </div>
              </div>

              <div className="rounded-lg border border-border-subtle bg-surface-elevated p-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                  <User className="h-3 w-3 text-energy" />
                  <span>{t('about.author')}</span>
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-ink">{AUTHOR}</div>
              </div>
            </div>

            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 rounded-lg border border-orokin/40 bg-orokin/10 px-3 py-2.5 text-xs font-semibold text-orokin-light transition hover:bg-orokin/18"
            >
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 shrink-0" />
                <div>
                  <div className="text-[10px] font-medium tracking-wider uppercase opacity-80">
                    {t('about.repository')}
                  </div>
                  <div className="font-mono">{t('about.openRepo')}</div>
                </div>
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a>

            {/* Stack */}
            <div className="space-y-1.5 rounded-lg border border-border-subtle bg-surface-elevated p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-ink-muted uppercase">
                <Code2 className="h-3.5 w-3.5 text-orokin" />
                <span>{t('about.stackTitle')}</span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5 font-mono text-[10.5px]">
                {[
                  'React 19',
                  'TypeScript 5.8',
                  'Vite 6',
                  'Tailwind CSS v4',
                  'Tauri v2',
                  'Zustand 5',
                  'Radix UI',
                  '@dnd-kit',
                  'Dexie.js',
                  'Zod',
                  'fflate',
                  'html-to-image',
                ].map((tech) => (
                  <span
                    key={tech}
                    className="rounded border border-border-subtle bg-surface px-1.5 py-0.5 text-ink-secondary"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </div>

            {/* Data sources */}
            <div className="space-y-1.5 rounded-lg border border-border-subtle bg-surface-elevated p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-ink-muted uppercase">
                <Database className="h-3.5 w-3.5 text-energy" />
                <span>{t('about.dataTitle')}</span>
              </div>
              <ul className="space-y-1 text-[11px] text-ink-secondary">
                <li>• {t('about.dataWiki')}</li>
                <li>• {t('about.dataPublicExport')}</li>
                <li>• {t('about.dataOverrides')}</li>
                <li>• {t('about.dataMarket')}</li>
              </ul>
            </div>

            {/* Disclaimer */}
            <div className="rounded-lg border border-warn/35 bg-warn/10 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-warn uppercase">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>{t('about.disclaimerTitle')}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-ink-secondary">
                {t('about.disclaimerBody')}
              </p>
            </div>
          </div>

          <div className="mt-4 flex justify-end border-t border-border-subtle pt-3">
            <Dialog.Close className="h-8 rounded-lg border border-border-subtle bg-surface-elevated px-4 text-xs font-semibold text-ink transition hover:border-border-bright hover:bg-surface-hover">
              {t('about.close')}
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
