import type {
  CombiningElementalBuffs,
  ExternalBuffParams,
  ExternalBuffs,
  StandaloneElementalBuffs,
  ThermalTransferElement,
} from './schemas/combat.js';
import type { ItemCategory } from './schemas/common.js';

export type BuffGroup =
  | 'multipliers'
  | 'combining_elemental'
  | 'standalone_elemental'
  | 'fire_rate_crit';

export type BuffElementMode = 'none' | 'combining' | 'standalone';

export type BuffScope = 'all' | 'primary' | 'melee';

export type BuffVariableParam =
  | {
      kind: 'element';
      key: 'thermalTransferElement';
      label: string;
      options: readonly ThermalTransferElement[];
      defaultValue: ThermalTransferElement;
    }
  | {
      kind: 'number';
      key: 'furiousJavelinEnemies' | 'criticalSurgeMeters';
      label: string;
      defaultValue: number;
      min: number;
      max: number;
      step: number;
      unit?: string;
    };

export interface SharedBuffDef {
  id: string;
  label: string;
  group: BuffGroup;
  /** Decimal fraction at 100% Ability Strength (e.g. 0.5 = +50%). */
  baseValue: number;
  /** Optional melee-specific decimal base value (e.g. Toxic Lash: 0.3 guns / 0.6 melee). */
  meleeBaseValue?: number;
  /** Optional secondary stat decimal base value (e.g. Biting Frost: +200% CC and +200% CD). */
  secondaryBaseValue?: number;
  /** Optional cap on the computed decimal value (e.g. Critical Surge: 2.5 = 250%). */
  maxValue?: number;
  scalesWithStrength: boolean;
  /** Diminished Helminth decimal base value when applicable. */
  helminthValue?: number;
  sourceWarframe: string;
  /** Exact mod name in mods.json when this buff comes from an augment mod. */
  augmentModName?: string;
  elementMode: BuffElementMode;
  element?:
    | keyof CombiningElementalBuffs
    | keyof StandaloneElementalBuffs;
  selectableElements?: readonly ThermalTransferElement[];
  scope?: BuffScope;
  variableParam?: BuffVariableParam;
  notes?: string;
}

export const DEFAULT_THERMAL_TRANSFER_ELEMENT: ThermalTransferElement = 'blast';
export const DEFAULT_FURIOUS_JAVELIN_ENEMIES = 5;
export const DEFAULT_CRITICAL_SURGE_METERS = 25;

export const BUFF_GROUP_LABELS: Record<BuffGroup, string> = {
  multipliers: 'Multipliers',
  combining_elemental: 'Combining Elementals',
  standalone_elemental: 'Standalone Elementals',
  fire_rate_crit: 'Fire Rate & Crit',
};

/**
 * Shared single-source-of-truth registry of ~18 Warframe & Augment weapon buffs.
 * All numeric values are decimal fractions (e.g. 0.3 = +30%).
 */
export const BUFF_REGISTRY: readonly SharedBuffDef[] = [
  // --- Multipliers ---
  {
    id: 'roar',
    label: 'Roar',
    group: 'multipliers',
    baseValue: 0.5,
    helminthValue: 0.3,
    scalesWithStrength: true,
    sourceWarframe: 'Rhino',
    elementMode: 'none',
    notes: 'Universal faction-style damage multiplier (double-dips DoTs).',
  },
  {
    id: 'eclipse',
    label: 'Eclipse',
    group: 'multipliers',
    baseValue: 2.0,
    helminthValue: 0.3,
    scalesWithStrength: true,
    sourceWarframe: 'Mirage',
    elementMode: 'none',
    notes: 'Final weapon damage multiplier (multiplicative with base damage).',
  },
  {
    id: 'vex-armor',
    label: 'Vex Armor',
    group: 'multipliers',
    baseValue: 2.75,
    scalesWithStrength: true,
    sourceWarframe: 'Chroma',
    elementMode: 'none',
    notes: 'Additive base weapon damage (like Serration / Hornet Strike).',
  },
  {
    id: 'xatas-whisper',
    label: "Xata's Whisper",
    group: 'multipliers',
    baseValue: 0.26,
    helminthValue: 0.26,
    scalesWithStrength: true,
    sourceWarframe: 'Xaku',
    elementMode: 'standalone',
    element: 'void',
    notes: 'Standalone Void damage instance; never combines with other elements.',
  },
  {
    id: 'furious-javelin',
    label: 'Furious Javelin',
    group: 'multipliers',
    baseValue: 0.15,
    scalesWithStrength: true,
    sourceWarframe: 'Excalibur',
    augmentModName: 'Furious Javelin',
    elementMode: 'none',
    scope: 'melee',
    variableParam: {
      kind: 'number',
      key: 'furiousJavelinEnemies',
      label: 'Enemies Hit',
      defaultValue: DEFAULT_FURIOUS_JAVELIN_ENEMIES,
      min: 0,
      max: 100,
      step: 1,
    },
    notes: '+15% Melee Damage per enemy hit × Ability Strength.',
  },

  // --- Combining Elementals ---
  {
    id: 'shock-trooper',
    label: 'Shock Trooper',
    group: 'combining_elemental',
    baseValue: 1.0,
    scalesWithStrength: true,
    sourceWarframe: 'Volt',
    augmentModName: 'Shock Trooper',
    elementMode: 'combining',
    element: 'electricity',
    notes: 'Adds combining Electricity damage after mods, innate elements, and Valence.',
  },
  {
    id: 'freeze-force',
    label: 'Freeze Force',
    group: 'combining_elemental',
    baseValue: 1.0,
    scalesWithStrength: true,
    sourceWarframe: 'Frost',
    augmentModName: 'Freeze Force',
    elementMode: 'combining',
    element: 'cold',
    notes: 'Adds combining Cold damage after mods, innate elements, and Valence.',
  },
  {
    id: 'fireball-frenzy',
    label: 'Fireball Frenzy',
    group: 'combining_elemental',
    baseValue: 1.0,
    scalesWithStrength: true,
    sourceWarframe: 'Ember',
    augmentModName: 'Fireball Frenzy',
    elementMode: 'combining',
    element: 'heat',
    notes: 'Adds combining Heat damage after mods, innate elements, and Valence.',
  },

  // --- Non-Combining / Standalone Elementals ---
  {
    id: 'venom-dose',
    label: 'Venom Dose',
    group: 'standalone_elemental',
    baseValue: 1.0,
    scalesWithStrength: true,
    sourceWarframe: 'Saryn',
    augmentModName: 'Venom Dose',
    elementMode: 'standalone',
    element: 'corrosive',
    notes: 'Adds standalone Corrosive damage; does not combine.',
  },
  {
    id: 'smite-infusion',
    label: 'Smite Infusion',
    group: 'standalone_elemental',
    baseValue: 1.0,
    scalesWithStrength: true,
    sourceWarframe: 'Oberon',
    augmentModName: 'Smite Infusion',
    elementMode: 'standalone',
    element: 'radiation',
    notes: 'Adds standalone Radiation damage; does not combine.',
  },
  {
    id: 'thermal-transfer',
    label: 'Thermal Transfer',
    group: 'standalone_elemental',
    baseValue: 0.75,
    scalesWithStrength: true,
    sourceWarframe: 'Gauss',
    augmentModName: 'Thermal Transfer',
    elementMode: 'standalone',
    element: 'blast',
    selectableElements: ['cold', 'heat', 'blast'],
    variableParam: {
      kind: 'element',
      key: 'thermalTransferElement',
      label: 'Element',
      options: ['cold', 'heat', 'blast'],
      defaultValue: DEFAULT_THERMAL_TRANSFER_ELEMENT,
    },
    notes: 'Adds standalone Cold, Heat, or Blast elemental damage.',
  },
  {
    id: 'nourish',
    label: 'Nourish',
    group: 'standalone_elemental',
    baseValue: 0.75,
    helminthValue: 0.45,
    scalesWithStrength: true,
    sourceWarframe: 'Grendel',
    elementMode: 'standalone',
    element: 'viral',
    notes: 'Adds standalone Viral damage; does not combine.',
  },
  {
    id: 'toxic-lash',
    label: 'Toxic Lash',
    group: 'standalone_elemental',
    baseValue: 0.3,
    meleeBaseValue: 0.6,
    scalesWithStrength: true,
    sourceWarframe: 'Saryn',
    elementMode: 'standalone',
    element: 'toxin',
    notes: 'Standalone Toxin bonus (30% guns / 60% melee × Strength). Extra guaranteed proc double-hit is out of scope.',
  },

  // --- Fire Rate & Crit ---
  {
    id: 'haste-mote',
    label: 'Haste Mote',
    group: 'fire_rate_crit',
    baseValue: 0.3,
    scalesWithStrength: true,
    sourceWarframe: 'Wisp',
    elementMode: 'none',
    notes: 'Increases Fire Rate / Attack Speed × Ability Strength.',
  },
  {
    id: 'covenant',
    label: 'Covenant',
    group: 'fire_rate_crit',
    baseValue: 0.5,
    scalesWithStrength: false,
    sourceWarframe: 'Harrow',
    elementMode: 'none',
    notes: 'Flat Critical Chance bonus (+50% body shots; 4× on headshots).',
  },
  {
    id: 'biting-frost',
    label: 'Biting Frost',
    group: 'fire_rate_crit',
    baseValue: 2.0,
    secondaryBaseValue: 2.0,
    scalesWithStrength: false,
    sourceWarframe: 'Frost',
    augmentModName: 'Biting Frost',
    elementMode: 'none',
    notes: '+200% Critical Chance and +200% Critical Damage against frozen enemies.',
  },
  {
    id: 'critical-surge',
    label: 'Critical Surge',
    group: 'fire_rate_crit',
    baseValue: 0.1,
    maxValue: 2.5,
    scalesWithStrength: true,
    sourceWarframe: 'Wisp',
    augmentModName: 'Critical Surge',
    elementMode: 'none',
    scope: 'primary',
    variableParam: {
      kind: 'number',
      key: 'criticalSurgeMeters',
      label: 'Meters Traveled',
      defaultValue: DEFAULT_CRITICAL_SURGE_METERS,
      min: 0,
      max: 100,
      step: 1,
      unit: 'm',
    },
    notes: '+10% Primary Critical Chance per meter traveled × Strength (capped at 250%).',
  },
  {
    id: 'shadow-haze',
    label: 'Shadow Haze',
    group: 'fire_rate_crit',
    baseValue: 0.5,
    scalesWithStrength: true,
    sourceWarframe: 'Sevagoth',
    augmentModName: 'Shadow Haze',
    elementMode: 'none',
    notes: 'Flat Critical Chance bonus against enemies inflicted with Death Harvest.',
  },
] as const;

export const BUFF_REGISTRY_BY_ID: Record<string, SharedBuffDef> = Object.fromEntries(
  BUFF_REGISTRY.map((def) => [def.id, def]),
);

const BUFF_ID_ALIASES: Record<string, string> = {
  roar_helminth: 'roar',
  nourish_helminth: 'nourish',
  eclipse_helminth: 'eclipse',
  vex_armor: 'vex-armor',
  vexarmor: 'vex-armor',
  xata: 'xatas-whisper',
  xatas_whisper: 'xatas-whisper',
  'xata-whisper': 'xatas-whisper',
  haste_mote: 'haste-mote',
  shock_trooper: 'shock-trooper',
  freeze_force: 'freeze-force',
  fireball_frenzy: 'fireball-frenzy',
  venom_dose: 'venom-dose',
  smite_infusion: 'smite-infusion',
  thermal_transfer: 'thermal-transfer',
  toxic_lash: 'toxic-lash',
  furious_javelin: 'furious-javelin',
  biting_frost: 'biting-frost',
  critical_surge: 'critical-surge',
  shadow_haze: 'shadow-haze',
};

const AUGMENT_MOD_NAME_TO_BUFF: Record<string, SharedBuffDef> = Object.fromEntries(
  BUFF_REGISTRY.filter((def) => Boolean(def.augmentModName)).map((def) => [
    def.augmentModName!.toLowerCase(),
    def,
  ]),
);

export function normalizeBuffId(id: string): string {
  const lower = id.trim().toLowerCase();
  return BUFF_ID_ALIASES[lower] ?? lower;
}

export function getBuffDef(id: string): SharedBuffDef | undefined {
  return BUFF_REGISTRY_BY_ID[normalizeBuffId(id)];
}

export function isAugmentBuff(def: SharedBuffDef): boolean {
  return Boolean(def.augmentModName);
}

export function getBuffForAugmentModName(modName: string): SharedBuffDef | undefined {
  return AUGMENT_MOD_NAME_TO_BUFF[modName.trim().toLowerCase()];
}

export function isBuffApplicableToCategory(
  def: SharedBuffDef,
  category: ItemCategory | undefined,
): boolean {
  if (!def.scope || def.scope === 'all' || !category) {
    return true;
  }
  if (def.scope === 'primary') {
    return category === 'primary' || category === 'exalted';
  }
  if (def.scope === 'melee') {
    return category === 'melee' || category === 'exalted';
  }
  return true;
}

export interface BuffResolutionOptions {
  /** Multiplier where 1.0 = 100% Ability Strength. */
  abilityStrength?: number;
  /** Use diminished Helminth value when available. */
  isHelminth?: boolean;
  /** Active weapon category (affects Toxic Lash gun vs melee and scoped buffs). */
  weaponCategory?: ItemCategory;
  /** Variable buff parameters. */
  params?: ExternalBuffParams;
}

/**
 * Computes the effective decimal value of a buff (e.g. 0.5 = +50%) given Strength,
 * Helminth flag, weapon category, and variable parameter overrides.
 */
export function resolveBuffScaledValue(
  def: SharedBuffDef,
  options: BuffResolutionOptions = {},
): number {
  const strength = options.abilityStrength ?? 1;
  const useHelminth = Boolean(options.isHelminth && def.helminthValue !== undefined);
  const isMelee = options.weaponCategory === 'melee';

  let base = useHelminth
    ? def.helminthValue!
    : isMelee && def.meleeBaseValue !== undefined
      ? def.meleeBaseValue
      : def.baseValue;

  if (def.id === 'furious-javelin') {
    const enemies = options.params?.furiousJavelinEnemies ?? DEFAULT_FURIOUS_JAVELIN_ENEMIES;
    base *= Math.max(0, enemies);
  } else if (def.id === 'critical-surge') {
    const meters = options.params?.criticalSurgeMeters ?? DEFAULT_CRITICAL_SURGE_METERS;
    base *= Math.max(0, meters);
  }

  const scaled = def.scalesWithStrength ? base * strength : base;
  return def.maxValue !== undefined ? Math.min(def.maxValue, scaled) : scaled;
}

/**
 * Applies a single shared buff into a target ExternalBuffs object using decimal fractions.
 * Preserves `nourishViralPercent` compatibility alongside `standaloneElementalBuffs.viral`.
 */
export function applySharedBuffToExternalBuffs(
  target: ExternalBuffs,
  buffId: string,
  options: BuffResolutionOptions = {},
): void {
  const def = getBuffDef(buffId);
  if (!def) {
    return;
  }
  if (!isBuffApplicableToCategory(def, options.weaponCategory)) {
    return;
  }

  const value = resolveBuffScaledValue(def, options);
  if (value === 0) {
    return;
  }

  switch (def.id) {
    case 'roar':
      target.roarPercent = (target.roarPercent ?? 0) + value;
      break;
    case 'eclipse':
      target.eclipsePercent = (target.eclipsePercent ?? 0) + value;
      break;
    case 'vex-armor':
    case 'furious-javelin':
      target.baseDamagePercent = (target.baseDamagePercent ?? 0) + value;
      break;
    case 'nourish':
      target.nourishViralPercent = (target.nourishViralPercent ?? 0) + value;
      break;
    case 'shock-trooper':
    case 'freeze-force':
    case 'fireball-frenzy': {
      const el = def.element as keyof CombiningElementalBuffs;
      target.combiningElementalBuffs = {
        ...target.combiningElementalBuffs,
        [el]: (target.combiningElementalBuffs?.[el] ?? 0) + value,
      };
      break;
    }
    case 'xatas-whisper':
    case 'venom-dose':
    case 'smite-infusion':
    case 'toxic-lash': {
      const el = def.element as keyof StandaloneElementalBuffs;
      target.standaloneElementalBuffs = {
        ...target.standaloneElementalBuffs,
        [el]: (target.standaloneElementalBuffs?.[el] ?? 0) + value,
      };
      break;
    }
    case 'thermal-transfer': {
      const el: ThermalTransferElement =
        options.params?.thermalTransferElement ?? DEFAULT_THERMAL_TRANSFER_ELEMENT;
      target.standaloneElementalBuffs = {
        ...target.standaloneElementalBuffs,
        [el]: (target.standaloneElementalBuffs?.[el] ?? 0) + value,
      };
      break;
    }
    case 'haste-mote':
      target.fireRatePercent = (target.fireRatePercent ?? 0) + value;
      break;
    case 'covenant':
    case 'shadow-haze':
      target.flatCritChance = (target.flatCritChance ?? 0) + value;
      break;
    case 'biting-frost':
      target.additiveCritChance = (target.additiveCritChance ?? 0) + value;
      target.critDamageAdditive =
        (target.critDamageAdditive ?? 0) + (def.secondaryBaseValue ?? value);
      break;
    case 'critical-surge':
      target.additiveCritChance = (target.additiveCritChance ?? 0) + value;
      break;
    default:
      break;
  }
}

/**
 * Merges two ExternalBuffs objects cleanly (all numeric fields additive).
 */
export function mergeExternalBuffs(
  a: ExternalBuffs | undefined,
  b: ExternalBuffs | undefined,
): ExternalBuffs {
  if (!a && !b) {
    return {};
  }
  if (!a) {
    return structuredClone(b!);
  }
  if (!b) {
    return structuredClone(a);
  }

  const combining: CombiningElementalBuffs = {};
  for (const el of ['heat', 'cold', 'electricity'] as const) {
    const sum =
      (a.combiningElementalBuffs?.[el] ?? 0) + (b.combiningElementalBuffs?.[el] ?? 0);
    if (sum !== 0) {
      combining[el] = sum;
    }
  }

  const standalone: StandaloneElementalBuffs = {};
  for (const el of [
    'heat',
    'cold',
    'viral',
    'toxin',
    'void',
    'corrosive',
    'radiation',
    'blast',
  ] as const) {
    const sum =
      (a.standaloneElementalBuffs?.[el] ?? 0) + (b.standaloneElementalBuffs?.[el] ?? 0);
    if (sum !== 0) {
      standalone[el] = sum;
    }
  }

  const merged: ExternalBuffs = {
    roarPercent: (a.roarPercent ?? 0) + (b.roarPercent ?? 0),
    nourishViralPercent: (a.nourishViralPercent ?? 0) + (b.nourishViralPercent ?? 0),
    eclipsePercent: (a.eclipsePercent ?? 0) + (b.eclipsePercent ?? 0),
    flatCritChance: (a.flatCritChance ?? 0) + (b.flatCritChance ?? 0),
    additiveCritChance: (a.additiveCritChance ?? 0) + (b.additiveCritChance ?? 0),
    critDamageAdditive: (a.critDamageAdditive ?? 0) + (b.critDamageAdditive ?? 0),
    baseDamagePercent: (a.baseDamagePercent ?? 0) + (b.baseDamagePercent ?? 0),
    fireRatePercent: (a.fireRatePercent ?? 0) + (b.fireRatePercent ?? 0),
    reloadSpeedPercent: (a.reloadSpeedPercent ?? 0) + (b.reloadSpeedPercent ?? 0),
    multishotPercent: (a.multishotPercent ?? 0) + (b.multishotPercent ?? 0),
    statusChancePercent: (a.statusChancePercent ?? 0) + (b.statusChancePercent ?? 0),
    toxinStatusDamagePercent:
      (a.toxinStatusDamagePercent ?? 0) + (b.toxinStatusDamagePercent ?? 0),
    abilityStrengthFlat: (a.abilityStrengthFlat ?? 0) + (b.abilityStrengthFlat ?? 0),
    damageReductionSources: [
      ...(a.damageReductionSources ?? []),
      ...(b.damageReductionSources ?? []),
    ],
  };

  if (Object.keys(combining).length > 0) {
    merged.combiningElementalBuffs = combining;
  }
  if (Object.keys(standalone).length > 0) {
    merged.standaloneElementalBuffs = standalone;
  }
  if (a.params || b.params) {
    merged.params = { ...a.params, ...b.params };
  }

  return merged;
}
