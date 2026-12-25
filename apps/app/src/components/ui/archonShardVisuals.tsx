import type {
  ArchonShardBonus,
  ArchonShardColor,
  ArchonShardSlot,
  Phase2Catalog,
} from '@wf-builder/data';
import { getLocale, getLocalizedAbilityName, t } from '../../i18n';

export interface ArchonShardPalette {
  label: string;
  core: string;
  mid: string;
  light: string;
  border: string;
  tauBorder: string;
  bgTint: string;
  textClass: string;
  borderClass: string;
  bgClass: string;
  tauBorderClass: string;
}

export const ARCHON_SHARD_PALETTE: Record<ArchonShardColor, ArchonShardPalette> = {
  crimson: {
    label: 'Crimson',
    core: '#9f1239',
    mid: '#f43f5e',
    light: '#fda4af',
    border: 'rgba(244, 63, 94, 0.5)',
    tauBorder: 'rgba(251, 113, 133, 0.9)',
    bgTint: 'rgba(244, 63, 94, 0.12)',
    textClass: 'text-accent-rose',
    borderClass: 'border-accent-rose-strong/45',
    bgClass: 'bg-accent-rose-strong/10',
    tauBorderClass: 'border-accent-rose-strong/85',
  },
  amber: {
    label: 'Amber',
    core: '#b45309',
    mid: '#f59e0b',
    light: '#fde68a',
    border: 'rgba(245, 158, 11, 0.5)',
    tauBorder: 'rgba(252, 211, 77, 0.9)',
    bgTint: 'rgba(245, 158, 11, 0.12)',
    textClass: 'text-accent-amber',
    borderClass: 'border-accent-amber-strong/45',
    bgClass: 'bg-accent-amber-strong/10',
    tauBorderClass: 'border-accent-amber-strong/85',
  },
  azure: {
    label: 'Azure',
    core: '#0369a1',
    mid: '#38bdf8',
    light: '#bae6fd',
    border: 'rgba(56, 189, 248, 0.5)',
    tauBorder: 'rgba(125, 211, 252, 0.9)',
    bgTint: 'rgba(56, 189, 248, 0.12)',
    textClass: 'text-accent-sky',
    borderClass: 'border-accent-sky-strong/45',
    bgClass: 'bg-accent-sky-strong/10',
    tauBorderClass: 'border-accent-sky-strong/85',
  },
  topaz: {
    label: 'Topaz',
    core: '#c2410c',
    mid: '#fb923c',
    light: '#fed7aa',
    border: 'rgba(251, 146, 60, 0.5)',
    tauBorder: 'rgba(253, 186, 116, 0.9)',
    bgTint: 'rgba(251, 146, 60, 0.12)',
    textClass: 'text-accent-orange',
    borderClass: 'border-accent-orange-strong/45',
    bgClass: 'bg-accent-orange-strong/10',
    tauBorderClass: 'border-accent-orange-strong/85',
  },
  emerald: {
    label: 'Emerald',
    core: '#047857',
    mid: '#34d399',
    light: '#a7f3d0',
    border: 'rgba(52, 211, 153, 0.5)',
    tauBorder: 'rgba(110, 231, 183, 0.9)',
    bgTint: 'rgba(52, 211, 153, 0.12)',
    textClass: 'text-accent-emerald',
    borderClass: 'border-accent-emerald-strong/45',
    bgClass: 'bg-accent-emerald-strong/10',
    tauBorderClass: 'border-accent-emerald-strong/85',
  },
  violet: {
    label: 'Violet',
    core: '#6d28d9',
    mid: '#a78bfa',
    light: '#ddd6fe',
    border: 'rgba(167, 139, 250, 0.5)',
    tauBorder: 'rgba(196, 181, 253, 0.9)',
    bgTint: 'rgba(167, 139, 250, 0.12)',
    textClass: 'text-accent-violet',
    borderClass: 'border-accent-violet-strong/45',
    bgClass: 'bg-accent-violet-strong/10',
    tauBorderClass: 'border-accent-violet-strong/85',
  },
};

export interface ArchonShardIconProps {
  color?: ArchonShardColor;
  tauforged?: boolean;
  size?: number;
  className?: string;
}

/**
 * Shared inline SVG Archon Shard crystal icon.
 * Uses only explicit hex fills/strokes so `html-to-image` renders identically
 * in both live UI (`WarframeConfigBar`) and exported PNG cards (`BuildCardSurface`).
 */
export function ArchonShardIcon({
  color,
  tauforged = false,
  size = 18,
  className,
}: ArchonShardIconProps) {
  if (!color) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <polygon
          points="12,3 18,10 15,21 9,21 6,10"
          fill="rgba(15, 23, 42, 0.4)"
          stroke="rgba(100, 116, 139, 0.55)"
          strokeWidth="1.25"
          strokeDasharray="2 2"
        />
      </svg>
    );
  }

  const p = ARCHON_SHARD_PALETTE[color];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Tauforged radiant halo / outer chevrons */}
      {tauforged && (
        <>
          <polygon
            points="12,0.8 22.2,9.5 17.5,23.2 6.5,23.2 1.8,9.5"
            fill="rgba(251, 191, 36, 0.14)"
            stroke="#fbbf24"
            strokeWidth="1.2"
          />
          <path
            d="M4.2 5.2L6.8 6.9M19.8 5.2L17.2 6.9M12 0.8V2.9"
            stroke="#fde68a"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </>
      )}

      {/* Primary crystal silhouette */}
      <polygon
        points="12,2.8 18.6,9.8 15.2,21.2 8.8,21.2 5.4,9.8"
        fill={p.core}
        stroke={tauforged ? '#fde68a' : p.light}
        strokeWidth={tauforged ? '1.25' : '1'}
        strokeLinejoin="round"
      />
      {/* Left lit facet */}
      <polygon
        points="12,2.8 12,21.2 8.8,21.2 5.4,9.8"
        fill={p.mid}
        fillOpacity="0.88"
      />
      {/* Upper bright specular facet */}
      <polygon
        points="12,2.8 16.2,9.4 12,11.6 7.8,9.4"
        fill={p.light}
        fillOpacity={tauforged ? '0.92' : '0.68'}
      />
      {/* Inner core ridge */}
      <polygon
        points="12,6.8 14.3,10.2 12,16.4 9.7,10.2"
        fill={tauforged ? '#fffbeb' : p.light}
        fillOpacity={tauforged ? '0.85' : '0.45'}
      />
    </svg>
  );
}

function fmtNum(n: number): string {
  const rounded = Number(n.toFixed(1));
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export interface ShardFormatContext {
  /** Self-inclusive count of equipped Crimson/Azure/Violet shards for Violet Primary Electricity. */
  cavShardCount?: number;
  /** Warframe max energy (used to show doubled Violet Melee CD when >= 500). */
  warframeEnergy?: number;
}

/**
 * Formats a compact shard label for UI chips and exported PNG cards.
 */
export function formatShardShortLabel(
  shard: ArchonShardSlot,
  bonusDef?: ArchonShardBonus,
  ctx?: ShardFormatContext,
): string {
  const isTau = shard.tauforged;
  const cavCount = Math.max(
    1,
    ctx?.cavShardCount ??
      (shard.color === 'crimson' || shard.color === 'azure' || shard.color === 'violet' ? 1 : 0),
  );
  const doubledEnergy = (ctx?.warframeEnergy ?? 0) >= 500;

  if (bonusDef) {
    const val = isTau ? bonusDef.tauforgedValue : bonusDef.normalValue;
    const isRu = getLocale() === 'ru';
    switch (bonusDef.stat) {
      case 'abilityStrength':
        return `+${fmtNum(val * 100)}% ${isRu ? 'СИЛ' : 'STR'}`;
      case 'abilityDuration':
        return `+${fmtNum(val * 100)}% ${isRu ? 'ДЛТ' : 'DUR'}`;
      case 'statusChance':
        return `+${fmtNum(val * 100)}% ${isRu ? 'ШС осн.' : 'Pri SC'}`;
      case 'critChance':
        return `+${fmtNum(val * 100)}% ${isRu ? 'ШК втор.' : 'Sec CC'}`;
      case 'critMultiplier':
        return `+${fmtNum(val * 100)}% ${isRu ? 'КУ ближн.' : 'Mel CD'}`;
      case 'castingSpeed':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Примен.' : 'Cast'}`;
      case 'parkourVelocity':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Паркур' : 'Parkour'}`;
      case 'energyOrbEffectiveness':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Сф. эн.' : 'E-Orb'}`;
      case 'healthOrbEffectiveness':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Сф. ЗД' : 'H-Orb'}`;
      case 'startingEnergy':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Старт эн.' : 'Spawn E'}`;
      case 'health':
        return `+${fmtNum(val)} ${isRu ? 'ЗД' : 'HP'}`;
      case 'shield':
        return `+${fmtNum(val)} ${isRu ? 'Щит' : 'SHD'}`;
      case 'armor':
        return `+${fmtNum(val)} ${isRu ? 'Бр.' : 'ARM'}`;
      case 'energy':
        return `+${fmtNum(val)} ${isRu ? 'Эн.' : 'Energy'}`;
      case 'healthRegen':
        return `+${fmtNum(val)} ${isRu ? 'ЗД/с' : 'HP/s'}`;
      case 'secondaryCritPerHeatKill': {
        const total = val * (bonusDef.maxStacks ?? 50) * 100;
        return `+${fmtNum(total)}% ${isRu ? 'ШК втор. (макс.)' : 'Sec CC (max)'}`;
      }
      case 'blastShieldRegen':
        return `+${fmtNum(val)} ${isRu ? 'Щит/Взр.' : 'SHD/Blast'}`;
      case 'blastHealthPerKill': {
        const total = val * (bonusDef.maxStacks ?? 300);
        return `+${fmtNum(total)} ${isRu ? 'ЗД (макс.)' : 'HP (max)'}`;
      }
      case 'abilityDmgOnRadiation':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Спос./Рад.' : 'Abil/Rad'}`;
      case 'corrosiveMaxStacks':
        return `+${Math.round(val)} ${isRu ? 'макс. Корр.' : 'Corr Max'}`;
      case 'toxinStatusDamage':
      case 'toxin':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Токс. DoT' : 'Tox DoT'}`;
      case 'toxinHealthRegen':
        return `+${fmtNum(val)} ${isRu ? 'ЗД/Токс.' : 'HP/Tox'}`;
      case 'abilityDmgOnCorrosive':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Спос./Корр.' : 'Abil/Corr'}`;
      case 'meleeCritDamageDoubleOver500Energy': {
        const total = val * (doubledEnergy ? 2 : 1) * 100;
        return `+${fmtNum(total)}% ${isRu ? 'КУ ближн.' : 'Mel CD'}`;
      }
      case 'primaryElectricity': {
        const perCav = isTau ? 0.15 : 0.1;
        const total = (val + perCav * cavCount) * 100;
        return `+${fmtNum(total)}% ${isRu ? 'Электр. осн.' : 'Pri Elec'}`;
      }
      case 'equilibriumConversion':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Равновес.' : 'Equil'}`;
      case 'abilityDmgOnElectricity':
        return `+${fmtNum(val * 100)}% ${isRu ? 'Спос./Электр.' : 'Abil/Elec'}`;
      default:
        break;
    }
  }

  // Fallback for legacy / unknown IDs
  const id = shard.bonusId.toLowerCase();
  if (shard.color === 'crimson') {
    if (id.includes('strength') || id.endsWith('_str') || id.endsWith('-str')) {
      return `+${isTau ? 15 : 10}% STR`;
    }
    if (id.includes('duration')) return `+${isTau ? 15 : 10}% DUR`;
    if (id.includes('status')) return `+${isTau ? 37.5 : 25}% Pri SC`;
    if (id.includes('secondary')) return `+${isTau ? 37.5 : 25}% Sec CC`;
    if (id.includes('melee')) return `+${isTau ? 37.5 : 25}% Mel CD`;
  } else if (shard.color === 'amber') {
    if (id.includes('casting')) return `+${isTau ? 37.5 : 25}% Cast`;
    if (id.includes('parkour')) return `+${isTau ? 22.5 : 15}% Parkour`;
    if (id.includes('health') && id.includes('orb')) return `+${isTau ? 150 : 100}% H-Orb`;
    if (id.includes('starting') || id.includes('spawn')) return `+${isTau ? 45 : 30}% Spawn E`;
    if (id.includes('orb')) return `+${isTau ? 75 : 50}% E-Orb`;
  } else if (shard.color === 'azure') {
    if (id.includes('energy')) return `+${isTau ? 75 : 50} Energy`;
    if (id.includes('armor')) return `+${isTau ? 225 : 150} ARM`;
    if (id.includes('regen')) return `+${isTau ? 7.5 : 5} HP/s`;
    if (id.includes('shield')) return `+${isTau ? 225 : 150} SHD`;
    if (id.includes('health')) return `+${isTau ? 225 : 150} HP`;
  } else if (shard.color === 'topaz') {
    if (id.includes('secondary')) return `+${isTau ? 75 : 50}% Sec CC (max)`;
    if (id.includes('health')) return `+${isTau ? 450 : 300} HP (max)`;
    if (id.includes('shield')) return `+${isTau ? 7.5 : 5} SHD/Blast`;
    if (id.includes('radiation')) return `+${isTau ? 15 : 10}% Abil/Rad`;
  } else if (shard.color === 'emerald') {
    if (id.includes('corrosive') && id.includes('ability')) return `+${isTau ? 15 : 10}% Abil/Corr`;
    if (id.includes('corrosive')) return `+${isTau ? 3 : 2} Corr Max`;
    if (id.includes('toxin') && id.includes('health')) return `+${isTau ? 3 : 2} HP/Tox`;
    if (id.includes('toxin')) return `+${isTau ? 45 : 30}% Tox DoT`;
  } else if (shard.color === 'violet') {
    if (id.includes('melee')) {
      const base = isTau ? 37.5 : 25;
      return `+${fmtNum(base * (doubledEnergy ? 2 : 1))}% Mel CD`;
    }
    if (id.includes('ability')) return `+${isTau ? 15 : 10}% Abil/Elec`;
    if (id.includes('electricity')) {
      const total = (isTau ? 45 : 30) + (isTau ? 15 : 10) * cavCount;
      return `+${fmtNum(total)}% Pri Elec`;
    }
    if (id.includes('equilibrium')) return `+${isTau ? 30 : 20}% Equil`;
  }

  return shard.bonusId;
}

/**
 * Formats a full dropdown option label for `WarframeConfigBar`, showing exact
 * active value (Normal vs Tauforged) and explicit max-stack totals on Topaz shards.
 */
export function formatShardOptionLabel(
  bonus: ArchonShardBonus,
  tauforged: boolean,
): string {
  const rawVal = tauforged ? bonus.tauforgedValue : bonus.normalValue;

  if (bonus.stat === 'secondaryCritPerHeatKill') {
    const totalPct = `+${fmtNum(rawVal * (bonus.maxStacks ?? 50) * 100)}%`;
    const perKill = `+${fmtNum(rawVal * 100)}%`;
    return t('shardBonus.topaz-secondary-crit-per-heat-kill', { total: totalPct, perKill });
  }
  if (bonus.stat === 'blastHealthPerKill') {
    const totalHp = `+${fmtNum(rawVal * (bonus.maxStacks ?? 300))}`;
    const perKill = `+${fmtNum(rawVal)}`;
    return t('shardBonus.topaz-blast-health-per-kill', { total: totalHp, perKill });
  }

  const displayNum =
    bonus.unit === 'percent' ? fmtNum(rawVal * 100) : fmtNum(rawVal);
  const unitSuffix = bonus.unit === 'percent' ? '%' : '';
  const valueText = `+${displayNum}${unitSuffix}`;
  const localizedKey = `shardBonus.${bonus.id}`;
  const localizedTemplate = t(localizedKey, { val: valueText });
  if (localizedTemplate !== localizedKey) {
    return localizedTemplate;
  }

  const rangePattern = /\+\d+(?:\.\d+)?%?\s*\(\+\d+(?:\.\d+)?%?\)/;

  if (rangePattern.test(bonus.label)) {
    return bonus.label.replace(rangePattern, valueText);
  }
  return `${valueText} ${bonus.label}`;
}

/**
 * Resolves a human-friendly Helminth ability name from `phase2Catalog`, falling
 * back cleanly for legacy IDs (e.g. `roar_helminth` -> `Roar`).
 */
export function resolveHelminthAbilityName(
  abilityId: string,
  phase2Catalog?: Partial<Phase2Catalog> | null,
  localeStrings?: Record<string, string>,
): string {
  const found = phase2Catalog?.helminthAbilities?.find(
    (ab) => ab.id === abilityId || ab.id.toLowerCase() === abilityId.toLowerCase(),
  );
  if (found) return getLocalizedAbilityName(found, localeStrings);

  const cleaned = abilityId
    .replace(/_helminth$/i, '')
    .replace(/-helminth$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!cleaned) return abilityId;
  return cleaned
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
