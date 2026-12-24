import type { RivenStatEntry, StatKey } from '@wf-builder/data';

export interface RivenNameToken {
  prefix: string;
  suffix: string;
}

/**
 * Authentic Warframe Riven prefix/suffix tokens for base stats plus clean
 * custom tokens for Update 44.1+ spliced stats.
 */
export const RIVEN_NAME_TOKENS: Partial<Record<StatKey, RivenNameToken>> = {
  // Base weapon stats (authentic Warframe tokens)
  damage: { prefix: 'Visi', suffix: 'ata' },
  multishot: { prefix: 'Sati', suffix: 'can' },
  critChance: { prefix: 'Crita', suffix: 'cron' },
  critMultiplier: { prefix: 'Acri', suffix: 'tis' },
  statusChance: { prefix: 'Hexa', suffix: 'dex' },
  statusDuration: { prefix: 'Deci', suffix: 'des' },
  fireRate: { prefix: 'Croni', suffix: 'dra' },
  attackSpeed: { prefix: 'Croni', suffix: 'dra' },
  reloadSpeed: { prefix: 'Feva', suffix: 'tak' },
  magazineCapacity: { prefix: 'Arma', suffix: 'tin' },
  ammoMaximum: { prefix: 'Ampi', suffix: 'bin' },
  projectileSpeed: { prefix: 'Conci', suffix: 'nak' },
  punchThrough: { prefix: 'Lexi', suffix: 'nok' },
  weaponRecoil: { prefix: 'Zeti', suffix: 'mag' },
  zoom: { prefix: 'Hera', suffix: 'lis' },

  // Physical
  impact: { prefix: 'Magna', suffix: 'ton' },
  puncture: { prefix: 'Insi', suffix: 'cak' },
  slash: { prefix: 'Sci', suffix: 'sus' },

  // Base elements
  heat: { prefix: 'Igni', suffix: 'pha' },
  cold: { prefix: 'Geli', suffix: 'do' },
  electricity: { prefix: 'Vexi', suffix: 'tio' },
  toxin: { prefix: 'Toxi', suffix: 'tox' },

  // Factions (base)
  factionCorpus: { prefix: 'Manti', suffix: 'tron' },
  factionGrineer: { prefix: 'Argi', suffix: 'con' },
  factionInfested: { prefix: 'Pura', suffix: 'ada' },

  // Melee
  meleeRange: { prefix: 'Locti', suffix: 'tor' },
  comboDuration: { prefix: 'Tempi', suffix: 'nem' },
  initialCombo: { prefix: 'Para', suffix: 'um' },
  heavyAttackEfficiency: { prefix: 'Forti', suffix: 'us' },
  additionalComboCount: { prefix: 'Laci', suffix: 'nus' },

  // Spliced combined elements
  blast: { prefix: 'Blas', suffix: 'xpl' },
  corrosive: { prefix: 'Corr', suffix: 'acd' },
  gas: { prefix: 'Mias', suffix: 'gas' },
  magnetic: { prefix: 'Magn', suffix: 'pol' },
  radiation: { prefix: 'Radi', suffix: 'rad' },
  viral: { prefix: 'Vira', suffix: 'vir' },

  // Spliced factions
  factionCorrupted: { prefix: 'Orok', suffix: 'ork' },
  factionTechrot: { prefix: 'Tech', suffix: 'rot' },
  factionScaldra: { prefix: 'Scal', suffix: 'dra' },

  // Spliced utility & combat stats
  weakpointDamage: { prefix: 'Acu', suffix: 'pnt' },
  weakpointCritChance: { prefix: 'Foci', suffix: 'eye' },
  statusDamage: { prefix: 'Viru', suffix: 'dot' },
  ammoEfficiency: { prefix: 'Effi', suffix: 'eco' },
  magazineReloadWhileHolstered: { prefix: 'Stow', suffix: 'hld' },
  heavyAttackDamage: { prefix: 'Brut', suffix: 'hvy' },
  heavyWindUp: { prefix: 'Quik', suffix: 'wnd' },
  parryAngle: { prefix: 'Ward', suffix: 'pry' },
  slamDamage: { prefix: 'Quak', suffix: 'slm' },
};

function getToken(stat: StatKey): RivenNameToken {
  const found = RIVEN_NAME_TOKENS[stat];
  if (found) {
    return found;
  }
  const clean = stat.replace(/[^a-zA-Z]/g, '');
  const prefix = clean.slice(0, 4).replace(/^./, (c) => c.toUpperCase()) || 'Rivi';
  const suffix = clean.slice(0, 3).toLowerCase() || 'ven';
  return { prefix, suffix };
}

function capitalize(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Generates an authentic Warframe-style Riven name from weapon family and
 * positive stats (negative stats are excluded):
 * - 1 positive: `<Family> <Prefix>`
 * - 2 positives: `<Family> <Prefix><suffix>`
 * - 3+ positives: `<Family> <Prefix>-<midPrefix><suffix>`
 */
export function generateRivenName(
  weaponFamily: string,
  stats: readonly RivenStatEntry[],
): string {
  const family = weaponFamily.trim() || 'Riven';
  const positives = stats
    .filter((s) => !s.isNegative)
    .slice()
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));

  if (positives.length === 0) {
    return family;
  }

  if (positives.length === 1) {
    return `${family} ${capitalize(getToken(positives[0]!.stat).prefix)}`;
  }

  if (positives.length === 2) {
    const first = getToken(positives[0]!.stat).prefix;
    const second = getToken(positives[1]!.stat).suffix;
    return `${family} ${capitalize(first)}${second.toLowerCase()}`;
  }

  const first = getToken(positives[0]!.stat).prefix;
  const second = getToken(positives[1]!.stat).prefix;
  const third = getToken(positives[2]!.stat).suffix;
  return `${family} ${capitalize(first)}-${second.toLowerCase()}${third.toLowerCase()}`;
}
