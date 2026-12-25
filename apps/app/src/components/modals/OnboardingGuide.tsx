import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { useBuilderStore } from '../../store/useBuilderStore';
import { t } from '../../i18n';

export const GUIDE_STORAGE_KEY = 'wf-builder-guide-completed';

interface GuideStep {
  id: string;
  selector: string;
  titleKey: string;
  bodyKey: string;
  requiresBuilder?: boolean;
}

const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: 'item-picker',
    selector: '[data-tour="item-picker"]',
    titleKey: 'guide.step1.title',
    bodyKey: 'guide.step1.body',
  },
  {
    id: 'mod-grid',
    selector: '[data-tour="mod-grid"]',
    titleKey: 'guide.step2.title',
    bodyKey: 'guide.step2.body',
    requiresBuilder: true,
  },
  {
    id: 'config-and-buffs',
    selector: '[data-tour="config-and-buffs"]',
    titleKey: 'guide.step3.title',
    bodyKey: 'guide.step3.body',
    requiresBuilder: true,
  },
  {
    id: 'stat-panel',
    selector: '[data-tour="stat-panel"]',
    titleKey: 'guide.step4.title',
    bodyKey: 'guide.step4.body',
    requiresBuilder: true,
  },
  {
    id: 'view-switcher',
    selector: '[data-tour="view-switcher"]',
    titleKey: 'guide.step5.title',
    bodyKey: 'guide.step5.body',
  },
  {
    id: 'tools-menu',
    selector: '[data-tour="tools-menu"]',
    titleKey: 'guide.step6.title',
    bodyKey: 'guide.step6.body',
  },
  {
    id: 'theme-toggle',
    selector: '[data-tour="theme-toggle"]',
    titleKey: 'guide.step7.title',
    bodyKey: 'guide.step7.body',
  },
  {
    id: 'help-buttons',
    selector: '[data-tour="help-buttons"]',
    titleKey: 'guide.step8.title',
    bodyKey: 'guide.step8.body',
  },
];

interface SpotlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface OnboardingGuideProps {
  open: boolean;
  onClose: () => void;
}

export function shouldAutoOpenGuide(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(GUIDE_STORAGE_KEY) !== '1';
  } catch {
    return false;
  }
}

export function markGuideCompleted(): void {
  try {
    window.localStorage.setItem(GUIDE_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export function OnboardingGuide({ open, onClose }: OnboardingGuideProps) {
  const activeView = useBuilderStore((s) => s.activeView);
  const setActiveView = useBuilderStore((s) => s.setActiveView);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  const step = GUIDE_STEPS[stepIndex] ?? GUIDE_STEPS[0]!;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === GUIDE_STEPS.length - 1;

  const finish = useCallback(() => {
    markGuideCompleted();
    setStepIndex(0);
    onClose();
  }, [onClose]);

  const measureTarget = useCallback(() => {
    if (typeof window === 'undefined') return;
    setViewport({ width: window.innerWidth, height: window.innerHeight });

    const el = document.querySelector(step.selector);
    if (!el) {
      setRect(null);
      return;
    }

    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) {
      setRect(null);
      return;
    }

    const pad = 6;
    const x = Math.max(0, r.left - pad);
    const y = Math.max(0, r.top - pad);
    const maxW = window.innerWidth - x;
    const maxH = window.innerHeight - y;
    setRect({
      x,
      y,
      width: Math.min(maxW, r.width + pad * 2),
      height: Math.min(maxH, r.height + pad * 2),
    });
  }, [step.selector]);

  useEffect(() => {
    if (!open) return;
    setStepIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (step.requiresBuilder && activeView !== 'builder') {
      setActiveView('builder');
    }
    const el = document.querySelector(step.selector);
    if (el && typeof el.scrollIntoView === 'function') {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    const raf = window.requestAnimationFrame(measureTarget);
    const timer = window.setTimeout(measureTarget, 180);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [open, step, activeView, setActiveView, measureTarget]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (isLast) finish();
        else setStepIndex((i) => Math.min(GUIDE_STEPS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isLast, finish]);

  if (!open) return null;

  const { width: vw, height: vh } = viewport;
  const rx = 10;

  // Build SVG evenodd path: outer viewport rect + inner rounded spotlight cutout
  const cutoutPath = rect
    ? [
        `M 0 0 H ${vw} V ${vh} H 0 Z`,
        `M ${rect.x + rx} ${rect.y}`,
        `H ${rect.x + rect.width - rx}`,
        `Q ${rect.x + rect.width} ${rect.y} ${rect.x + rect.width} ${rect.y + rx}`,
        `V ${rect.y + rect.height - rx}`,
        `Q ${rect.x + rect.width} ${rect.y + rect.height} ${rect.x + rect.width - rx} ${rect.y + rect.height}`,
        `H ${rect.x + rx}`,
        `Q ${rect.x} ${rect.y + rect.height} ${rect.x} ${rect.y + rect.height - rx}`,
        `V ${rect.y + rx}`,
        `Q ${rect.x} ${rect.y} ${rect.x + rx} ${rect.y} Z`,
      ].join(' ')
    : `M 0 0 H ${vw} V ${vh} H 0 Z`;

  // Compute safe popover card position near spotlight (or centered fallback)
  const cardWidth = Math.min(360, vw - 24);
  const estimatedCardHeight = 220;
  let cardLeft = Math.max(12, Math.round((vw - cardWidth) / 2));
  let cardTop = Math.max(12, Math.round((vh - estimatedCardHeight) / 2));

  if (rect) {
    const spaceBelow = vh - (rect.y + rect.height);
    const spaceAbove = rect.y;
    if (spaceBelow >= estimatedCardHeight + 16) {
      cardTop = rect.y + rect.height + 12;
      cardLeft = Math.min(vw - cardWidth - 12, Math.max(12, rect.x));
    } else if (spaceAbove >= estimatedCardHeight + 16) {
      cardTop = rect.y - estimatedCardHeight - 12;
      cardLeft = Math.min(vw - cardWidth - 12, Math.max(12, rect.x));
    } else {
      // Side placement or center near bottom
      cardTop = Math.max(12, Math.min(vh - estimatedCardHeight - 12, rect.y + 12));
      if (rect.x + rect.width + cardWidth + 24 <= vw) {
        cardLeft = rect.x + rect.width + 12;
      } else if (rect.x - cardWidth - 24 >= 0) {
        cardLeft = rect.x - cardWidth - 12;
      } else {
        cardLeft = Math.max(12, Math.round((vw - cardWidth) / 2));
        cardTop = Math.max(12, vh - estimatedCardHeight - 16);
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(step.titleKey)}
      className="fixed inset-0 z-[70]"
    >
      {/* Full-viewport SVG spotlight overlay with fill-rule="evenodd" cutout */}
      <svg
        width={vw}
        height={vh}
        viewBox={`0 0 ${vw} ${vh}`}
        className="pointer-events-auto fixed inset-0 h-full w-full"
        onClick={finish}
        aria-hidden="true"
      >
        <path
          d={cutoutPath}
          fillRule="evenodd"
          clipRule="evenodd"
          fill="rgba(7, 9, 14, 0.72)"
        />
        {rect && (
          <rect
            x={rect.x}
            y={rect.y}
            width={rect.width}
            height={rect.height}
            rx={rx}
            fill="none"
            stroke="#d4af37"
            strokeWidth="2"
          />
        )}
      </svg>

      {/* Tour Step Card */}
      <div
        className="fixed z-[71] rounded-xl border border-orokin/60 bg-surface p-4 shadow-2xl orokin-glow"
        style={{
          width: `${cardWidth}px`,
          left: `${cardLeft}px`,
          top: `${cardTop}px`,
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-orokin uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {t('guide.stepCounter', {
                current: stepIndex + 1,
                total: GUIDE_STEPS.length,
              })}
            </span>
          </div>
          <button
            type="button"
            onClick={finish}
            aria-label={t('guide.skip')}
            className="rounded-md p-1 text-ink-muted transition hover:bg-surface-hover hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <h3 className="mt-1.5 text-sm font-bold text-ink">{t(step.titleKey)}</h3>
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{t(step.bodyKey)}</p>

        {/* Step progress dots */}
        <div className="mt-3 flex items-center gap-1.5" aria-hidden="true">
          {GUIDE_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              tabIndex={-1}
              onClick={() => setStepIndex(idx)}
              className={`h-1.5 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-5 bg-orokin'
                  : idx < stepIndex
                    ? 'w-1.5 bg-orokin/50'
                    : 'w-1.5 bg-border-bright'
              }`}
            />
          ))}
        </div>

        {/* Navigation buttons */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
          <button
            type="button"
            onClick={finish}
            className="text-xs font-medium text-ink-muted transition hover:text-ink"
          >
            {t('guide.skip')}
          </button>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-surface-elevated px-2.5 text-xs font-medium text-ink-secondary transition hover:border-border-bright hover:text-ink"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>{t('guide.back')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) finish();
                else setStepIndex((i) => Math.min(GUIDE_STEPS.length - 1, i + 1));
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-orokin/60 bg-orokin/20 px-3 text-xs font-semibold text-orokin-light transition hover:bg-orokin/30"
            >
              <span>{isLast ? t('guide.finish') : t('guide.next')}</span>
              {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
