import type { DamageType } from '@wf-builder/data';
import { t } from '../../i18n';

export const DAMAGE_STYLE_MAP: Record<
  DamageType,
  { bg: string; border: string; text: string; dot: string }
> = {
  impact: {
    bg: 'bg-dmg-impact/12',
    border: 'border-dmg-impact/35',
    text: 'text-dmg-impact',
    dot: 'bg-dmg-impact',
  },
  puncture: {
    bg: 'bg-dmg-puncture/12',
    border: 'border-dmg-puncture/35',
    text: 'text-dmg-puncture',
    dot: 'bg-dmg-puncture',
  },
  slash: {
    bg: 'bg-dmg-slash/12',
    border: 'border-dmg-slash/35',
    text: 'text-dmg-slash',
    dot: 'bg-dmg-slash',
  },
  heat: {
    bg: 'bg-dmg-heat/12',
    border: 'border-dmg-heat/35',
    text: 'text-dmg-heat',
    dot: 'bg-dmg-heat',
  },
  cold: {
    bg: 'bg-dmg-cold/12',
    border: 'border-dmg-cold/35',
    text: 'text-dmg-cold',
    dot: 'bg-dmg-cold',
  },
  electricity: {
    bg: 'bg-dmg-electricity/12',
    border: 'border-dmg-electricity/35',
    text: 'text-dmg-electricity',
    dot: 'bg-dmg-electricity',
  },
  toxin: {
    bg: 'bg-dmg-toxin/12',
    border: 'border-dmg-toxin/35',
    text: 'text-dmg-toxin',
    dot: 'bg-dmg-toxin',
  },
  blast: {
    bg: 'bg-dmg-blast/12',
    border: 'border-dmg-blast/35',
    text: 'text-dmg-blast',
    dot: 'bg-dmg-blast',
  },
  corrosive: {
    bg: 'bg-dmg-corrosive/12',
    border: 'border-dmg-corrosive/35',
    text: 'text-dmg-corrosive',
    dot: 'bg-dmg-corrosive',
  },
  gas: {
    bg: 'bg-dmg-gas/12',
    border: 'border-dmg-gas/35',
    text: 'text-dmg-gas',
    dot: 'bg-dmg-gas',
  },
  magnetic: {
    bg: 'bg-dmg-magnetic/12',
    border: 'border-dmg-magnetic/35',
    text: 'text-dmg-magnetic',
    dot: 'bg-dmg-magnetic',
  },
  radiation: {
    bg: 'bg-dmg-radiation/12',
    border: 'border-dmg-radiation/35',
    text: 'text-dmg-radiation',
    dot: 'bg-dmg-radiation',
  },
  viral: {
    bg: 'bg-dmg-viral/12',
    border: 'border-dmg-viral/35',
    text: 'text-dmg-viral',
    dot: 'bg-dmg-viral',
  },
  void: {
    bg: 'bg-dmg-void/12',
    border: 'border-dmg-void/35',
    text: 'text-dmg-void',
    dot: 'bg-dmg-void',
  },
  tau: {
    bg: 'bg-dmg-tau/12',
    border: 'border-dmg-tau/35',
    text: 'text-dmg-tau',
    dot: 'bg-dmg-tau',
  },
  bind: {
    bg: 'bg-dmg-bind/12',
    border: 'border-dmg-bind/35',
    text: 'text-dmg-bind',
    dot: 'bg-dmg-bind',
  },
  marrow: {
    bg: 'bg-dmg-marrow/12',
    border: 'border-dmg-marrow/35',
    text: 'text-dmg-marrow',
    dot: 'bg-dmg-marrow',
  },
  rend: {
    bg: 'bg-dmg-rend/12',
    border: 'border-dmg-rend/35',
    text: 'text-dmg-rend',
    dot: 'bg-dmg-rend',
  },
  true: {
    bg: 'bg-dmg-true/12',
    border: 'border-dmg-true/35',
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
        <span className="font-mono tabular-nums text-ink">
          {value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toFixed(1)}
        </span>
      )}
      {percent !== undefined && (
        <span className="font-mono tabular-nums text-ink-muted">
          {percent.toFixed(0)}%
        </span>
      )}
    </span>
  );
}
