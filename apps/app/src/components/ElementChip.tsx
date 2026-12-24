import type { DamageType } from '@wf-builder/data';
import { t } from '../i18n';

export const DAMAGE_STYLE_MAP: Record<
  DamageType,
  { bg: string; border: string; text: string; dot: string }
> = {
  impact: {
    bg: 'bg-slate-500/15',
    border: 'border-slate-400/30',
    text: 'text-dmg-impact',
    dot: 'bg-dmg-impact',
  },
  puncture: {
    bg: 'bg-slate-400/15',
    border: 'border-slate-300/30',
    text: 'text-dmg-puncture',
    dot: 'bg-dmg-puncture',
  },
  slash: {
    bg: 'bg-rose-400/15',
    border: 'border-rose-300/30',
    text: 'text-dmg-slash',
    dot: 'bg-dmg-slash',
  },
  heat: {
    bg: 'bg-orange-500/15',
    border: 'border-orange-400/35',
    text: 'text-dmg-heat',
    dot: 'bg-dmg-heat',
  },
  cold: {
    bg: 'bg-cyan-400/15',
    border: 'border-cyan-300/35',
    text: 'text-dmg-cold',
    dot: 'bg-dmg-cold',
  },
  electricity: {
    bg: 'bg-violet-500/15',
    border: 'border-violet-400/35',
    text: 'text-dmg-electricity',
    dot: 'bg-dmg-electricity',
  },
  toxin: {
    bg: 'bg-green-500/15',
    border: 'border-green-400/35',
    text: 'text-dmg-toxin',
    dot: 'bg-dmg-toxin',
  },
  blast: {
    bg: 'bg-orange-600/15',
    border: 'border-orange-500/35',
    text: 'text-dmg-blast',
    dot: 'bg-dmg-blast',
  },
  corrosive: {
    bg: 'bg-lime-500/15',
    border: 'border-lime-400/35',
    text: 'text-dmg-corrosive',
    dot: 'bg-dmg-corrosive',
  },
  gas: {
    bg: 'bg-teal-500/15',
    border: 'border-teal-400/35',
    text: 'text-dmg-gas',
    dot: 'bg-dmg-gas',
  },
  magnetic: {
    bg: 'bg-indigo-500/15',
    border: 'border-indigo-400/35',
    text: 'text-dmg-magnetic',
    dot: 'bg-dmg-magnetic',
  },
  radiation: {
    bg: 'bg-yellow-500/15',
    border: 'border-yellow-400/35',
    text: 'text-dmg-radiation',
    dot: 'bg-dmg-radiation',
  },
  viral: {
    bg: 'bg-pink-500/15',
    border: 'border-pink-400/35',
    text: 'text-dmg-viral',
    dot: 'bg-dmg-viral',
  },
  void: {
    bg: 'bg-sky-500/15',
    border: 'border-sky-400/35',
    text: 'text-dmg-void',
    dot: 'bg-dmg-void',
  },
  tau: {
    bg: 'bg-red-500/15',
    border: 'border-red-400/35',
    text: 'text-dmg-tau',
    dot: 'bg-dmg-tau',
  },
  bind: {
    bg: 'bg-rose-500/15',
    border: 'border-rose-400/35',
    text: 'text-dmg-bind',
    dot: 'bg-dmg-bind',
  },
  marrow: {
    bg: 'bg-amber-500/15',
    border: 'border-amber-400/35',
    text: 'text-dmg-marrow',
    dot: 'bg-dmg-marrow',
  },
  rend: {
    bg: 'bg-fuchsia-500/15',
    border: 'border-fuchsia-400/35',
    text: 'text-dmg-rend',
    dot: 'bg-dmg-rend',
  },
  true: {
    bg: 'bg-slate-200/15',
    border: 'border-slate-200/35',
    text: 'text-dmg-true',
    dot: 'bg-dmg-true',
  },
};

interface ElementChipProps {
  damageType: DamageType;
  value?: number;
  percent?: number;
  compact?: boolean;
}

export function ElementChip({ damageType, value, percent, compact = false }: ElementChipProps) {
  const style = DAMAGE_STYLE_MAP[damageType];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border ${style.bg} ${style.border} ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } font-medium leading-tight`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      <span className={style.text}>{t(`dmg.${damageType}`)}</span>
      {value !== undefined && (
        <span className="font-mono tabular-nums text-slate-100">
          {value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toFixed(1)}
        </span>
      )}
      {percent !== undefined && (
        <span className="font-mono tabular-nums text-slate-400">
          {percent.toFixed(0)}%
        </span>
      )}
    </span>
  );
}
