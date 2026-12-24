import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Flame, RotateCcw, X } from 'lucide-react';
import type { ExternalBuffs } from '@wf-builder/data';
import { useBuilderStore } from '../store/useBuilderStore';
import { t } from '../i18n';

interface ExternalBuffsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface BuffFieldDef {
  key: keyof Pick<
    ExternalBuffs,
    | 'roarPercent'
    | 'nourishViralPercent'
    | 'eclipsePercent'
    | 'flatCritChance'
    | 'baseDamagePercent'
    | 'fireRatePercent'
    | 'multishotPercent'
  >;
  labelKey: string;
  accent: string;
  placeholder: string;
  step?: number;
}

const BUFF_FIELDS: BuffFieldDef[] = [
  {
    key: 'roarPercent',
    labelKey: 'buffs.roar',
    accent: 'text-orokin-light',
    placeholder: 'e.g. 30',
    step: 5,
  },
  {
    key: 'nourishViralPercent',
    labelKey: 'buffs.nourishViral',
    accent: 'text-dmg-viral',
    placeholder: 'e.g. 45',
    step: 5,
  },
  {
    key: 'eclipsePercent',
    labelKey: 'buffs.eclipse',
    accent: 'text-amber-300',
    placeholder: 'e.g. 150',
    step: 10,
  },
  {
    key: 'flatCritChance',
    labelKey: 'buffs.flatCrit',
    accent: 'text-energy-bright',
    placeholder: 'e.g. 45',
    step: 5,
  },
  {
    key: 'baseDamagePercent',
    labelKey: 'buffs.baseDamage',
    accent: 'text-slate-100',
    placeholder: 'e.g. 165',
    step: 10,
  },
  {
    key: 'fireRatePercent',
    labelKey: 'buffs.fireRate',
    accent: 'text-sky-300',
    placeholder: 'e.g. 60',
    step: 5,
  },
  {
    key: 'multishotPercent',
    labelKey: 'buffs.multishot',
    accent: 'text-match',
    placeholder: 'e.g. 60',
    step: 5,
  },
];

export function ExternalBuffsDrawer({ open, onOpenChange }: ExternalBuffsDrawerProps) {
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const setStandaloneBuffs = useBuilderStore((s) => s.setStandaloneBuffs);
  const clearStandaloneBuffs = useBuilderStore((s) => s.clearStandaloneBuffs);

  const [draft, setDraft] = useState<ExternalBuffs>({});

  useEffect(() => {
    if (open) {
      setDraft({ ...(activeBuild?.standaloneBuffs ?? {}) });
    }
  }, [open, activeBuild]);

  const handleApply = () => {
    const cleaned: ExternalBuffs = {};
    for (const f of BUFF_FIELDS) {
      const val = draft[f.key];
      if (typeof val === 'number' && Number.isFinite(val) && val !== 0) {
        cleaned[f.key] = val;
      }
    }
    setStandaloneBuffs(Object.keys(cleaned).length > 0 ? cleaned : undefined);
    onOpenChange(false);
  };

  const handleReset = () => {
    setDraft({});
    clearStandaloneBuffs();
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-bright bg-surface p-4 shadow-2xl">
          <div className="mb-1 flex items-center justify-between">
            <Dialog.Title className="flex items-center gap-2 text-base font-semibold tracking-wide text-orokin">
              <Flame className="h-4 w-4" />
              <span>{t('buffs.title')}</span>
            </Dialog.Title>
            <Dialog.Close className="rounded-md p-1 text-slate-400 hover:bg-surface-hover hover:text-slate-100">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          <p className="mb-3 text-xs text-slate-400">{t('buffs.subtitle')}</p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {BUFF_FIELDS.map((field) => {
              const rawVal = draft[field.key];
              return (
                <label
                  key={field.key}
                  className="flex flex-col gap-1 rounded-lg border border-border-subtle bg-surface-elevated p-2"
                >
                  <span className={`text-[11px] font-semibold ${field.accent}`}>
                    {t(field.labelKey)}
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step={field.step ?? 1}
                      value={rawVal !== undefined ? rawVal : ''}
                      placeholder={field.placeholder}
                      onChange={(e) => {
                        const txt = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          [field.key]: txt === '' ? undefined : Number(txt),
                        }));
                      }}
                      className="h-8 w-full rounded-md border border-border-subtle bg-void px-2 font-mono text-xs tabular-nums text-slate-100 placeholder:text-slate-600 focus:border-orokin focus:outline-none"
                    />
                    <span className="font-mono text-[11px] text-slate-500">%</span>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-void px-3 text-xs font-medium text-slate-300 transition hover:border-mismatch/50 hover:text-mismatch"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('buffs.reset')}</span>
            </button>
            <div className="flex items-center gap-2">
              <Dialog.Close className="h-8 rounded-lg border border-border-subtle bg-surface-elevated px-3 text-xs font-medium text-slate-300 hover:bg-surface-hover">
                Cancel
              </Dialog.Close>
              <button
                type="button"
                onClick={handleApply}
                className="h-8 rounded-lg border border-orokin/50 bg-orokin/20 px-3.5 text-xs font-semibold text-orokin-light transition hover:bg-orokin/30"
              >
                {t('buffs.apply')}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
