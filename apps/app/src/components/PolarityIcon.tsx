import type { Polarity } from '@wf-builder/data';

export const POLARITY_CYCLE: readonly Polarity[] = [
  'none',
  'madurai',
  'vazarin',
  'naramon',
  'zenurik',
  'unairu',
  'penjaga',
  'umbra',
  'omni',
] as const;

export function nextPolarity(current: Polarity | undefined): Polarity {
  const idx = POLARITY_CYCLE.indexOf(current ?? 'none');
  return POLARITY_CYCLE[(idx + 1) % POLARITY_CYCLE.length] ?? 'none';
}

interface PolarityIconProps {
  polarity: Polarity;
  className?: string;
}

export function PolarityIcon({ polarity, className = 'h-3.5 w-3.5' }: PolarityIconProps) {
  switch (polarity) {
    case 'madurai': // V
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4 4l8 16 8-16h-3.5L12 13.5 7.5 4H4z" />
        </svg>
      );
    case 'vazarin': // D
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M5 4h7c5 0 8 3.2 8 8s-3 8-8 8H5V4zm3.5 3.5v9h3.2c3 0 4.8-1.8 4.8-4.5s-1.8-4.5-4.8-4.5H8.5z" />
        </svg>
      );
    case 'naramon': // Bar
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M3 9.5h18v3.5H3z" />
          <path d="M6 14.5h12V17H6z" opacity="0.6" />
        </svg>
      );
    case 'zenurik': // Scratch / double wave
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className={className} aria-hidden="true">
          <path d="M4 8c4-3 12 3 16 0" />
          <path d="M4 16c4-3 12 3 16 0" />
        </svg>
      );
    case 'unairu': // R / shield curve
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M6 4h7.5c3.5 0 5.5 2 5.5 5 0 2.4-1.4 4.1-3.5 4.7L19.5 20h-3.8l-3.4-5.7H9.5V20H6V4zm3.5 3.2v4h3.6c1.5 0 2.4-.8 2.4-2s-.9-2-2.4-2H9.5z" />
        </svg>
      );
    case 'penjaga': // Y
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4 4h4l4 7 4-7h4l-6.2 10.2V20h-3.6v-5.8L4 4z" />
        </svg>
      );
    case 'umbra': // U crescent
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 3l2.2 3.8L18 9l-2 3.5c0 4-2 6.8-4 8.5-2-1.7-4-4.5-4-8.5L6 9l3.8-2.2L12 3zm0 5.5L10.3 11l1.7 5.5 1.7-5.5L12 8.5z" />
        </svg>
      );
    case 'omni': // Radiant diamond
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2l3.2 6.8L22 12l-6.8 3.2L12 22l-3.2-6.8L2 12l6.8-3.2L12 2zm0 5.8L10.2 10.2 7.8 12l2.4 1.8L12 16.2l1.8-2.4L16.2 12l-2.4-1.8L12 7.8z" />
        </svg>
      );
    case 'aura': // Star / Aura
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2.5l2.8 6.4 6.7.6-5.1 4.5 1.6 6.5L12 17l-6 3.5 1.6-6.5-5.1-4.5 6.7-.6L12 2.5z" />
        </svg>
      );
    case 'none':
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="5" opacity="0.45" />
        </svg>
      );
  }
}

export function getPolarityColorClass(polarity: Polarity): string {
  switch (polarity) {
    case 'omni':
      return 'text-orokin-light';
    case 'umbra':
      return 'text-accent-riven';
    case 'aura':
      return 'text-energy-bright';
    case 'none':
      return 'text-ink-subtle';
    default:
      return 'text-ink-secondary';
  }
}
