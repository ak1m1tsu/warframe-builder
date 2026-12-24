import type { Polarity } from '../schemas/common.js';
import type { PublicExportData, PublicExportRuData } from './fetch.js';

export interface PublicExportUpgradeEntry {
  uniqueName: string;
  name?: string;
  polarity?: Polarity;
  rarity?: string;
  baseDrain?: number;
  fusionLimit?: number;
  compatName?: string;
  type?: string;
  description?: string[];
  levelStats?: Array<{ stats: string[] }>;
}

export interface PublicExportWeaponEntry {
  uniqueName: string;
  name?: string;
  description?: string;
  masteryReq?: number;
  productCategory?: string;
}

export interface PublicExportWarframeEntry {
  uniqueName: string;
  name?: string;
  description?: string;
  masteryReq?: number;
  health?: number;
  shield?: number;
  armor?: number;
  power?: number;
  sprintSpeed?: number;
  abilities?: Array<{
    abilityUniqueName?: string;
    abilityName?: string;
    description?: string;
  }>;
}

export interface ParsedPublicExport {
  indexHash: string;
  warframesByUnique: Map<string, PublicExportWarframeEntry>;
  weaponsByUnique: Map<string, PublicExportWeaponEntry>;
  upgradesByUnique: Map<string, PublicExportUpgradeEntry>;
  upgradesByName: Map<string, PublicExportUpgradeEntry>;
  textureByUnique: Map<string, string>;
  localeEn: Record<string, string>;
}

const POLARITY_MAP: Record<string, Polarity> = {
  AP_ATTACK: 'madurai',
  AP_DEFENSE: 'vazarin',
  AP_TACTIC: 'naramon',
  AP_POWER: 'zenurik',
  AP_WARD: 'unairu',
  AP_PRECEPT: 'penjaga',
  AP_UMBRA: 'umbra',
  AP_ANY: 'omni',
  AP_UNIVERSAL: 'omni',
  AP_AURA: 'aura',
};

export function normalizePolarity(raw: unknown): Polarity {
  if (typeof raw !== 'string') return 'none';
  const upper = raw.trim().toUpperCase();
  if (upper in POLARITY_MAP) return POLARITY_MAP[upper]!;
  const lower = raw.trim().toLowerCase();
  switch (lower) {
    case 'madurai':
    case 'v':
      return 'madurai';
    case 'vazarin':
    case 'd':
      return 'vazarin';
    case 'naramon':
    case 'dash':
    case '-':
      return 'naramon';
    case 'zenurik':
      return 'zenurik';
    case 'unairu':
      return 'unairu';
    case 'penjaga':
      return 'penjaga';
    case 'umbra':
      return 'umbra';
    case 'omni':
    case 'universal':
    case 'any':
      return 'omni';
    case 'aura':
      return 'aura';
    default:
      return 'none';
  }
}

export function slugifyId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function parsePublicExport(raw: PublicExportData): ParsedPublicExport {
  const warframesByUnique = new Map<string, PublicExportWarframeEntry>();
  const weaponsByUnique = new Map<string, PublicExportWeaponEntry>();
  const upgradesByUnique = new Map<string, PublicExportUpgradeEntry>();
  const upgradesByName = new Map<string, PublicExportUpgradeEntry>();
  const textureByUnique = new Map<string, string>();
  const localeEn: Record<string, string> = {};

  const manifestList = (raw.manifest.Manifest as Array<Record<string, unknown>>) ?? [];
  for (const entry of manifestList) {
    const uniqueName = typeof entry.uniqueName === 'string' ? entry.uniqueName : undefined;
    const textureLocation =
      typeof entry.textureLocation === 'string' ? entry.textureLocation : undefined;
    if (uniqueName && textureLocation) {
      textureByUnique.set(uniqueName, textureLocation);
    }
  }

  const wfList = (raw.warframes.ExportWarframes as Array<Record<string, unknown>>) ?? [];
  for (const wf of wfList) {
    const uniqueName = typeof wf.uniqueName === 'string' ? wf.uniqueName : undefined;
    if (!uniqueName) continue;
    const name = typeof wf.name === 'string' ? wf.name : undefined;
    const description = typeof wf.description === 'string' ? wf.description : undefined;
    const parsed: PublicExportWarframeEntry = {
      uniqueName,
      name,
      description,
      masteryReq: typeof wf.masteryReq === 'number' ? wf.masteryReq : undefined,
      health: typeof wf.health === 'number' ? wf.health : undefined,
      shield: typeof wf.shield === 'number' ? wf.shield : undefined,
      armor: typeof wf.armor === 'number' ? wf.armor : undefined,
      power: typeof wf.power === 'number' ? wf.power : undefined,
      sprintSpeed: typeof wf.sprintSpeed === 'number' ? wf.sprintSpeed : undefined,
      abilities: Array.isArray(wf.abilities)
        ? (wf.abilities as PublicExportWarframeEntry['abilities'])
        : undefined,
    };
    warframesByUnique.set(uniqueName, parsed);
    if (name && !name.startsWith('<ARCHWING>')) {
      const id = slugifyId(name);
      localeEn[`item.${id}.name`] = name;
      if (description) localeEn[`item.${id}.desc`] = description;
    }
  }

  const wepList = (raw.weapons.ExportWeapons as Array<Record<string, unknown>>) ?? [];
  for (const wep of wepList) {
    const uniqueName = typeof wep.uniqueName === 'string' ? wep.uniqueName : undefined;
    if (!uniqueName) continue;
    const name = typeof wep.name === 'string' ? wep.name : undefined;
    const description = typeof wep.description === 'string' ? wep.description : undefined;
    const parsed: PublicExportWeaponEntry = {
      uniqueName,
      name,
      description,
      masteryReq: typeof wep.masteryReq === 'number' ? wep.masteryReq : undefined,
      productCategory: typeof wep.productCategory === 'string' ? wep.productCategory : undefined,
    };
    weaponsByUnique.set(uniqueName, parsed);
    if (name) {
      const id = slugifyId(name);
      localeEn[`item.${id}.name`] = name;
      if (description) localeEn[`item.${id}.desc`] = description;
    }
  }

  const upgList = (raw.upgrades.ExportUpgrades as Array<Record<string, unknown>>) ?? [];
  for (const upg of upgList) {
    const uniqueName = typeof upg.uniqueName === 'string' ? upg.uniqueName : undefined;
    if (!uniqueName) continue;
    const name = typeof upg.name === 'string' ? upg.name : undefined;
    const parsed: PublicExportUpgradeEntry = {
      uniqueName,
      name,
      polarity: normalizePolarity(upg.polarity),
      rarity: typeof upg.rarity === 'string' ? upg.rarity : undefined,
      baseDrain: typeof upg.baseDrain === 'number' ? Math.round(upg.baseDrain) : undefined,
      fusionLimit: typeof upg.fusionLimit === 'number' ? Math.round(upg.fusionLimit) : undefined,
      compatName: typeof upg.compatName === 'string' ? upg.compatName : undefined,
      type: typeof upg.type === 'string' ? upg.type : undefined,
      description: Array.isArray(upg.description)
        ? upg.description.filter((d): d is string => typeof d === 'string')
        : undefined,
      levelStats: Array.isArray(upg.levelStats)
        ? (upg.levelStats as Array<{ stats: string[] }>)
        : undefined,
    };
    upgradesByUnique.set(uniqueName, parsed);
    if (name) {
      const lower = name.toLowerCase();
      if (!upgradesByName.has(lower)) {
        upgradesByName.set(lower, parsed);
      }
      const id = slugifyId(name);
      localeEn[`mod.${id}.name`] = name;
    }
  }

  return {
    indexHash: raw.indexHash,
    warframesByUnique,
    weaponsByUnique,
    upgradesByUnique,
    upgradesByName,
    textureByUnique,
    localeEn,
  };
}

export interface PublicExportRuEntry {
  uniqueName: string;
  name?: string;
  description?: string;
  abilities?: Array<{
    abilityUniqueName?: string;
    abilityName?: string;
    description?: string;
  }>;
}

export interface ParsedPublicExportRu {
  indexHash: string;
  warframesByUnique: Map<string, PublicExportRuEntry>;
  weaponsByUnique: Map<string, PublicExportRuEntry>;
  upgradesByUnique: Map<string, PublicExportRuEntry>;
  relicArcanesByUnique: Map<string, PublicExportRuEntry>;
}

function cleanRuText(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function cleanRuStatsLines(raw: unknown): string | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    lines.push(trimmed);
  }
  return lines.length > 0 ? lines.join('\n') : undefined;
}

function extractRuMaxRankDesc(entry: Record<string, unknown>): string | undefined {
  const ls = entry.levelStats;
  if (Array.isArray(ls) && ls.length > 0) {
    const last = ls[ls.length - 1] as { stats?: unknown } | undefined;
    const fromStats = cleanRuStatsLines(last?.stats);
    if (fromStats) return fromStats;
  }
  const fromDescArr = cleanRuStatsLines(entry.description);
  if (fromDescArr) return fromDescArr;
  return cleanRuText(entry.description);
}

export function parsePublicExportRu(raw: PublicExportRuData): ParsedPublicExportRu {
  const warframesByUnique = new Map<string, PublicExportRuEntry>();
  const weaponsByUnique = new Map<string, PublicExportRuEntry>();
  const upgradesByUnique = new Map<string, PublicExportRuEntry>();
  const relicArcanesByUnique = new Map<string, PublicExportRuEntry>();

  const wfList = (raw.warframes.ExportWarframes as Array<Record<string, unknown>>) ?? [];
  for (const wf of wfList) {
    const uniqueName = typeof wf.uniqueName === 'string' ? wf.uniqueName : undefined;
    if (!uniqueName) continue;
    warframesByUnique.set(uniqueName, {
      uniqueName,
      name: cleanRuText(wf.name),
      description: cleanRuText(wf.description),
      abilities: Array.isArray(wf.abilities)
        ? (wf.abilities as PublicExportRuEntry['abilities'])
        : undefined,
    });
  }

  const wepList = (raw.weapons.ExportWeapons as Array<Record<string, unknown>>) ?? [];
  for (const wep of wepList) {
    const uniqueName = typeof wep.uniqueName === 'string' ? wep.uniqueName : undefined;
    if (!uniqueName) continue;
    weaponsByUnique.set(uniqueName, {
      uniqueName,
      name: cleanRuText(wep.name),
      description: cleanRuText(wep.description),
    });
  }

  const upgList = (raw.upgrades.ExportUpgrades as Array<Record<string, unknown>>) ?? [];
  for (const upg of upgList) {
    const uniqueName = typeof upg.uniqueName === 'string' ? upg.uniqueName : undefined;
    if (!uniqueName) continue;
    upgradesByUnique.set(uniqueName, {
      uniqueName,
      name: cleanRuText(upg.name),
      description: extractRuMaxRankDesc(upg),
    });
  }

  const relList = (raw.relicArcane.ExportRelicArcane as Array<Record<string, unknown>>) ?? [];
  for (const rel of relList) {
    const uniqueName = typeof rel.uniqueName === 'string' ? rel.uniqueName : undefined;
    if (!uniqueName) continue;
    relicArcanesByUnique.set(uniqueName, {
      uniqueName,
      name: cleanRuText(rel.name),
      description: extractRuMaxRankDesc(rel),
    });
  }

  return {
    indexHash: raw.indexHash,
    warframesByUnique,
    weaponsByUnique,
    upgradesByUnique,
    relicArcanesByUnique,
  };
}

export interface BuildLocaleRuInput {
  warframes: ReadonlyArray<{
    uniqueName: string;
    i18nKey?: string;
    id: string;
    abilities?: ReadonlyArray<{ id: string; slot: number }>;
  }>;
  weapons: ReadonlyArray<{ uniqueName: string; i18nKey?: string; id: string }>;
  mods: ReadonlyArray<{ uniqueName: string; i18nKey?: string; id: string }>;
  arcanes: ReadonlyArray<{ uniqueName: string; i18nKey?: string; id: string }>;
  enStrings: Record<string, string>;
  peEnWarframes?: ReadonlyArray<{
    uniqueName: string;
    name?: string;
    abilities?: ReadonlyArray<{ abilityUniqueName?: string; abilityName?: string }>;
  }>;
  peEnWeapons?: ReadonlyArray<{ uniqueName: string; name?: string }>;
  peEnUpgrades?: ReadonlyArray<{ uniqueName: string; name?: string }>;
}

/**
 * Builds the Russian locale string map keyed by the exact same `i18nKey` values
 * as `locales/en.json`, strictly joining entities via `uniqueName`.
 * Also adds `ability.<abilityId>.name` entries derived from Warframe Public Export.
 */
export function buildLocaleRuStrings(
  input: BuildLocaleRuInput,
  peRu: ParsedPublicExportRu,
): Record<string, string> {
  const out: Record<string, string> = {};
  const setIfKeyInEn = (key: string, value: string | undefined) => {
    if (!value) return;
    if (Object.prototype.hasOwnProperty.call(input.enStrings, key)) {
      out[key] = value;
    }
  };

  // First pass: fill any keys originating from raw EN Public Export entries
  // (e.g. items/mods present in Export*_en.json) via uniqueName join.
  for (const wf of input.peEnWarframes ?? []) {
    if (!wf.name || wf.name.startsWith('<ARCHWING>')) continue;
    const ru = peRu.warframesByUnique.get(wf.uniqueName);
    if (!ru) continue;
    const id = slugifyId(wf.name);
    setIfKeyInEn(`item.${id}.name`, ru.name);
    setIfKeyInEn(`item.${id}.desc`, ru.description);
  }
  for (const wep of input.peEnWeapons ?? []) {
    if (!wep.name) continue;
    const ru = peRu.weaponsByUnique.get(wep.uniqueName);
    if (!ru) continue;
    const id = slugifyId(wep.name);
    setIfKeyInEn(`item.${id}.name`, ru.name);
    setIfKeyInEn(`item.${id}.desc`, ru.description);
  }
  for (const upg of input.peEnUpgrades ?? []) {
    if (!upg.name) continue;
    const ru = peRu.upgradesByUnique.get(upg.uniqueName);
    if (!ru) continue;
    const id = slugifyId(upg.name);
    setIfKeyInEn(`mod.${id}.name`, ru.name);
  }

  // Second pass (authoritative): exact snapshot entities matched by uniqueName
  const enPeWfByUnique = new Map(
    (input.peEnWarframes ?? []).map((w) => [w.uniqueName, w]),
  );

  for (const wf of input.warframes) {
    const ru = peRu.warframesByUnique.get(wf.uniqueName);
    if (!ru) continue;
    const nameKey = wf.i18nKey ?? `item.${wf.id}.name`;
    setIfKeyInEn(nameKey, ru.name);
    setIfKeyInEn(`item.${wf.id}.desc`, ru.description);

    // Map Warframe ability names by abilityUniqueName (preferred) or slot index
    if (wf.abilities && ru.abilities && ru.abilities.length > 0) {
      const enPeWf = enPeWfByUnique.get(wf.uniqueName);
      const ruAbilByUnique = new Map<string, string>();
      for (const ra of ru.abilities) {
        const raName = cleanRuText(ra.abilityName);
        if (ra.abilityUniqueName && raName) {
          ruAbilByUnique.set(ra.abilityUniqueName, raName);
        }
      }
      for (const ab of wf.abilities) {
        const slotIdx = ab.slot - 1;
        const enAb = enPeWf?.abilities?.[slotIdx];
        const ruByUnique = enAb?.abilityUniqueName
          ? ruAbilByUnique.get(enAb.abilityUniqueName)
          : undefined;
        const ruBySlot = cleanRuText(ru.abilities[slotIdx]?.abilityName);
        const ruName = ruByUnique ?? ruBySlot;
        if (ruName) {
          out[`ability.${ab.id}.name`] = ruName;
        }
      }
    }
  }

  for (const wep of input.weapons) {
    const ru = peRu.weaponsByUnique.get(wep.uniqueName);
    if (!ru) continue;
    const nameKey = wep.i18nKey ?? `item.${wep.id}.name`;
    setIfKeyInEn(nameKey, ru.name);
    setIfKeyInEn(`item.${wep.id}.desc`, ru.description);
  }

  for (const mod of input.mods) {
    const ru = peRu.upgradesByUnique.get(mod.uniqueName);
    if (!ru) continue;
    const nameKey = mod.i18nKey ?? `mod.${mod.id}.name`;
    setIfKeyInEn(nameKey, ru.name);
    if (ru.description) {
      out[`mod.${mod.id}.desc`] = ru.description;
    }
  }

  for (const arc of input.arcanes) {
    const ru =
      peRu.relicArcanesByUnique.get(arc.uniqueName) ??
      peRu.upgradesByUnique.get(arc.uniqueName);
    if (!ru) continue;
    const nameKey = arc.i18nKey ?? `arcane.${arc.id}.name`;
    setIfKeyInEn(nameKey, ru.name);
    if (ru.description) {
      out[`arcane.${arc.id}.desc`] = ru.description;
    }
  }

  return out;
}
