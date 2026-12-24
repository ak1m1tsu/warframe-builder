import type { ModifierOperation, StatKey, StatModifier } from '../schemas/common.js';

interface PatternRule {
  regex: RegExp;
  stat: StatKey;
  operation: ModifierOperation;
  percent: boolean;
}

const STAT_PATTERNS: PatternRule[] = [
  // Elemental & Physical
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Impact(?:\s+Damage)?$/i, stat: 'impact', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Puncture(?:\s+Damage)?$/i, stat: 'puncture', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Slash(?:\s+Damage)?$/i, stat: 'slash', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Heat(?:\s+Damage)?$/i, stat: 'heat', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Cold(?:\s+Damage)?$/i, stat: 'cold', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+(?:Electricity|Electric)(?:\s+Damage)?$/i, stat: 'electricity', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Toxin(?:\s+Damage)?$/i, stat: 'toxin', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Blast(?:\s+Damage)?$/i, stat: 'blast', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Corrosive(?:\s+Damage)?$/i, stat: 'corrosive', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Gas(?:\s+Damage)?$/i, stat: 'gas', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Magnetic(?:\s+Damage)?$/i, stat: 'magnetic', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Radiation(?:\s+Damage)?$/i, stat: 'radiation', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Viral(?:\s+Damage)?$/i, stat: 'viral', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Void(?:\s+Damage)?$/i, stat: 'void', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Tau(?:\s+Damage)?$/i, stat: 'tau', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Bind(?:\s+Damage)?$/i, stat: 'bind', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Marrow(?:\s+Damage)?$/i, stat: 'marrow', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Rend(?:\s+Damage)?$/i, stat: 'rend', operation: 'additive', percent: true },

  // Base damage
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+(?:Melee\s+)?Damage$/i, stat: 'damage', operation: 'additive', percent: true },

  // Faction damage
  { regex: /^x(\d+(?:\.\d+)?)\s+Damage\s+to\s+Grineer$/i, stat: 'factionGrineer', operation: 'multiplicative', percent: false },
  { regex: /^x(\d+(?:\.\d+)?)\s+Damage\s+to\s+Corpus$/i, stat: 'factionCorpus', operation: 'multiplicative', percent: false },
  { regex: /^x(\d+(?:\.\d+)?)\s+Damage\s+to\s+Infested$/i, stat: 'factionInfested', operation: 'multiplicative', percent: false },
  { regex: /^x(\d+(?:\.\d+)?)\s+Damage\s+to\s+Corrupted$/i, stat: 'factionCorrupted', operation: 'multiplicative', percent: false },
  { regex: /^x(\d+(?:\.\d+)?)\s+Damage\s+to\s+(?:The\s+)?Murmur$/i, stat: 'factionMurmur', operation: 'multiplicative', percent: false },
  { regex: /^x(\d+(?:\.\d+)?)\s+Damage\s+to\s+Sentients?$/i, stat: 'factionSentient', operation: 'multiplicative', percent: false },

  // Crit & Status
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Critical\s+Chance$/i, stat: 'critChance', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Critical\s+Damage$/i, stat: 'critMultiplier', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Status\s+Chance$/i, stat: 'statusChance', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Status\s+Duration$/i, stat: 'statusDuration', operation: 'additive', percent: true },

  // Gun handling
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Multishot$/i, stat: 'multishot', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Fire\s+Rate(?:\s*\(x2\s+for\s+Bows\))?$/i, stat: 'fireRate', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Attack\s+Speed$/i, stat: 'attackSpeed', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Reload\s+Speed$/i, stat: 'reloadSpeed', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Magazine\s+Capacity$/i, stat: 'magazineCapacity', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Ammo\s+Maximum$/i, stat: 'ammoMaximum', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Projectile\s+Speed$/i, stat: 'projectileSpeed', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)m?\s+Punch\s+Through$/i, stat: 'punchThrough', operation: 'flat', percent: false },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Weak\s+Point\s+Damage$/i, stat: 'weakpointDamage', operation: 'additive', percent: true },

  // Melee
  { regex: /^([+-]?\d+(?:\.\d+)?)m?\s+Range$/i, stat: 'meleeRange', operation: 'flat', percent: false },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Heavy\s+Attack\s+Efficiency$/i, stat: 'heavyAttackEfficiency', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Heavy\s+Attack\s+Wind\s+Up\s+Speed$/i, stat: 'heavyWindUp', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)s?\s+Combo\s+Duration$/i, stat: 'comboDuration', operation: 'flat', percent: false },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Combo\s+Count\s+Chance$/i, stat: 'comboChance', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)\s+Initial\s+Combo$/i, stat: 'initialCombo', operation: 'flat', percent: false },

  // Warframe
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Health$/i, stat: 'health', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Shield\s+Capacity$/i, stat: 'shield', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Armor$/i, stat: 'armor', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Energy\s+Max$/i, stat: 'energy', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Sprint\s+Speed$/i, stat: 'sprintSpeed', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Ability\s+Strength$/i, stat: 'abilityStrength', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Ability\s+Duration$/i, stat: 'abilityDuration', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Ability\s+Efficiency$/i, stat: 'abilityEfficiency', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Ability\s+Range$/i, stat: 'abilityRange', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Shield\s+Recharge$/i, stat: 'shieldRecharge', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Shield\s+Recharge\s+Delay$/i, stat: 'shieldRechargeDelay', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Casting\s+Speed$/i, stat: 'castingSpeed', operation: 'additive', percent: true },
  { regex: /^([+-]?\d+(?:\.\d+)?)%\s+Parkour\s+Velocity$/i, stat: 'parkourVelocity', operation: 'additive', percent: true },
];

function stripWarframeMarkup(input: string): string {
  return input
    .replace(/<[^>]+>/g, '')
    .replace(/\|[^|]+\|/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic parser converting mod description lines (at max rank) into typed
 * `StatModifier[]`. Curated overrides take precedence when supplied.
 */
export function parseModDescription(
  description: string,
  maxRank: number,
  curatedOverride?: StatModifier[],
): StatModifier[] {
  if (curatedOverride && curatedOverride.length > 0) {
    return curatedOverride;
  }

  const lines = description
    .split(/\r?\n/)
    .map(stripWarframeMarkup)
    .filter(Boolean);

  const modifiers: StatModifier[] = [];
  const divisor = maxRank > 0 ? maxRank + 1 : 1;

  for (const line of lines) {
    for (const rule of STAT_PATTERNS) {
      const m = line.match(rule.regex);
      if (!m) continue;
      let val = Number.parseFloat(m[1]!);
      if (!Number.isFinite(val)) continue;
      if (rule.percent) {
        val = val / 100;
      } else if (rule.operation === 'multiplicative' && line.toLowerCase().startsWith('x')) {
        // Convert x1.55 into additive multiplier delta 0.55
        val = val - 1;
      }
      const perRank = val / divisor;
      modifiers.push({
        stat: rule.stat,
        operation: rule.operation,
        baseValue: Number(perRank.toFixed(6)),
        valuePerRank: Number(perRank.toFixed(6)),
        condition: 'always',
      });
      break;
    }
  }

  return modifiers;
}
