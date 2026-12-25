import { Fragment, type JSX, type ReactNode } from 'react';
import { Crosshair, Shield, Users, Zap } from 'lucide-react';
import type { DamageType, Polarity } from '@wf-builder/data';
import { DAMAGE_STYLE_MAP } from './ElementChip';
import { PolarityIcon, getPolarityColorClass } from './PolarityIcon';
import { t } from '../../i18n';

const DAMAGE_TAG_MAP: Record<string, DamageType> = {
  DT_CORROSIVE_COLOR: 'corrosive',
  DT_ELECTRICITY_COLOR: 'electricity',
  DT_EXPLOSION_COLOR: 'blast',
  DT_FIRE_COLOR: 'heat',
  DT_FREEZE_COLOR: 'cold',
  DT_GAS_COLOR: 'gas',
  DT_IMPACT_COLOR: 'impact',
  DT_MAGNETIC_COLOR: 'magnetic',
  DT_POISON_COLOR: 'toxin',
  DT_PUNCTURE_COLOR: 'puncture',
  DT_RADIANT_COLOR: 'void',
  DT_RADIATION_COLOR: 'radiation',
  DT_SENTIENT: 'tau',
  DT_SENTIENT_COLOR: 'tau',
  DT_SLASH_COLOR: 'slash',
  DT_VIRAL_COLOR: 'viral',
};

const POLARITY_TAG_MAP: Record<string, { polarity: Polarity; label: string }> = {
  MADURAI_CLEAN: { polarity: 'madurai', label: 'Madurai' },
  NARAMON_CLEAN: { polarity: 'naramon', label: 'Naramon' },
  UNAIRU_CLEAN: { polarity: 'unairu', label: 'Unairu' },
  VAZARIN_CLEAN: { polarity: 'vazarin', label: 'Vazarin' },
  ZENURIK_CLEAN: { polarity: 'zenurik', label: 'Zenurik' },
};

const DAMAGE_LABEL_MAP: Record<DamageType, string> = {
  impact: 'Impact',
  puncture: 'Puncture',
  slash: 'Slash',
  heat: 'Heat',
  cold: 'Cold',
  electricity: 'Electricity',
  toxin: 'Toxin',
  blast: 'Blast',
  corrosive: 'Corrosive',
  gas: 'Gas',
  magnetic: 'Magnetic',
  radiation: 'Radiation',
  viral: 'Viral',
  void: 'Void',
  tau: 'Tau',
  bind: 'Bind',
  marrow: 'Marrow',
  rend: 'Rend',
  true: 'True',
};

const LINE_SPLIT_RE = /\r\n|\n|<LINE_SEPARATOR>/gi;
const TAG_RE = /<([^>]+)>/g;
const FOLLOWING_WORD_RE = /^([^\s<.,;:!?()[\]{}"']+)/;

function splitDescriptionLines(raw: string): string[] {
  return raw
    .split(LINE_SPLIT_RE)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function stripModDescription(raw: string): string {
  return raw
    .replace(LINE_SPLIT_RE, ' ')
    .replace(TAG_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderUtilityTag(tagName: string, key: string): ReactNode | null {
  switch (tagName) {
    case 'ENERGY':
      return (
        <span
          key={key}
          role="img"
          aria-label={t('stats.energy')}
          title={t('stats.energy')}
          className="mx-0.5 inline-flex items-center align-[-1px] text-energy-bright"
        >
          <Zap className="h-3 w-3" aria-hidden="true" />
        </span>
      );
    case 'SHIELD':
      return (
        <span
          key={key}
          role="img"
          aria-label={t('stats.shield')}
          title={t('stats.shield')}
          className="mx-0.5 inline-flex items-center align-[-1px] text-accent-sky"
        >
          <Shield className="h-3 w-3" aria-hidden="true" />
        </span>
      );
    case 'AFFINITY_SHARE':
      return (
        <span
          key={key}
          role="img"
          aria-label={t('modDesc.affinityRange')}
          title={t('modDesc.affinityRange')}
          className="mx-0.5 inline-flex items-center align-[-1px] text-orokin-light"
        >
          <Users className="h-3 w-3" aria-hidden="true" />
        </span>
      );
    case 'SECONDARY_FIRE':
      return (
        <span
          key={key}
          role="img"
          aria-label={t('modDesc.secondaryFire')}
          title={t('modDesc.secondaryFire')}
          className="mx-0.5 inline-flex items-center align-[-1px] text-accent-amber"
        >
          <Crosshair className="h-3 w-3" aria-hidden="true" />
        </span>
      );
    case 'LOWER_IS_BETTER':
      return null;
    default:
      return null;
  }
}

function parseLine(line: string, lineKey: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let tokenIdx = 0;

  while (cursor < line.length) {
    TAG_RE.lastIndex = cursor;
    const match = TAG_RE.exec(line);
    if (!match) {
      nodes.push(line.slice(cursor));
      break;
    }

    if (match.index > cursor) {
      nodes.push(line.slice(cursor, match.index));
    }

    const rawTagName = (match[1] ?? '').trim().toUpperCase();
    const afterTag = match.index + match[0].length;
    const key = `${lineKey}-${tokenIdx++}`;

    const damageType = DAMAGE_TAG_MAP[rawTagName];
    if (damageType) {
      const style = DAMAGE_STYLE_MAP[damageType];
      const remainder = line.slice(afterTag);
      const wordMatch = FOLLOWING_WORD_RE.exec(remainder);
      if (wordMatch && wordMatch[1]) {
        const word = wordMatch[1];
        nodes.push(
          <span key={key} className={`font-medium ${style.text}`}>
            <span
              className={`mr-0.5 inline-block h-1.5 w-1.5 rounded-full align-[0.5px] ${style.dot}`}
              aria-hidden="true"
            />
            {word}
          </span>,
        );
        cursor = afterTag + word.length;
      } else {
        const label = t(`dmg.${damageType}`) || DAMAGE_LABEL_MAP[damageType];
        nodes.push(
          <span
            key={key}
            role="img"
            aria-label={label}
            title={label}
            className={`inline-block h-1.5 w-1.5 rounded-full align-[1px] ${style.dot}`}
          />,
        );
        cursor = afterTag;
      }
      continue;
    }

    const polarityInfo = POLARITY_TAG_MAP[rawTagName];
    if (polarityInfo) {
      const polarityLabel = t(`polarity.${polarityInfo.polarity}`) || polarityInfo.label;
      nodes.push(
        <span
          key={key}
          role="img"
          aria-label={polarityLabel}
          title={polarityLabel}
          className={`mr-0.5 inline-flex items-center align-[-1px] ${getPolarityColorClass(polarityInfo.polarity)}`}
        >
          <PolarityIcon polarity={polarityInfo.polarity} className="inline-block h-3 w-3" />
        </span>,
      );
      cursor = afterTag;
      continue;
    }

    const utilityNode = renderUtilityTag(rawTagName, key);
    if (utilityNode) {
      nodes.push(utilityNode);
    }

    cursor = afterTag;
  }

  return nodes;
}

export interface ModDescriptionProps {
  text?: string;
  clamped?: boolean;
  className?: string;
}

export function ModDescription({ text, clamped, className }: ModDescriptionProps): JSX.Element | null {
  if (!text) return null;

  const lines = splitDescriptionLines(text);
  if (lines.length === 0) return null;

  if (clamped) {
    return (
      <div className={`line-clamp-2 ${className ?? ''}`.trim()}>
        {lines.map((line, idx) => (
          <Fragment key={idx}>
            {idx > 0 && <span className="text-ink-subtle"> · </span>}
            {parseLine(line, `c${idx}`)}
          </Fragment>
        ))}
      </div>
    );
  }

  return (
    <div className={`space-y-1 ${className ?? ''}`.trim()}>
      {lines.map((line, idx) => (
        <div key={idx}>{parseLine(line, `l${idx}`)}</div>
      ))}
    </div>
  );
}
