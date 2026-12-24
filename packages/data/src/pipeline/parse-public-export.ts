import type { Polarity } from '../schemas/common.js';
import type { PublicExportData } from './fetch.js';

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
