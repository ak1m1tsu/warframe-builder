import { normalizeBaseItemName } from '../item-utils.js';
import type { StatModifier } from '../schemas/common.js';
import type { WarframeItem, WeaponItem } from '../schemas/item.js';
import type { Mod } from '../schemas/mod.js';

/**
 * Known weapon-augment exclusions verified from wiki.warframe.com cache:
 * - Scattered Justice has IncompatibilityTags: ["SYNDICATEMODBLOCKED"]
 * - Vaykor Hek has CompatibilityTags: ["SYNDICATEMODBLOCKED", "SEMI_AUTO"]
 */
export const DEFAULT_EXCLUDED_WEAPON_IDS_BY_MOD: Readonly<Record<string, readonly string[]>> = {
  'scattered justice': ['vaykor-hek'],
};

const GENERIC_CATEGORY_BLACKLIST = new Set([
  'warframe',
  'primary',
  'rifle',
  'shotgun',
  'bow',
  'sniper',
  'assault rifle',
  'launcher',
  'secondary',
  'pistol',
  'melee',
  'claws',
  'companion',
  'sentinel',
  'kubrow',
  'kavat',
  'vulpaphyla',
  'predasite',
  'moa',
  'hound',
  'archwing',
  'archgun',
  'archmelee',
  'necramech',
  'k-drive',
  'railjack',
  'plex',
  'plexus',
  'parazon',
  'stance',
  'aura',
  'exalted',
  'mod',
  'antique',
  'thrown melee',
  'thrown',
  'beast',
  'robotic',
  'tome',
  'bayonet',
  'unique',
]);

export interface PopulateAugmentOptions {
  /**
   * Optional explicit exclusions mapping lowercased mod name -> weapon IDs that
   * cannot equip that mod. Defaults to DEFAULT_EXCLUDED_WEAPON_IDS_BY_MOD.
   */
  excludedWeaponIdsByModName?: Readonly<Record<string, readonly string[]>>;
  /**
   * Optional incompatibility tags from wiki Module:Mods/data keyed by lowercased mod name.
   * Used together with weaponCompatTagsByName to exclude incompatible variants (e.g. SYNDICATEMODBLOCKED).
   */
  modIncompatTagsByName?: ReadonlyMap<string, readonly string[]>;
  /**
   * Optional compatibility tags from wiki Module:Weapons/data/* keyed by lowercased weapon name.
   */
  weaponCompatTagsByName?: ReadonlyMap<string, readonly string[]>;
}

export interface PopulateAugmentResult {
  warframeModsUpdated: number;
  weaponModsUpdated: number;
}

function normalizeExactName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function sortedUnique(ids: Iterable<string>): string[] {
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}

function isWeaponBlockedByTags(
  modNameLower: string,
  weapon: WeaponItem,
  options: PopulateAugmentOptions,
): boolean {
  const explicitExclusions =
    options.excludedWeaponIdsByModName ?? DEFAULT_EXCLUDED_WEAPON_IDS_BY_MOD;
  const blockedIds = explicitExclusions[modNameLower];
  if (blockedIds && blockedIds.includes(weapon.id)) {
    return true;
  }

  const modTags = options.modIncompatTagsByName?.get(modNameLower);
  const wpnTags = options.weaponCompatTagsByName?.get(normalizeExactName(weapon.name));
  if (modTags && modTags.length > 0 && wpnTags && wpnTags.length > 0) {
    const wpnTagSet = new Set(wpnTags);
    for (const tag of modTags) {
      if (wpnTagSet.has(tag)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Populates `exclusiveWarframeIds` and `exclusiveWeaponIds` on augment mods in place.
 *
 * Variant matching rules:
 * - If `mod.category` is itself a specific variant name (e.g. "Burston Prime",
 *   "Mutalist Quanta", "Excalibur Umbra"), match ONLY that exact item.
 * - If `mod.category` is a base item name (e.g. "Volt", "Sobek", "Hek"), match
 *   the base item AND all variants whose `normalizeBaseItemName(item.name)` matches,
 *   respecting explicit/tag-based exclusions (e.g. Vaykor Hek cannot equip Scattered Justice).
 * - Generic categories (Warframe, Primary, Rifle, Shotgun, Pistol, Melee, Claws, etc.)
 *   are skipped and never matched.
 */
export function populateExclusiveAugmentIds(
  mods: Mod[],
  warframes: readonly WarframeItem[],
  weapons: readonly WeaponItem[],
  options: PopulateAugmentOptions = {},
): PopulateAugmentResult {
  const wfByExact = new Map<string, WarframeItem>();
  const wfsByBase = new Map<string, WarframeItem[]>();
  for (const wf of warframes) {
    wfByExact.set(normalizeExactName(wf.name), wf);
    const base = normalizeBaseItemName(wf.name);
    if (!base) continue;
    let list = wfsByBase.get(base);
    if (!list) {
      list = [];
      wfsByBase.set(base, list);
    }
    list.push(wf);
  }

  const wpnByExact = new Map<string, WeaponItem>();
  const wpnsByBase = new Map<string, WeaponItem[]>();
  for (const wpn of weapons) {
    wpnByExact.set(normalizeExactName(wpn.name), wpn);
    const base = normalizeBaseItemName(wpn.name);
    if (!base) continue;
    let list = wpnsByBase.get(base);
    if (!list) {
      list = [];
      wpnsByBase.set(base, list);
    }
    list.push(wpn);
  }

  let warframeModsUpdated = 0;
  let weaponModsUpdated = 0;

  for (const mod of mods) {
    const catLower = normalizeExactName(mod.category);
    if (!catLower || GENERIC_CATEGORY_BLACKLIST.has(catLower)) {
      delete mod.exclusiveWarframeIds;
      delete mod.exclusiveWeaponIds;
      continue;
    }

    const catBase = normalizeBaseItemName(catLower);
    const isSpecificVariant = catLower !== catBase;
    const modNameLower = normalizeExactName(mod.name);

    if (isSpecificVariant) {
      const exactWf = wfByExact.get(catLower);
      if (exactWf) {
        mod.exclusiveWarframeIds = [exactWf.id];
        delete mod.exclusiveWeaponIds;
        warframeModsUpdated++;
        continue;
      }

      const exactWpn = wpnByExact.get(catLower);
      if (exactWpn) {
        mod.exclusiveWeaponIds = [exactWpn.id];
        delete mod.exclusiveWarframeIds;
        weaponModsUpdated++;
        continue;
      }

      delete mod.exclusiveWarframeIds;
      delete mod.exclusiveWeaponIds;
      continue;
    }

    const matchingWfs = wfsByBase.get(catBase);
    if (matchingWfs && matchingWfs.length > 0) {
      mod.exclusiveWarframeIds = sortedUnique(matchingWfs.map((wf) => wf.id));
      delete mod.exclusiveWeaponIds;
      warframeModsUpdated++;
      continue;
    }

    const matchingWpns = wpnsByBase.get(catBase);
    if (matchingWpns && matchingWpns.length > 0) {
      const eligible = matchingWpns.filter(
        (wpn) => !isWeaponBlockedByTags(modNameLower, wpn, options),
      );
      if (eligible.length > 0) {
        mod.exclusiveWeaponIds = sortedUnique(eligible.map((wpn) => wpn.id));
        delete mod.exclusiveWarframeIds;
        weaponModsUpdated++;
        continue;
      }
    }

    delete mod.exclusiveWarframeIds;
    delete mod.exclusiveWeaponIds;
  }

  return { warframeModsUpdated, weaponModsUpdated };
}

/**
 * Applies curated `StatModifier[]` overrides to existing mods in place without
 * modifying mods that have no matching override entry.
 */
export function applyModEffectsOverrides(
  mods: Mod[],
  modEffectsByName: Readonly<Record<string, readonly StatModifier[]>>,
): number {
  let updated = 0;
  for (const mod of mods) {
    const override = modEffectsByName[mod.name];
    if (override && override.length > 0) {
      mod.effects = override.map((eff) => ({ ...eff }));
      updated++;
    }
  }
  return updated;
}
