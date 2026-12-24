import type { Mod } from './schemas/mod.js';

// Explicit safe variant prefixes/suffixes (do NOT strip "Ak" generically so Akjagara != Jagara).
const SAFE_VARIANT_PREFIXES = [
  'mk1-',
  'kuva ',
  'tenet ',
  'coda ',
  'prisma ',
  'mara ',
  'dex ',
  'sancti ',
  'vaykor ',
  'secura ',
  'synoid ',
  'rakta ',
  'telos ',
  'carmine ',
  'mutalist ',
  'proboscis ',
  'dragon ',
] as const;

const SAFE_VARIANT_SUFFIXES = [
  ' prime',
  ' umbra',
  ' wraith',
  ' vandal',
] as const;

/**
 * Strips known Warframe item variant prefixes/suffixes to obtain a normalized
 * base item name for augment matching (e.g. "Volt Prime" -> "volt",
 * "Kuva Sobek" -> "sobek", "Braton Vandal" -> "braton").
 */
export function normalizeBaseItemName(name: string): string {
  let out = name.trim().toLowerCase().replace(/\s+/g, ' ');
  let changed = true;
  while (changed) {
    changed = false;
    for (const prefix of SAFE_VARIANT_PREFIXES) {
      if (out.startsWith(prefix) && out.length > prefix.length) {
        out = out.slice(prefix.length).trim();
        changed = true;
      }
    }
    for (const suffix of SAFE_VARIANT_SUFFIXES) {
      if (out.endsWith(suffix) && out.length > suffix.length) {
        out = out.slice(0, out.length - suffix.length).trim();
        changed = true;
      }
    }
  }
  return out;
}

const GENERIC_MOD_CATEGORIES = new Set([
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
  'parazon',
  'stance',
  'aura',
  'exalted',
]);

/**
 * Returns true if a mod appears to be a Warframe or weapon augment/exclusive mod.
 */
export function isAugmentMod(
  mod: Pick<Mod, 'category' | 'exclusiveWarframeIds' | 'exclusiveWeaponIds' | 'rawDescription'> &
    Partial<Pick<Mod, 'isStance' | 'isAura'>>,
): boolean {
  if (mod.isStance || mod.isAura) {
    return false;
  }
  if (
    (mod.exclusiveWarframeIds && mod.exclusiveWarframeIds.length > 0) ||
    (mod.exclusiveWeaponIds && mod.exclusiveWeaponIds.length > 0)
  ) {
    return true;
  }
  const cat = mod.category.trim().toLowerCase();
  if (cat && !GENERIC_MOD_CATEGORIES.has(cat)) {
    return true;
  }
  return /\baugment:/i.test(mod.rawDescription);
}

/**
 * Returns the maximum stack count across a mod's effects if any effect has maxStacks > 1.
 * Excludes melee combo_multiplier mods (Blood Rush, Weeping Wounds) which scale off global melee combo multiplier rather than per-mod stacks.
 */
export function getModMaxStacks(mod: Pick<Mod, 'effects'>): number {
  let max = 0;
  for (const eff of mod.effects) {
    if (eff.condition === 'combo_multiplier') {
      continue;
    }
    if (eff.maxStacks && eff.maxStacks > max) {
      max = eff.maxStacks;
    }
  }
  return max;
}
