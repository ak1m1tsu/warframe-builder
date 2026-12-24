import type { Damage30Config } from '@wf-builder/data';

/**
 * Authentic post-Jade Shadows (Update 36) Damage 3.0 default configuration.
 * - Enemy armor cap: 2,700 -> 90% DR via square-root curve: 0.9 * sqrt(armor / 2700)
 * - Corrosive strip: 26% base + 6% per extra stack (80% at 10 stacks, up to 100% at 14 stacks)
 * - Heat strip: 50% multiplicative on remaining armor
 * - Viral health amp: +100% at 1 stack + 25% per extra stack (4.25x at 10 stacks)
 * - Magnetic shield/overguard amp: +100% at 1 stack + 25% per extra stack (4.25x at 10 stacks)
 */
export const DEFAULT_DAMAGE30_CONFIG: Damage30Config = {
  _meta: {
    source: 'Warframe Damage 3.0 (Update 36: Jade Shadows)',
    verifiedPatch: '38.0',
    notes: 'Default engine constants used when no bundle Damage30Config override is supplied.',
  },
  armorCap: 2700,
  maxArmorDr: 0.9,
  armorCurveExponent: 0.5,
  corrosiveBaseStrip: 0.26,
  corrosivePerStackStrip: 0.06,
  corrosiveMaxStacksDefault: 10,
  heatArmorStrip: 0.5,
  viralBaseBonus: 1.0,
  viralPerStackBonus: 0.25,
  magneticBaseBonus: 1.0,
  magneticPerStackBonus: 0.25,
  factions: {
    grineer: {
      multipliers: {
        impact: 1.5,
        corrosive: 1.5,
      },
    },
    kuva_grineer: {
      multipliers: {
        impact: 1.5,
        corrosive: 1.5,
        heat: 0.5,
      },
    },
    corpus: {
      multipliers: {
        puncture: 1.5,
        magnetic: 1.5,
      },
    },
    corpus_amalgam: {
      multipliers: {
        electricity: 1.5,
        magnetic: 1.5,
        blast: 0.5,
      },
    },
    infested: {
      multipliers: {
        slash: 1.5,
        heat: 1.5,
      },
    },
    infested_deimos: {
      multipliers: {
        blast: 1.5,
        gas: 1.5,
        viral: 0.5,
      },
    },
    corrupted: {
      multipliers: {
        puncture: 1.5,
        viral: 1.5,
        radiation: 0.5,
      },
    },
    sentient: {
      multipliers: {
        cold: 1.5,
        radiation: 1.5,
        corrosive: 0.5,
      },
    },
    narmer: {
      multipliers: {
        slash: 1.5,
        toxin: 1.5,
        magnetic: 0.5,
      },
    },
    murmur: {
      multipliers: {
        electricity: 1.5,
        radiation: 1.5,
        viral: 0.5,
      },
    },
    scaldra: {
      multipliers: {
        impact: 1.5,
        corrosive: 1.5,
        gas: 0.5,
      },
    },
    techrot: {
      multipliers: {
        gas: 1.5,
        magnetic: 1.5,
        cold: 0.5,
      },
    },
    zariman: {
      multipliers: {
        void: 1.5,
      },
    },
  },
};
