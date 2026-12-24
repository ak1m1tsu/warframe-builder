import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Arcane, ArcaneSlotType } from '../schemas/arcane.js';
import type { DamageMap, DamageType, Polarity } from '../schemas/common.js';
import type {
  AbilityDefinition,
  WarframeItem,
  WeaponAttack,
  WeaponItem,
} from '../schemas/item.js';
import type { Mod, ModRarity } from '../schemas/mod.js';
import type { ModularCatalog, ModularPart } from '../schemas/phase3.js';
import { populateExclusiveAugmentIds } from './augment-matching.js';
import { DEFAULT_SNAPSHOT_DIR, emitBundle, emitLocaleOnly } from './emit.js';
import {
  fetchPublicExport,
  fetchPublicExportRu,
  fetchWikiData,
  WIKI_WEAPON_SUBMODULES,
  type WikiData,
} from './fetch.js';
import { loadOverrides, type LoadedOverrides } from './merge-overrides.js';
import { parseLuaModule, type LuaValue } from './parse-lua.js';
import { parseModDescription } from './parse-mod-effects.js';
import {
  buildLocaleRuStrings,
  normalizePolarity,
  parsePublicExport,
  parsePublicExportRu,
  slugifyId,
  type ParsedPublicExport,
} from './parse-public-export.js';

type LuaTable = { [key: string]: LuaValue };

const VALID_DAMAGE_TYPES = new Set<DamageType>([
  'impact',
  'puncture',
  'slash',
  'heat',
  'cold',
  'electricity',
  'toxin',
  'blast',
  'corrosive',
  'gas',
  'magnetic',
  'radiation',
  'viral',
  'void',
  'tau',
  'bind',
  'marrow',
  'rend',
  'true',
]);

function isTable(v: LuaValue | undefined): v is LuaTable {
  return v !== null && v !== undefined && typeof v === 'object' && !Array.isArray(v);
}

function asArray(v: LuaValue | undefined): LuaValue[] {
  if (Array.isArray(v)) return v;
  if (isTable(v)) {
    return Object.keys(v)
      .filter((k) => /^\d+$/.test(k))
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => v[k]!);
  }
  return [];
}

function asNumber(v: LuaValue | undefined, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function asPosNumber(v: LuaValue | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;
}

function asString(v: LuaValue | undefined, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function parseDamageMap(raw: LuaValue | undefined): DamageMap {
  const out: DamageMap = {};
  if (!isTable(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const dt = k.toLowerCase() as DamageType;
    if (VALID_DAMAGE_TYPES.has(dt) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[dt] = v;
    }
  }
  return out;
}

function parseForcedProcs(raw: LuaValue | undefined): DamageType[] | undefined {
  const arr = asArray(raw);
  const procs: DamageType[] = [];
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const dt = item.toLowerCase() as DamageType;
    if (VALID_DAMAGE_TYPES.has(dt)) {
      procs.push(dt);
    }
  }
  return procs.length > 0 ? procs : undefined;
}

function inferModeGroup(attackName: string, index: number): WeaponAttack['modeGroup'] {
  const lower = attackName.toLowerCase();
  if (lower.includes('incarnon')) return 'incarnon';
  if (lower.includes('heavy slam') || lower.includes('slam')) return 'slam';
  if (lower.includes('heavy')) return 'heavy';
  if (index > 0 && (lower.includes('alt') || lower.includes('secondary') || lower.includes('burst') || lower.includes('grenade'))) {
    return 'alt';
  }
  return 'normal';
}

function normalizeModRarity(raw: unknown, modClass: string): ModRarity {
  const cls = modClass.toLowerCase();
  if (cls === 'galvanized') return 'galvanized';
  if (cls === 'archon') return 'archon';
  if (cls === 'amalgam') return 'amalgam';
  if (cls === 'riven') return 'riven';
  const r = String(raw ?? '').toLowerCase();
  switch (r) {
    case 'uncommon':
      return 'uncommon';
    case 'rare':
      return 'rare';
    case 'legendary':
    case 'primed':
      return 'legendary';
    case 'galvanized':
      return 'galvanized';
    case 'archon':
      return 'archon';
    case 'amalgam':
      return 'amalgam';
    case 'riven':
      return 'riven';
    default:
      return 'common';
  }
}

function normalizeArcaneSlot(raw: string): ArcaneSlotType {
  const lower = raw.toLowerCase();
  if (lower.includes('primary')) return 'primary';
  if (lower.includes('secondary')) return 'secondary';
  if (lower.includes('melee')) return 'melee';
  if (lower.includes('kitgun')) return 'kitgun';
  if (lower.includes('zaw')) return 'zaw';
  return 'warframe';
}

function normalizeArcaneRarity(raw: string): Arcane['rarity'] {
  const lower = raw.toLowerCase();
  if (lower === 'common') return 'common';
  if (lower === 'uncommon') return 'uncommon';
  if (lower === 'legendary') return 'legendary';
  return 'rare';
}

function ensureUniqueId(baseId: string, used: Set<string>): string {
  const clean = baseId || 'item';
  if (!used.has(clean)) {
    used.add(clean);
    return clean;
  }
  let n = 2;
  while (used.has(`${clean}-${n}`)) n++;
  const finalId = `${clean}-${n}`;
  used.add(finalId);
  return finalId;
}

function transformWarframes(
  wiki: WikiData,
  pe: ParsedPublicExport,
  localeEn: Record<string, string>,
): WarframeItem[] {
  const wfMod = wiki.modules['Module:Warframes/data'];
  const abilMod = wiki.modules['Module:Ability/data'];
  if (!wfMod) throw new Error('Missing Module:Warframes/data');

  const wfParsed = parseLuaModule(wfMod.content, wfMod.title);
  const wfTable = isTable(wfParsed) && isTable(wfParsed.Warframes) ? wfParsed.Warframes : {};

  let abilByName: LuaTable = {};
  if (abilMod) {
    const abilParsed = parseLuaModule(abilMod.content, abilMod.title);
    if (isTable(abilParsed) && isTable(abilParsed.Ability)) {
      abilByName = abilParsed.Ability;
    }
  }

  const usedIds = new Set<string>();
  const warframes: WarframeItem[] = [];

  for (const [key, raw] of Object.entries(wfTable)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, key);
    if (!name) continue;
    const internalName = asString(raw.InternalName);
    const peEntry = internalName ? pe.warframesByUnique.get(internalName) : undefined;
    const uniqueName = internalName || peEntry?.uniqueName || `/Wiki/Warframes/${slugifyId(name)}`;
    const id = ensureUniqueId(slugifyId(name), usedIds);

    const baseHealth = asPosNumber(raw.Health ?? peEntry?.health, 100);
    const baseShield = Math.max(0, asNumber(raw.Shield ?? peEntry?.shield, 100));
    const baseArmor = Math.max(0, asNumber(raw.Armor ?? peEntry?.armor, 100));
    const baseEnergy = Math.max(0, asNumber(raw.Energy ?? peEntry?.power, 100));
    const sprintSpeed = asPosNumber(raw.Sprint ?? peEntry?.sprintSpeed, 1.0);

    const rank30Health = asPosNumber(raw.HealthRank30, baseHealth + 100);
    const rank30Shield = Math.max(0, asNumber(raw.ShieldRank30, baseShield + 100));
    const rank30Energy = Math.max(0, asNumber(raw.EnergyRank30, baseEnergy + 50));

    const polarities: Polarity[] = asArray(raw.Polarities).map((p) => normalizePolarity(p));
    const auraPolarity = raw.AuraPolarity ? normalizePolarity(raw.AuraPolarity) : undefined;
    const exilusPolarity = raw.ExilusPolarity ? normalizePolarity(raw.ExilusPolarity) : undefined;
    const subsumed = asString(raw.Subsumed);

    const abilities: AbilityDefinition[] = [];
    const abilNames = asArray(raw.Abilities);
    for (let i = 0; i < Math.min(4, abilNames.length); i++) {
      const abilName = asString(abilNames[i]);
      if (!abilName) continue;
      const abilEntry = isTable(abilByName[abilName]) ? (abilByName[abilName] as LuaTable) : undefined;
      const peAbil = peEntry?.abilities?.[i];
      abilities.push({
        id: slugifyId(abilName) || `${id}-ability-${i + 1}`,
        name: abilName,
        slot: i + 1,
        description: asString(abilEntry?.Description, peAbil?.description ?? ''),
        energyCost: Math.max(0, asNumber(abilEntry?.Cost, 25)),
        isHelminth: subsumed.toLowerCase() === abilName.toLowerCase(),
        baseStats: {},
        scaling: {},
      });
    }

    const imagePath =
      pe.textureByUnique.get(uniqueName) ?? (raw.Image ? asString(raw.Image) : undefined);
    const i18nKey = `item.${id}.name`;
    localeEn[i18nKey] = name;
    const desc = asString(raw.Description, peEntry?.description ?? '');
    if (desc) localeEn[`item.${id}.desc`] = desc;

    const maxRankRaw = asNumber(raw.MaxRank, 30);
    const maxRank: 30 | 40 = maxRankRaw === 40 ? 40 : 30;

    warframes.push({
      id,
      uniqueName,
      name,
      category: 'warframe',
      subCategory: name.includes('Prime') ? 'Prime' : 'Warframe',
      masteryReq: Math.max(0, Math.round(asNumber(raw.Mastery ?? peEntry?.masteryReq, 0))),
      maxRank,
      polarities,
      auraOrStancePolarity: auraPolarity !== 'none' ? auraPolarity : undefined,
      exilusPolarity: exilusPolarity !== 'none' ? exilusPolarity : undefined,
      arcaneSlots: 2,
      imagePath,
      i18nKey,
      isPrime: name.includes('Prime'),
      baseStats: {
        health: baseHealth,
        shield: baseShield,
        armor: baseArmor,
        energy: baseEnergy,
        sprintSpeed,
      },
      rank30Stats: {
        health: rank30Health,
        shield: rank30Shield,
        armor: baseArmor,
        energy: rank30Energy,
        sprintSpeed,
      },
      passive: {
        description: asString(raw.Passive, ''),
      },
      abilities,
      sourceRef: {
        wikiTitle: asString(raw.Link, name),
        publicExportPath: internalName || undefined,
      },
    });
  }

  return warframes;
}

function transformWeapons(
  wiki: WikiData,
  pe: ParsedPublicExport,
  overrides: LoadedOverrides,
  localeEn: Record<string, string>,
): WeaponItem[] {
  const usedIds = new Set<string>();
  const weapons: WeaponItem[] = [];

  const categoryByModule: Record<string, WeaponItem['category']> = {
    'Module:Weapons/data/primary': 'primary',
    'Module:Weapons/data/secondary': 'secondary',
    'Module:Weapons/data/melee': 'melee',
  };

  for (const modTitle of WIKI_WEAPON_SUBMODULES) {
    const category = categoryByModule[modTitle];
    if (!category) continue; // skip misc/modular parts that aren't standalone weapons
    const wikiMod = wiki.modules[modTitle];
    if (!wikiMod) continue;

    const parsed = parseLuaModule(wikiMod.content, wikiMod.title);
    if (!isTable(parsed)) continue;

    for (const [key, raw] of Object.entries(parsed)) {
      if (!isTable(raw)) continue;
      const name = asString(raw.Name, key);
      if (!name) continue;

      const internalName = asString(raw.InternalName);
      const peEntry = internalName ? pe.weaponsByUnique.get(internalName) : undefined;
      const uniqueName = internalName || peEntry?.uniqueName || `/Wiki/Weapons/${slugifyId(name)}`;
      const id = ensureUniqueId(slugifyId(name), usedIds);

      const rawAttacks = asArray(raw.Attacks);
      const attacks: WeaponAttack[] = [];
      const usedAttackIds = new Set<string>();

      for (let i = 0; i < rawAttacks.length; i++) {
        const atk = rawAttacks[i];
        if (!isTable(atk)) continue;
        const atkName = asString(atk.AttackName, i === 0 ? 'Normal Attack' : `Attack ${i + 1}`);
        const atkId = ensureUniqueId(slugifyId(atkName) || `attack-${i + 1}`, usedAttackIds);
        const damage = parseDamageMap(atk.Damage);
        if (Object.keys(damage).length === 0) {
          // Skip utility/empty attack entries that have zero damage
          continue;
        }

        const falloffRaw = isTable(atk.Falloff) ? atk.Falloff : undefined;
        const isMelee = category === 'melee';
        const isAoE = asString(atk.ShotType).toLowerCase() === 'aoe';

        attacks.push({
          id: atkId,
          name: atkName,
          modeGroup: inferModeGroup(atkName, i),
          damage,
          ...(isAoE && typeof atk.Range === 'number' && atk.Range >= 0
            ? { radialRadius: atk.Range }
            : {}),
          critChance: Math.max(0, asNumber(atk.CritChance, 0)),
          critMultiplier: asPosNumber(atk.CritMultiplier, 1.5),
          statusChance: Math.max(0, asNumber(atk.StatusChance, 0)),
          multishot: asPosNumber(atk.Multishot, 1),
          fireRate: asPosNumber(atk.FireRate ?? raw.FireRate, 1),
          ...(typeof atk.ChargeTime === 'number' && atk.ChargeTime >= 0
            ? { chargeTime: atk.ChargeTime }
            : {}),
          ...(typeof raw.Magazine === 'number' && raw.Magazine > 0
            ? { magazineSize: Math.round(raw.Magazine) }
            : {}),
          ...(typeof raw.Reload === 'number' && raw.Reload >= 0
            ? { reloadTime: raw.Reload }
            : {}),
          ...(typeof raw.AmmoMax === 'number' && raw.AmmoMax >= 0
            ? { ammoMax: Math.round(raw.AmmoMax) }
            : {}),
          ...(typeof atk.BurstCount === 'number' && atk.BurstCount > 0
            ? { burstCount: Math.round(atk.BurstCount) }
            : {}),
          triggerType: asString(atk.Trigger ?? raw.Trigger, 'auto').toLowerCase(),
          forcedProcs: parseForcedProcs(atk.ForcedProcs),
          ...(falloffRaw &&
          typeof falloffRaw.StartRange === 'number' &&
          typeof falloffRaw.EndRange === 'number' &&
          typeof falloffRaw.Reduction === 'number'
            ? {
                falloff: {
                  start: Math.max(0, falloffRaw.StartRange),
                  end: Math.max(0, falloffRaw.EndRange),
                  minReduction: Math.min(1, Math.max(0, falloffRaw.Reduction)),
                },
              }
            : {}),
          ...(isMelee
            ? {
                melee: {
                  range: Math.max(0, asNumber(raw.Range, 2.5)),
                  followThrough: Math.min(1, Math.max(0, asNumber(raw.FollowThrough, 0.7))),
                  ...(typeof raw.HeavyAttack === 'number' && raw.HeavyAttack > 0
                    ? { heavyDamageMultiplier: 5 }
                    : {}),
                  ...(typeof raw.HeavyWindUp === 'number' && raw.HeavyWindUp >= 0
                    ? { heavyWindUp: raw.HeavyWindUp }
                    : {}),
                  ...(typeof raw.BlockAngle === 'number' && raw.BlockAngle >= 0
                    ? { blockAngle: raw.BlockAngle }
                    : {}),
                },
              }
            : {}),
        });
      }

      if (attacks.length === 0) continue;

      const polarities: Polarity[] = asArray(raw.Polarities).map((p) => normalizePolarity(p));
      const exilusPolarity = raw.ExilusPolarity ? normalizePolarity(raw.ExilusPolarity) : undefined;
      const stancePolarity = raw.StancePolarity ? normalizePolarity(raw.StancePolarity) : undefined;
      const maxRankRaw = asNumber(raw.MaxRank, 30);
      const maxRank: 30 | 40 = maxRankRaw === 40 ? 40 : 30;
      const dispRaw = asNumber(raw.Disposition, 0);
      const disposition = dispRaw >= 0.5 && dispRaw <= 1.55 ? dispRaw : undefined;
      const traits = asArray(raw.Traits).map((t) => asString(t).toLowerCase());
      const isAdversary =
        name.startsWith('Kuva ') ||
        name.startsWith('Tenet ') ||
        name.startsWith('Coda ') ||
        traits.includes('kuva') ||
        traits.includes('tenet') ||
        traits.includes('coda');

      const i18nKey = `item.${id}.name`;
      localeEn[i18nKey] = name;
      if (peEntry?.description) localeEn[`item.${id}.desc`] = peEntry.description;

      const gunCo = overrides.gunCoByWeapon[name] ?? overrides.gunCoDefaults;
      const incarnon = overrides.incarnonByWeapon[name];
      const exaltedOverride = overrides.exaltedsByName[name];
      const finalCategory: WeaponItem['category'] = exaltedOverride ? 'exalted' : category;

      weapons.push({
        id,
        uniqueName,
        name,
        category: finalCategory,
        subCategory: asString(raw.Class, category),
        masteryReq: Math.max(0, Math.round(asNumber(raw.Mastery ?? peEntry?.masteryReq, 0))),
        maxRank,
        polarities,
        exilusPolarity: exilusPolarity !== 'none' ? exilusPolarity : undefined,
        auraOrStancePolarity: stancePolarity !== 'none' ? stancePolarity : undefined,
        arcaneSlots: 1,
        imagePath:
          pe.textureByUnique.get(uniqueName) ?? (raw.Image ? asString(raw.Image) : undefined),
        i18nKey,
        isPrime: name.includes('Prime') || traits.includes('prime'),
        isAdversary,
        disposition,
        rivenFamily: asString(raw.Family) || undefined,
        sourceRef: {
          wikiTitle: asString(raw.Link, name),
          publicExportPath: internalName || undefined,
        },
        attacks,
        gunCo,
        ...(incarnon ? { incarnon } : {}),
        ...(exaltedOverride
          ? { exaltedStrengthMode: exaltedOverride.exaltedStrengthMode }
          : {}),
      });
    }
  }

  return weapons;
}

function transformMods(
  wiki: WikiData,
  pe: ParsedPublicExport,
  overrides: LoadedOverrides,
  localeEn: Record<string, string>,
): Mod[] {
  const modsMod = wiki.modules['Module:Mods/data'];
  if (!modsMod) throw new Error('Missing Module:Mods/data');

  const parsed = parseLuaModule(modsMod.content, modsMod.title);
  const modTable = isTable(parsed) && isTable(parsed.Mods) ? parsed.Mods : {};

  const usedIds = new Set<string>();
  const mods: Mod[] = [];

  const incompatibilityByName = new Map<string, string>();
  for (const [group, names] of Object.entries(overrides.incompatibilities.explicitGroups)) {
    for (const modName of names) {
      incompatibilityByName.set(modName.toLowerCase(), group);
    }
  }

  // Track base mod names present in Module:Mods/data for variant-prefix grouping
  const allModNamesLower = new Set<string>();
  for (const [key, raw] of Object.entries(modTable)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, key);
    if (name) allModNamesLower.add(name.toLowerCase());
  }

  const resolveIncompatibilityGroup = (modName: string): string | undefined => {
    const lower = modName.toLowerCase();
    const explicit = incompatibilityByName.get(lower);
    if (explicit) return explicit;
    for (const prefix of overrides.incompatibilities.variantPrefixes) {
      if (modName.startsWith(prefix)) {
        const base = modName.slice(prefix.length);
        if (allModNamesLower.has(base.toLowerCase())) {
          return incompatibilityByName.get(base.toLowerCase()) ?? slugifyId(base);
        }
      }
    }
    for (const prefix of overrides.incompatibilities.variantPrefixes) {
      if (allModNamesLower.has(`${prefix}${modName}`.toLowerCase())) {
        return slugifyId(modName);
      }
    }
    return undefined;
  };

  for (const [key, raw] of Object.entries(modTable)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, key);
    if (!name) continue;
    // Skip flawed duplicates that bloat search? Keep them valid if present, or skip PvP-only.
    if (raw.Conclave === true && raw.IsExilus !== true) {
      // keep non-conclave only? Let's skip pure conclave mods unless explicitly useful
    }

    const internalName = asString(raw.InternalName);
    const peEntry =
      (internalName ? pe.upgradesByUnique.get(internalName) : undefined) ??
      pe.upgradesByName.get(name.toLowerCase());
    const uniqueName = internalName || peEntry?.uniqueName || `/Wiki/Mods/${slugifyId(name)}`;
    const id = ensureUniqueId(slugifyId(name), usedIds);

    const modType = asString(raw.Type, peEntry?.type ?? 'Unknown');
    const modClass = asString(raw.Class);
    const maxRank = Math.max(0, Math.round(asNumber(raw.MaxRank ?? peEntry?.fusionLimit, 5)));
    const baseDrain = Math.round(asNumber(raw.BaseDrain ?? peEntry?.baseDrain, 2));
    const polarity = normalizePolarity(raw.Polarity ?? peEntry?.polarity);
    const rawDescription = asString(raw.Description, peEntry?.description?.join('\n') ?? '');
    const isAura = modType.toLowerCase() === 'aura' || asString(raw.Polarity).toLowerCase() === 'aura';
    const compatTags = asArray(raw.CompatibilityTags).map((t) => asString(t).toUpperCase());
    const stanceCombos = overrides.stanceCombosByName[name];
    const isStance =
      modType.toLowerCase().includes('stance') ||
      Boolean(raw.Stance) ||
      compatTags.some((t) => t.endsWith('_STANCE')) ||
      Boolean(stanceCombos);
    const isExilus = raw.IsExilus === true;
    const isUmbra = polarity === 'umbra' || name.startsWith('Umbral ') || name.startsWith('Sacrificial ');

    const curatedOverride = overrides.modEffectsByName[name];
    const effects = parseModDescription(rawDescription, maxRank, curatedOverride);

    const setName = asString(raw.Set) || undefined;
    const incompatibilityGroup = resolveIncompatibilityGroup(name);
    const i18nKey = `mod.${id}.name`;
    localeEn[i18nKey] = name;

    mods.push({
      id,
      uniqueName,
      name,
      category: modType,
      compatibleWeaponTypes: peEntry?.compatName ? [peEntry.compatName] : [modType],
      polarity,
      rarity: normalizeModRarity(raw.Rarity ?? peEntry?.rarity, modClass),
      baseDrain,
      maxRank,
      isAura,
      isStance,
      isExilus,
      ...(isUmbra ? { isUmbra: true } : {}),
      ...(incompatibilityGroup ? { incompatibilityGroup } : {}),
      ...(setName ? { setId: slugifyId(setName), setName } : {}),
      effects,
      ...(stanceCombos ? { stanceCombos } : {}),
      rawDescription,
      imagePath:
        pe.textureByUnique.get(uniqueName) ?? (raw.Image ? asString(raw.Image) : undefined),
      i18nKey,
    });
  }

  return mods;
}

function transformArcanes(
  wiki: WikiData,
  pe: ParsedPublicExport,
  overrides: LoadedOverrides,
  localeEn: Record<string, string>,
): Arcane[] {
  const arcaneMod = wiki.modules['Module:Arcane/data'];
  if (!arcaneMod) throw new Error('Missing Module:Arcane/data');

  const parsed = parseLuaModule(arcaneMod.content, arcaneMod.title);
  const arcaneTable = isTable(parsed) && isTable(parsed.Arcanes) ? parsed.Arcanes : {};

  const usedIds = new Set<string>();
  const arcanes: Arcane[] = [];

  for (const [key, raw] of Object.entries(arcaneTable)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, key);
    if (!name) continue;
    const internalName = asString(raw.InternalName);
    const uniqueName = internalName || `/Wiki/Arcanes/${slugifyId(name)}`;
    const id = ensureUniqueId(slugifyId(name), usedIds);

    const maxRank = Math.max(1, Math.round(asNumber(raw.MaxRank, 5)));
    const rawDescription = asString(raw.Description, '');
    const curatedOverride = overrides.arcaneEffectsByName[name];
    const effects = parseModDescription(rawDescription, maxRank, curatedOverride);

    const i18nKey = `arcane.${id}.name`;
    localeEn[i18nKey] = name;

    arcanes.push({
      id,
      uniqueName,
      name,
      slotType: normalizeArcaneSlot(asString(raw.Type, 'Warframe')),
      maxRank,
      rarity: normalizeArcaneRarity(asString(raw.Rarity, 'Rare')),
      effects,
      rawDescription,
      imagePath:
        pe.textureByUnique.get(uniqueName) ?? (raw.Image ? asString(raw.Image) : undefined),
      i18nKey,
    });
  }

  return arcanes;
}

function sumDamageMap(map: DamageMap): number {
  return Object.values(map).reduce((acc, v) => acc + (v ?? 0), 0);
}

function roundTo(val: number, decimals = 4): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function transformModularCatalog(wiki: WikiData, overrides: LoadedOverrides): ModularCatalog {
  const modularDataMod = wiki.modules['Module:Modular/data'];
  const weaponsModularMod = wiki.modules['Module:Weapons/data/modular'];
  if (!modularDataMod) {
    throw new Error('Missing Module:Modular/data in wiki cache');
  }
  if (!weaponsModularMod) {
    throw new Error('Missing Module:Weapons/data/modular in wiki cache');
  }

  const modularParsed = parseLuaModule(modularDataMod.content, modularDataMod.title);
  const weaponsModularParsed = parseLuaModule(weaponsModularMod.content, weaponsModularMod.title);
  if (!isTable(modularParsed)) {
    throw new Error('Parsed Module:Modular/data is not a Lua table');
  }
  const weaponsModTable = isTable(weaponsModularParsed) ? weaponsModularParsed : {};

  const kgSec = isTable(modularParsed.KitgunSecondary) ? modularParsed.KitgunSecondary : {};
  const kgPri = isTable(modularParsed.KitgunPrimary) ? modularParsed.KitgunPrimary : {};
  const zawTbl = isTable(modularParsed.Zaw) ? modularParsed.Zaw : {};

  const kgSecChambers = isTable(kgSec.Chamber) ? kgSec.Chamber : {};
  const kgPriChambers = isTable(kgPri.Chamber) ? kgPri.Chamber : {};
  const kgSecGrips = isTable(kgSec.Grip) ? kgSec.Grip : {};
  const kgPriGrips = isTable(kgPri.Grip) ? kgPri.Grip : {};
  const kgSecLoaders = isTable(kgSec.Loader) ? kgSec.Loader : {};

  const zawStrikes = isTable(zawTbl.Strike) ? zawTbl.Strike : {};
  const zawGrips = isTable(zawTbl.Grip) ? zawTbl.Grip : {};
  const zawLinks = isTable(zawTbl.Link) ? zawTbl.Link : {};

  const meta = {
    source: `${modularDataMod.title}@${modularDataMod.revid ?? 'cached'} + ${weaponsModularMod.title}@${weaponsModularMod.revid ?? 'cached'} + overrides/modular.json`,
    verifiedPatch: overrides.modularOverrides._meta.verifiedPatch,
    notes:
      'Kitgun chamber/grip/loader and Zaw strike/grip/link stats parsed directly from wiki.warframe.com Module:Modular/data and Module:Weapons/data/modular.',
  };

  // --- Kitgun Chambers ---
  const chambers: ModularPart[] = [];
  for (const [chamberKey, rawSec] of Object.entries(kgSecChambers)) {
    if (!isTable(rawSec)) continue;
    const rawPri = isTable(kgPriChambers[chamberKey]) ? (kgPriChambers[chamberKey] as LuaTable) : undefined;
    const name = asString(rawSec.Name, chamberKey);
    const id = `kitgun-chamber-${slugifyId(name)}`;

    const wModSec = isTable(weaponsModTable[`${name} (Secondary)`])
      ? (weaponsModTable[`${name} (Secondary)`] as LuaTable)
      : undefined;
    const wModPri = isTable(weaponsModTable[`${name} (Primary)`])
      ? (weaponsModTable[`${name} (Primary)`] as LuaTable)
      : undefined;

    const dispOvSec = overrides.modularOverrides.dispositionOverrides.kitgunSecondary[name];
    const dispOvPri = overrides.modularOverrides.dispositionOverrides.kitgunPrimary[name];
    const secondaryDisp =
      dispOvSec?.current ?? asPosNumber(wModSec?.Disposition ?? rawSec.Disposition, 1.2);
    const primaryDisp =
      dispOvPri?.current ?? asPosNumber(wModPri?.Disposition ?? rawPri?.Disposition, 1.2);

    const dmgTable = isTable(rawSec.Damage) ? rawSec.Damage : {};
    const baseDamage = parseDamageMap(dmgTable.Base);

    const magTable = isTable(rawSec.Magazine) ? rawSec.Magazine : {};
    const medMag = typeof magTable.Med === 'number' && magTable.Med > 0 ? Math.round(magTable.Med) : undefined;

    const frTable = isTable(rawSec.FireRate) ? rawSec.FireRate : {};
    const refGrip = overrides.modularOverrides.gripMapping.kitgun.secondaryReferenceGrip;
    const baseFireRate =
      typeof frTable[refGrip] === 'number' && (frTable[refGrip] as number) > 0
        ? (frTable[refGrip] as number)
        : undefined;

    const polarities: Polarity[] = asArray(wModSec?.Polarities).map((p) => normalizePolarity(p));

    chambers.push({
      id,
      name,
      kind: 'kitgun_chamber',
      weaponKind: 'kitgun',
      slotRole: 'primary',
      category: 'secondary',
      subCategory: asString(wModSec?.Class, 'Pistol'),
      disposition: secondaryDisp,
      secondaryDisposition: secondaryDisp,
      primaryDisposition: primaryDisp,
      damage: baseDamage,
      critChance: Math.max(0, asNumber(rawSec.CritChance, 0)),
      critMultiplier: asPosNumber(rawSec.CritMultiplier, 2),
      statusChance: Math.max(0, asNumber(rawSec.StatusChance, 0)),
      ...(baseFireRate !== undefined ? { fireRate: baseFireRate } : {}),
      ...(medMag !== undefined ? { magazineSize: medMag } : {}),
      ...(typeof rawSec.Range === 'number' && rawSec.Range > 0 ? { range: rawSec.Range } : {}),
      triggerType: asString(rawSec.Trigger, 'semi-auto').toLowerCase(),
      ...(polarities.length > 0 ? { polarities } : {}),
    });
  }

  // --- Kitgun Grips (Secondary + Primary) ---
  const refChamberName = overrides.modularOverrides.gripMapping.kitgun.referenceChamberForDelta;
  const refSecGrip = overrides.modularOverrides.gripMapping.kitgun.secondaryReferenceGrip;
  const refPriGrip = overrides.modularOverrides.gripMapping.kitgun.primaryReferenceGrip;

  const refSecChamber = isTable(kgSecChambers[refChamberName])
    ? (kgSecChambers[refChamberName] as LuaTable)
    : undefined;
  const refSecDmg = isTable(refSecChamber?.Damage) ? refSecChamber.Damage : {};
  const refSecBaseTotal = sumDamageMap(parseDamageMap(refSecDmg.Base));
  const refSecFr = isTable(refSecChamber?.FireRate) ? refSecChamber.FireRate : {};
  const refSecBaseFr = asNumber(refSecFr[refSecGrip], 0);

  const refPriChamber = isTable(kgPriChambers[refChamberName])
    ? (kgPriChambers[refChamberName] as LuaTable)
    : undefined;
  const refPriDmg = isTable(refPriChamber?.Damage) ? refPriChamber.Damage : {};
  const refPriBaseTotal = sumDamageMap(parseDamageMap(refPriDmg.Base));
  const refPriFr = isTable(refPriChamber?.FireRate) ? refPriChamber.FireRate : {};
  const refPriBaseFr = asNumber(refPriFr[refPriGrip], 0);

  const grips: ModularPart[] = [];
  for (const [gripKey, raw] of Object.entries(kgSecGrips)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, gripKey);
    const gripDmgTotal = sumDamageMap(parseDamageMap(refSecDmg[name]));
    const gripFr = asNumber(refSecFr[name], refSecBaseFr);
    grips.push({
      id: `kitgun-grip-${slugifyId(name)}`,
      name,
      kind: 'kitgun_grip',
      weaponKind: 'kitgun',
      slotRole: 'grip',
      category: 'secondary',
      isTwoHanded: false,
      damageDelta: roundTo(gripDmgTotal - refSecBaseTotal, 2),
      fireRateDelta: roundTo(gripFr - refSecBaseFr, 2),
    });
  }
  for (const [gripKey, raw] of Object.entries(kgPriGrips)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, gripKey);
    const gripDmgTotal = sumDamageMap(parseDamageMap(refPriDmg[name]));
    const gripFr = asNumber(refPriFr[name], refPriBaseFr);
    grips.push({
      id: `kitgun-grip-${slugifyId(name)}`,
      name,
      kind: 'kitgun_grip',
      weaponKind: 'kitgun',
      slotRole: 'grip',
      category: 'primary',
      isTwoHanded: true,
      damageDelta: roundTo(gripDmgTotal - refPriBaseTotal, 2),
      fireRateDelta: roundTo(gripFr - refPriBaseFr, 2),
    });
  }

  // --- Kitgun Loaders ---
  const refMagChamber = isTable(kgSecChambers.Catchmoon) ? kgSecChambers.Catchmoon : undefined;
  const magTiers = isTable(refMagChamber?.Magazine) ? refMagChamber.Magazine : {};
  const medMagTier = asNumber(magTiers.Med, 9);

  const loaders: ModularPart[] = [];
  for (const [loaderKey, raw] of Object.entries(kgSecLoaders)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, loaderKey);
    const tierKey = asString(raw.Magazine, 'Med');
    const tierMag = typeof magTiers[tierKey] === 'number' ? Math.round(magTiers[tierKey] as number) : medMagTier;
    loaders.push({
      id: `kitgun-loader-${slugifyId(name)}`,
      name,
      kind: 'kitgun_loader',
      weaponKind: 'kitgun',
      slotRole: 'loaderOrLink',
      critChanceDelta: roundTo(asNumber(raw.CritChance, 0), 4),
      critMultiplierDelta: roundTo(asNumber(raw.CritMultiplier, 0), 4),
      statusChanceDelta: roundTo(asNumber(raw.StatusChance, 0), 4),
      reloadTime: asPosNumber(raw.Reload, 1.5),
      magazineDelta: Math.round(tierMag - medMagTier),
    });
  }

  // --- Zaw Strikes ---
  const strikes: ModularPart[] = [];
  for (const [strikeKey, raw] of Object.entries(zawStrikes)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, strikeKey);
    const wMod = isTable(weaponsModTable[name]) ? (weaponsModTable[name] as LuaTable) : undefined;
    const dispOv = overrides.modularOverrides.dispositionOverrides.zaw[name];
    const disposition = dispOv?.current ?? asPosNumber(wMod?.Disposition ?? raw.Disposition, 1.2);
    const typeMap = isTable(raw.Type) ? raw.Type : {};
    const damage = parseDamageMap(raw.Damage);

    strikes.push({
      id: `zaw-strike-${slugifyId(name)}`,
      name,
      kind: 'zaw_strike',
      weaponKind: 'zaw',
      slotRole: 'primary',
      category: 'melee',
      subCategory: asString(wMod?.Class, `${asString(typeMap.OneHanded)} / ${asString(typeMap.TwoHanded)}`),
      disposition,
      damage,
      critChance: Math.max(0, asNumber(raw.CritChance, 0)),
      critMultiplier: asPosNumber(raw.CritMultiplier, 2),
      statusChance: Math.max(0, asNumber(raw.StatusChance, 0)),
      attackSpeedDelta: roundTo(asNumber(raw.Speed, 0), 3),
      ...(typeof wMod?.MeleeRange === 'number' && wMod.MeleeRange > 0 ? { range: wMod.MeleeRange } : {}),
      ...(typeMap.OneHanded ? { oneHandedSubCategory: asString(typeMap.OneHanded) } : {}),
      ...(typeMap.TwoHanded ? { twoHandedSubCategory: asString(typeMap.TwoHanded) } : {}),
    });
  }

  // --- Zaw Grips ---
  const zGrips: ModularPart[] = [];
  for (const [gripKey, raw] of Object.entries(zawGrips)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, gripKey);
    const isTwoHanded = asString(raw.Type).toLowerCase() === 'twohanded';
    zGrips.push({
      id: `zaw-grip-${slugifyId(name)}`,
      name,
      kind: 'zaw_grip',
      weaponKind: 'zaw',
      slotRole: 'grip',
      category: 'melee',
      isTwoHanded,
      damageDelta: roundTo(asNumber(raw.Damage, 0), 2),
      attackSpeed: roundTo(asPosNumber(raw.Speed, 1), 3),
    });
  }

  // --- Zaw Links ---
  const zLinks: ModularPart[] = [];
  for (const [linkKey, raw] of Object.entries(zawLinks)) {
    if (!isTable(raw)) continue;
    const name = asString(raw.Name, linkKey);
    zLinks.push({
      id: `zaw-link-${slugifyId(name)}`,
      name,
      kind: 'zaw_link',
      weaponKind: 'zaw',
      slotRole: 'loaderOrLink',
      category: 'melee',
      damageDelta: roundTo(asNumber(raw.Damage, 0), 2),
      attackSpeedDelta: roundTo(asNumber(raw.Speed, 0), 3),
      critChanceDelta: roundTo(asNumber(raw.CritChance, 0), 4),
      statusChanceDelta: roundTo(asNumber(raw.StatusChance, 0), 4),
    });
  }

  return {
    _meta: meta,
    kitgun: {
      chambers,
      grips,
      loaders,
    },
    zaw: {
      strikes,
      grips: zGrips,
      links: zLinks,
    },
  };
}

export async function runSyncRuOnly(options: { fresh?: boolean } = {}): Promise<void> {
  const start = Date.now();
  const [peEnRaw, peRuRaw] = await Promise.all([
    fetchPublicExport({ fresh: false }),
    fetchPublicExportRu({ fresh: options.fresh }),
  ]);
  const peEn = parsePublicExport(peEnRaw);
  const peRu = parsePublicExportRu(peRuRaw);

  const readSnapshot = <T>(rel: string): T =>
    JSON.parse(readFileSync(join(DEFAULT_SNAPSHOT_DIR, rel), 'utf8')) as T;

  const warframes = readSnapshot<WarframeItem[]>('warframes.json');
  const weapons = readSnapshot<WeaponItem[]>('weapons.json');
  const mods = readSnapshot<Mod[]>('mods.json');
  const arcanes = readSnapshot<Arcane[]>('arcanes.json');
  const enBundle = readSnapshot<{ locale: string; strings: Record<string, string> }>('locales/en.json');

  const localeRu = buildLocaleRuStrings(
    {
      warframes,
      weapons,
      mods,
      arcanes,
      enStrings: enBundle.strings,
      peEnWarframes: Array.from(peEn.warframesByUnique.values()),
      peEnWeapons: Array.from(peEn.weaponsByUnique.values()),
      peEnUpgrades: Array.from(peEn.upgradesByUnique.values()),
    },
    peRu,
  );

  const manifest = emitLocaleOnly('ru', localeRu);
  const elapsed = ((Date.now() - start) / 1000).toFixed(2);
  const enKeyCount = Object.keys(enBundle.strings).length;
  const matchedEnKeys = Object.keys(enBundle.strings).filter((k) => k in localeRu).length;
  const abilityKeys = Object.keys(localeRu).filter((k) => k.startsWith('ability.')).length;
  console.log(
    `[sync] Emitted locales/ru.json for ${manifest.version} in ${elapsed}s: ` +
      `${matchedEnKeys}/${enKeyCount} EN keys localized, ${abilityKeys} ability names added`,
  );
}

export async function runSync(options: { fresh?: boolean } = {}): Promise<void> {
  const start = Date.now();
  const [peRaw, peRuRaw, wiki] = await Promise.all([
    fetchPublicExport({ fresh: options.fresh }),
    fetchPublicExportRu({ fresh: options.fresh }),
    fetchWikiData({ fresh: options.fresh }),
  ]);

  const pe = parsePublicExport(peRaw);
  const peRu = parsePublicExportRu(peRuRaw);
  const overrides = loadOverrides();
  const localeEn: Record<string, string> = { ...pe.localeEn };

  const warframes = transformWarframes(wiki, pe, localeEn);
  const weapons = transformWeapons(wiki, pe, overrides, localeEn);
  const mods = transformMods(wiki, pe, overrides, localeEn);
  const arcanes = transformArcanes(wiki, pe, overrides, localeEn);
  const modularCatalog = transformModularCatalog(wiki, overrides);

  // Link Exalted weapons to their parent Warframes (both directions)
  const warframeByName = new Map(warframes.map((wf) => [wf.name, wf]));
  for (const weapon of weapons) {
    const exaltedOverride = overrides.exaltedsByName[weapon.name];
    if (!exaltedOverride) continue;
    const parentWf = warframeByName.get(exaltedOverride.parentWarframe);
    if (!parentWf) {
      throw new Error(
        `Exalted weapon "${weapon.name}" references unknown parent Warframe "${exaltedOverride.parentWarframe}"`,
      );
    }
    weapon.exaltedParentId = parentWf.id;
    weapon.exaltedStrengthMode = exaltedOverride.exaltedStrengthMode;
    parentWf.exaltedWeaponIds = parentWf.exaltedWeaponIds ?? [];
    if (!parentWf.exaltedWeaponIds.includes(weapon.id)) {
      parentWf.exaltedWeaponIds.push(weapon.id);
    }
  }

  // Populate variant-aware exclusiveWarframeIds / exclusiveWeaponIds on augment mods
  const modIncompatTagsByName = new Map<string, string[]>();
  const modsWiki = wiki.modules['Module:Mods/data'];
  if (modsWiki) {
    const parsedMods = parseLuaModule(modsWiki.content, modsWiki.title);
    const modTbl = isTable(parsedMods) && isTable(parsedMods.Mods) ? parsedMods.Mods : {};
    for (const [k, raw] of Object.entries(modTbl)) {
      if (!isTable(raw)) continue;
      const name = asString(raw.Name, k).trim().toLowerCase().replace(/\s+/g, ' ');
      const tags = asArray(raw.IncompatibilityTags).map((t) => asString(t)).filter(Boolean);
      if (name && tags.length > 0) {
        modIncompatTagsByName.set(name, tags);
      }
    }
  }
  const weaponCompatTagsByName = new Map<string, string[]>();
  for (const modTitle of ['Module:Weapons/data/primary', 'Module:Weapons/data/secondary', 'Module:Weapons/data/melee'] as const) {
    const wWiki = wiki.modules[modTitle];
    if (!wWiki) continue;
    const parsedW = parseLuaModule(wWiki.content, wWiki.title);
    if (!isTable(parsedW)) continue;
    for (const [k, raw] of Object.entries(parsedW)) {
      if (!isTable(raw)) continue;
      const name = asString(raw.Name, k).trim().toLowerCase().replace(/\s+/g, ' ');
      const tags = asArray(raw.CompatibilityTags).map((t) => asString(t)).filter(Boolean);
      if (name && tags.length > 0) {
        weaponCompatTagsByName.set(name, tags);
      }
    }
  }
  populateExclusiveAugmentIds(mods, warframes, weapons, {
    modIncompatTagsByName,
    weaponCompatTagsByName,
  });

  const version = `wf-${pe.indexHash.slice(0, 12)}`;
  const localeRu = buildLocaleRuStrings(
    {
      warframes,
      weapons,
      mods,
      arcanes,
      enStrings: localeEn,
      peEnWarframes: Array.from(pe.warframesByUnique.values()),
      peEnWeapons: Array.from(pe.weaponsByUnique.values()),
      peEnUpgrades: Array.from(pe.upgradesByUnique.values()),
    },
    peRu,
  );

  const manifest = emitBundle(
    {
      version,
      publicExportIndexHash: pe.indexHash,
      wikiRevisionNote: wiki.revisionNote,
      warframes,
      weapons,
      mods,
      arcanes,
      damage30: overrides.damage30,
      phase2Catalog: overrides.phase2Catalog,
      modularCatalog,
    },
    localeEn,
    { localeRu },
  );

  const elapsed = ((Date.now() - start) / 1000).toFixed(2);
  console.log(
    `[sync] Emitted bundle ${manifest.version} in ${elapsed}s: ` +
      `${manifest.counts.warframes} warframes, ` +
      `${manifest.counts.weapons} weapons, ` +
      `${manifest.counts.mods} mods, ` +
      `${manifest.counts.arcanes} arcanes, ` +
      `${Object.keys(localeRu).length} ru locale strings`,
  );
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, '/').endsWith('pipeline/sync.ts');

if (isCli) {
  const fresh = process.argv.includes('--fresh');
  const ruOnly = process.argv.includes('--ru-only');
  (ruOnly ? runSyncRuOnly({ fresh }) : runSync({ fresh })).catch((err) => {
    console.error('[sync] FAILED:', err);
    process.exit(1);
  });
}
