import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SNAPSHOT_DIR } from '../src/pipeline/emit.js';
import { DEFAULT_OVERRIDES_DIR } from '../src/pipeline/merge-overrides.js';
import { parseLuaModule } from '../src/pipeline/parse-lua.js';
import { parseModDescription } from '../src/pipeline/parse-mod-effects.js';
import { validateSnapshot } from '../src/pipeline/validate.js';
import { OverrideMetaSchema } from '../src/schemas/common.js';
import type { Arcane } from '../src/schemas/arcane.js';
import type { Damage30Config } from '../src/schemas/combat.js';
import type { WarframeItem, WeaponItem } from '../src/schemas/item.js';
import type { Mod } from '../src/schemas/mod.js';
import { Phase2CatalogSchema, type Phase2Catalog } from '../src/schemas/phase2.js';
import { ModularCatalogSchema, type ModularCatalog } from '../src/schemas/phase3.js';

function readSnapshotJson<T>(relPath: string): T {
  const fullPath = join(DEFAULT_SNAPSHOT_DIR, relPath);
  expect(existsSync(fullPath), `Missing snapshot file ${fullPath}`).toBe(true);
  return JSON.parse(readFileSync(fullPath, 'utf8')) as T;
}

describe('@wf-builder/data snapshot & pipeline', () => {
  it('validates the entire snapshot against GameDataBundleSchema and SHA-256 hashes', () => {
    const manifest = validateSnapshot(DEFAULT_SNAPSHOT_DIR);
    expect(manifest.counts.warframes).toBeGreaterThan(100);
    expect(manifest.counts.weapons).toBeGreaterThan(500);
    expect(manifest.counts.mods).toBeGreaterThan(1000);
    expect(manifest.counts.arcanes).toBeGreaterThan(100);
  });

  it('includes valid _meta citations in every curated override file', () => {
    const files = [
      'damage30.json',
      'gunco.json',
      'incarnons.json',
      'mod-effects.json',
      'arcanes.json',
      'abilities.json',
      'exalteds.json',
      'archon-shards.json',
      'riven-stats.json',
      'stance-combos.json',
      'incompatibilities.json',
      'modular.json',
    ];
    for (const file of files) {
      const fullPath = join(DEFAULT_OVERRIDES_DIR, file);
      expect(existsSync(fullPath), `Missing override file ${file}`).toBe(true);
      const parsed = JSON.parse(readFileSync(fullPath, 'utf8')) as { _meta?: unknown };
      const meta = OverrideMetaSchema.parse(parsed._meta);
      expect(meta.source.length).toBeGreaterThan(0);
      expect(meta.verifiedPatch.length).toBeGreaterThan(0);
    }
  });

  it('contains canonical flagship weapons with real stats and GunCO metadata', () => {
    const weapons = readSnapshotJson<WeaponItem[]>('weapons.json');
    const byName = new Map(weapons.map((w) => [w.name, w]));

    const requiredWeapons = [
      'Braton Prime',
      'Nataruk',
      'Felarx',
      'Torid',
      'Kuva Bramma',
      'Laetum',
      'Nikana Prime',
    ];

    for (const name of requiredWeapons) {
      const w = byName.get(name);
      expect(w, `Expected weapon "${name}" in snapshot`).toBeDefined();
      expect(w!.attacks.length).toBeGreaterThan(0);
      expect(w!.gunCo.source.length).toBeGreaterThan(0);
    }

    expect(byName.get('Felarx')?.gunCo.directScaling).toBe('multiplicative');
    expect(byName.get('Laetum')?.gunCo.directScaling).toBe('multiplicative');
    expect(byName.get('Braton Prime')?.incarnon?.evolutions.length).toBeGreaterThan(0);
    expect(byName.get('Nikana Prime')?.category).toBe('melee');
  });

  it('contains core warframes', () => {
    const warframes = readSnapshotJson<WarframeItem[]>('warframes.json');
    const names = new Set(warframes.map((wf) => wf.name));
    expect(names.has('Excalibur')).toBe(true);
    expect(names.has('Saryn Prime')).toBe(true);
    expect(names.has('Wisp Prime')).toBe(true);
  });

  it('contains core mods with parsed or curated StatModifier[] effects', () => {
    const mods = readSnapshotJson<Mod[]>('mods.json');
    const byName = new Map(mods.map((m) => [m.name, m]));

    const serration = byName.get('Serration');
    expect(serration).toBeDefined();
    expect(serration!.effects.some((e) => e.stat === 'damage')).toBe(true);

    const galvApt = byName.get('Galvanized Aptitude');
    expect(galvApt).toBeDefined();
    expect(galvApt!.effects.some((e) => e.stat === 'directDamagePerStatus')).toBe(true);

    const co = byName.get('Condition Overload');
    expect(co).toBeDefined();
    expect(co!.effects.some((e) => e.stat === 'directDamagePerStatus')).toBe(true);

    const bloodRush = byName.get('Blood Rush');
    expect(bloodRush).toBeDefined();
    expect(bloodRush!.effects.some((e) => e.condition === 'combo_multiplier')).toBe(true);
  });

  it('contains key arcanes with curated effects', () => {
    const arcanes = readSnapshotJson<Arcane[]>('arcanes.json');
    const byName = new Map(arcanes.map((a) => [a.name, a]));

    const merciless = byName.get('Primary Merciless');
    expect(merciless).toBeDefined();
    expect(merciless!.effects.some((e) => e.stat === 'damage')).toBe(true);

    const flare = byName.get('Cascadia Flare');
    expect(flare).toBeDefined();
    expect(flare!.effects.some((e) => e.condition === 'arcane_stack')).toBe(true);
  });

  it('includes Damage 3.0 factions including murmur, scaldra, and techrot', () => {
    const damage30 = readSnapshotJson<Damage30Config>('damage30.json');
    expect(damage30.armorCap).toBe(2700);
    expect(damage30.maxArmorDr).toBe(0.9);
    expect(damage30.factions.murmur.multipliers.electricity).toBe(1.5);
    expect(damage30.factions.murmur.multipliers.radiation).toBe(1.5);
    expect(damage30.factions.scaldra.multipliers.corrosive).toBe(1.5);
    expect(damage30.factions.techrot.multipliers.gas).toBe(1.5);
    expect(damage30.factions.techrot.multipliers.magnetic).toBe(1.5);
  });

  it('parses Lua tables safely including nested tables, unary minus, and arrays', () => {
    const result = parseLuaModule(`
      local data = {
        Name = "Test",
        Neg = -2.5,
        Tags = { "Prime", "Rifle" },
        ["Custom Key"] = { Damage = 10 + 5 },
      }
      return data
    `);
    expect(result).toEqual({
      Name: 'Test',
      Neg: -2.5,
      Tags: ['Prime', 'Rifle'],
      'Custom Key': { Damage: 15 },
    });
  });

  it('parses mod description lines deterministically', () => {
    const mods = parseModDescription('+165% Damage\n+90% Heat', 10);
    expect(mods).toHaveLength(2);
    expect(mods[0]?.stat).toBe('damage');
    expect(mods[0]?.valuePerRank).toBeCloseTo(0.15, 4);
    expect(mods[1]?.stat).toBe('heat');

    const u45 = parseModDescription(
      '+90% <DT_SENTIENT_COLOR>Tau Damage\n+60% Bind Damage\n+60% Marrow Damage\n+60% Rend Damage\n+30% Void Damage\nx1.33 Damage to Sentients',
      5,
    );
    expect(u45.map((m) => m.stat)).toEqual([
      'tau',
      'bind',
      'marrow',
      'rend',
      'void',
      'factionSentient',
    ]);
    expect(u45[0]?.valuePerRank).toBeCloseTo(0.15, 4);
    expect(u45[5]?.operation).toBe('multiplicative');
    expect(u45[5]?.valuePerRank).toBeCloseTo(0.055, 4);
  });

  it('parses all 7 Sensate mods and both Kinbound mods in snapshot/mods.json', () => {
    const mods = readSnapshotJson<Mod[]>('mods.json');
    const byName = new Map(mods.map((m) => [m.name, m]));

    for (const name of [
      'Sensate Barrel',
      'Sensate Claws',
      'Sensate Edge',
      'Sensate Rounds',
      'Sensate Shell',
      'Sensate Shot',
      'Sensate Strike',
    ]) {
      const m = byName.get(name);
      expect(m, `Expected mod "${name}" in snapshot`).toBeDefined();
      expect(m!.effects.length).toBeGreaterThan(0);
      expect(m!.effects[0]?.stat).toBe('tau');
      expect(m!.effects[0]?.valuePerRank).toBeCloseTo(0.15, 4);
    }

    const kg = byName.get('Kinbound Gunslinger');
    expect(kg?.effects.find((e) => e.stat === 'fireRate')?.valuePerRank).toBeCloseTo(0.12, 4);
    const kgSentient = kg?.effects.find((e) => e.stat === 'factionSentient');
    expect(kgSentient?.operation).toBe('multiplicative');
    expect(kgSentient?.valuePerRank).toBeCloseTo(0.03, 4);

    const khs = byName.get('Kinbound Hornet Strike');
    expect(khs?.effects.find((e) => e.stat === 'damage')?.valuePerRank).toBeCloseTo(0.2, 4);
    const khsSentient = khs?.effects.find((e) => e.stat === 'factionSentient');
    expect(khsSentient?.operation).toBe('multiplicative');
    expect(khsSentient?.valuePerRank).toBeCloseTo(0.03, 4);
  });

  it('validates phase2-catalog.json with all 6 Archon Shards, Helminth abilities, and Riven stats', () => {
    const raw = readSnapshotJson<unknown>('phase2-catalog.json');
    const catalog: Phase2Catalog = Phase2CatalogSchema.parse(raw);

    const colors = new Set(catalog.archonShards.map((s) => s.color));
    expect(colors).toEqual(
      new Set(['crimson', 'amber', 'azure', 'topaz', 'emerald', 'violet']),
    );
    expect(catalog.archonShards).toHaveLength(27);

    const shardById = new Map(catalog.archonShards.map((s) => [s.id, s]));
    // Fixed stat mappings
    expect(shardById.get('amber-energy-orb-efficiency')?.stat).toBe('energyOrbEffectiveness');
    expect(shardById.get('topaz-blast-shield-regen')?.stat).toBe('blastShieldRegen');
    expect(shardById.get('topaz-radiation-ability-damage')?.stat).toBe('abilityDmgOnRadiation');
    expect(shardById.get('emerald-ability-damage-corrosive')?.stat).toBe('abilityDmgOnCorrosive');
    expect(shardById.get('emerald-toxin-status-damage')?.stat).toBe('toxinStatusDamage');
    expect(shardById.get('violet-equilibrium-conversion')?.stat).toBe('equilibriumConversion');

    // 6 newly added in-game buffs
    expect(shardById.get('amber-health-orb-efficiency')).toMatchObject({
      stat: 'healthOrbEffectiveness',
      normalValue: 1.0,
      tauforgedValue: 1.5,
      unit: 'percent',
    });
    expect(shardById.get('amber-starting-energy')).toMatchObject({
      stat: 'startingEnergy',
      normalValue: 0.3,
      tauforgedValue: 0.45,
      unit: 'percent',
    });
    expect(shardById.get('azure-health-regen')).toMatchObject({
      stat: 'healthRegen',
      normalValue: 5,
      tauforgedValue: 7.5,
      unit: 'flat',
    });
    expect(shardById.get('topaz-blast-health-per-kill')).toMatchObject({
      stat: 'blastHealthPerKill',
      normalValue: 1,
      tauforgedValue: 1.5,
      unit: 'flat',
      maxStacks: 300,
    });
    expect(shardById.get('topaz-secondary-crit-per-heat-kill')).toMatchObject({
      stat: 'secondaryCritPerHeatKill',
      normalValue: 0.01,
      tauforgedValue: 0.015,
      unit: 'percent',
      maxStacks: 50,
    });
    expect(shardById.get('emerald-toxin-health-regen')).toMatchObject({
      stat: 'toxinHealthRegen',
      normalValue: 2,
      tauforgedValue: 3,
      unit: 'flat',
    });
    expect(shardById.get('violet-electricity-ability-damage')).toMatchObject({
      stat: 'abilityDmgOnElectricity',
      normalValue: 0.1,
      tauforgedValue: 0.15,
      unit: 'percent',
    });

    const emeraldCorrosive = catalog.archonShards.find(
      (s) => s.stat === 'corrosiveMaxStacks',
    );
    expect(emeraldCorrosive?.normalValue).toBe(2);
    expect(emeraldCorrosive?.tauforgedValue).toBe(3);

    const helminthNames = new Set(catalog.helminthAbilities.map((a) => a.name));
    for (const name of [
      'Roar',
      'Nourish',
      'Eclipse',
      "Xata's Whisper",
      'Pillage',
      'Gloom',
      'Wrathful Advance',
      'Thermal Sunder',
      'Breach Surge',
    ]) {
      expect(helminthNames.has(name), `Expected Helminth ability "${name}"`).toBe(true);
    }

    const roar = catalog.helminthAbilities.find((a) => a.name === 'Roar');
    expect(roar?.diminished).toBe(true);
    expect(roar?.baseBuffValue).toBe(0.3);

    expect(catalog.warframeBuffs.rhino?.baseValue).toBe(0.5);
    expect(catalog.warframeBuffs.grendel?.baseValue).toBe(0.75);
    expect(catalog.warframeBuffs.mirage?.baseValue).toBe(2.0);
    expect(catalog.warframeBuffs.chroma?.baseValue).toBe(2.75);
    expect(catalog.warframeBuffs.xaku?.baseValue).toBe(0.26);
    expect(catalog.warframeBuffs.wisp?.baseValue).toBe(0.3);
    expect(catalog.warframeBuffs.harrow?.baseValue).toBe(0.5);

    expect(Object.keys(catalog.rivenBaseStats.categoryMultipliers).sort()).toEqual([
      'kitgun',
      'melee',
      'pistol',
      'rifle',
      'shotgun',
      'zaw',
    ]);
    expect(catalog.rivenBaseStats.comboMultipliers['2+0'].pos).toBe(0.99);
    expect(catalog.rivenBaseStats.comboMultipliers['2+1']).toEqual({
      pos: 1.2375,
      neg: -0.495,
    });
    expect(catalog.rivenBaseStats.comboMultipliers['3+0'].pos).toBe(0.75);
    expect(catalog.rivenBaseStats.comboMultipliers['3+1']).toEqual({
      pos: 0.9375,
      neg: -0.75,
    });
    expect(catalog.rivenBaseStats.rollVariance).toEqual({ min: 0.9, max: 1.1 });
  });

  it('links Exalted weapons with exaltedStrengthMode and parent Warframe IDs', () => {
    const weapons = readSnapshotJson<WeaponItem[]>('weapons.json');
    const warframes = readSnapshotJson<WarframeItem[]>('warframes.json');
    const wByName = new Map(weapons.map((w) => [w.name, w]));
    const wfByName = new Map(warframes.map((wf) => [wf.name, wf]));

    const exaltedBlade = wByName.get('Exalted Blade');
    expect(exaltedBlade?.category).toBe('exalted');
    expect(exaltedBlade?.exaltedStrengthMode).toBe('multiplicative');
    expect(exaltedBlade?.exaltedParentId).toBe(wfByName.get('Excalibur')?.id);
    expect(wfByName.get('Excalibur')?.exaltedWeaponIds).toContain(exaltedBlade?.id);

    const regulators = wByName.get('Regulators');
    expect(regulators?.category).toBe('exalted');
    expect(regulators?.exaltedStrengthMode).toBe('additive_regulators');
    expect(regulators?.exaltedParentId).toBe(wfByName.get('Mesa')?.id);
    expect(wfByName.get('Mesa')?.exaltedWeaponIds).toContain(regulators?.id);

    for (const name of [
      'Artemis Bow',
      'Desert Wind',
      'Iron Staff',
      'Valkyr Talons',
      'Balefire Charger',
      'Noctua',
      'Dex Pixia',
      'Diwata',
      'Shadow Claws',
    ]) {
      const w = wByName.get(name);
      expect(w, `Expected Exalted weapon "${name}"`).toBeDefined();
      expect(w!.category).toBe('exalted');
      expect(w!.exaltedParentId).toBeDefined();
    }
  });

  it('populates stanceCombos on the 8 major Stance mods', () => {
    const mods = readSnapshotJson<Mod[]>('mods.json');
    const byName = new Map(mods.map((m) => [m.name, m]));

    for (const name of [
      'Blind Justice',
      'Decisive Judgement',
      'Sovereign Outcast',
      'Tempo Royale',
      'Cleaving Whirlwind',
      'Wise Razor',
      'Twirling Spire',
      'Crimson Dervish',
    ]) {
      const m = byName.get(name);
      expect(m, `Expected stance mod "${name}"`).toBeDefined();
      expect(m!.isStance).toBe(true);
      expect(m!.stanceCombos?.length).toBeGreaterThan(0);
    }
  });

  it('validates modular.json with Kitgun Chambers/Grips/Loaders and Zaw Strikes/Grips/Links', () => {
    const manifest = validateSnapshot(DEFAULT_SNAPSHOT_DIR);
    expect(manifest.shards.modular).toBeDefined();

    const raw = readSnapshotJson<unknown>('modular.json');
    const catalog: ModularCatalog = ModularCatalogSchema.parse(raw);

    expect(catalog.kitgun.chambers.length).toBe(6);
    expect(catalog.kitgun.grips.length).toBe(10);
    expect(catalog.kitgun.loaders.length).toBe(20);
    expect(catalog.zaw.strikes.length).toBe(11);
    expect(catalog.zaw.grips.length).toBe(10);
    expect(catalog.zaw.links.length).toBe(16);

    const chamberNames = new Set(catalog.kitgun.chambers.map((p) => p.name));
    for (const name of ['Catchmoon', 'Gaze', 'Rattleguts', 'Sporelacer', 'Tombfinger', 'Vermisplicer']) {
      expect(chamberNames.has(name), `Expected Kitgun chamber "${name}"`).toBe(true);
    }
    const sporelacer = catalog.kitgun.chambers.find((p) => p.name === 'Sporelacer');
    expect(sporelacer?.critChance).toBe(0.21);
    expect(sporelacer?.critMultiplier).toBe(3);
    expect(sporelacer?.statusChance).toBe(0.21);
    expect(sporelacer?.disposition).toBe(1.2);

    const kgGripNames = new Set(catalog.kitgun.grips.map((p) => p.name));
    for (const name of ['Gibber', 'Haymaker', 'Lovetap', 'Ramble', 'Ulnaris', 'Brash', 'Palmaris', 'Shrewd', 'Steadyslam', 'Tremor']) {
      expect(kgGripNames.has(name), `Expected Kitgun grip "${name}"`).toBe(true);
    }
    expect(catalog.kitgun.grips.find((p) => p.name === 'Haymaker')?.category).toBe('secondary');
    expect(catalog.kitgun.grips.find((p) => p.name === 'Tremor')?.category).toBe('primary');

    const loaderNames = new Set(catalog.kitgun.loaders.map((p) => p.name));
    for (const name of ['Splat', 'Killstream', 'Bashrack', 'Bellows']) {
      expect(loaderNames.has(name), `Expected Kitgun loader "${name}"`).toBe(true);
    }
    const splat = catalog.kitgun.loaders.find((p) => p.name === 'Splat');
    expect(splat?.critChanceDelta).toBe(0.14);
    expect(splat?.critMultiplierDelta).toBe(0.3);
    expect(splat?.statusChanceDelta).toBe(-0.08);

    const strikeNames = new Set(catalog.zaw.strikes.map((p) => p.name));
    for (const name of [
      'Balla',
      'Cyath',
      'Dehtat',
      'Dokrahm',
      'Kronsh',
      'Mewan',
      'Ooltha',
      'Plague Keewar',
      'Plague Kripath',
      'Rabvee',
      'Sepfahn',
    ]) {
      expect(strikeNames.has(name), `Expected Zaw strike "${name}"`).toBe(true);
    }
    const dokrahm = catalog.zaw.strikes.find((p) => p.name === 'Dokrahm');
    expect(dokrahm?.oneHandedSubCategory).toBe('Scythe');
    expect(dokrahm?.twoHandedSubCategory).toBe('Heavy Blade');
    expect(dokrahm?.critChance).toBe(0.18);

    const zawGripNames = new Set(catalog.zaw.grips.map((p) => p.name));
    for (const name of ['Peye', 'Seekalla', 'Kwath', 'Jayap', 'Korb', 'Kroostra', 'Laka', 'Plague Akwin', 'Plague Bokwin', 'Shtung']) {
      expect(zawGripNames.has(name), `Expected Zaw grip "${name}"`).toBe(true);
    }
    const shtung = catalog.zaw.grips.find((p) => p.name === 'Shtung');
    expect(shtung?.isTwoHanded).toBe(true);
    expect(shtung?.damageDelta).toBe(28);
    expect(shtung?.attackSpeed).toBe(0.783);

    const linkNames = new Set(catalog.zaw.links.map((p) => p.name));
    for (const name of ['Ekwana II Jai', 'Ekwana II Ruhang', 'Vargeet II Jai', 'Vargeet II Ruhang']) {
      expect(linkNames.has(name), `Expected Zaw link "${name}"`).toBe(true);
    }
    const v2j = catalog.zaw.links.find((p) => p.name === 'Vargeet II Jai');
    expect(v2j?.critChanceDelta).toBe(0.14);
    expect(v2j?.statusChanceDelta).toBe(-0.08);
    expect(v2j?.damageDelta).toBe(-4);
    expect(v2j?.attackSpeedDelta).toBe(0.083);
  });

  it('populates variant-aware exclusiveWarframeIds and exclusiveWeaponIds on augment mods', () => {
    const mods = readSnapshotJson<Mod[]>('mods.json');
    const byName = new Map(mods.map((m) => [m.name, m]));

    // Warframe base-name augments match base + Prime variants
    expect(byName.get('Shock Trooper')?.exclusiveWarframeIds).toEqual(
      expect.arrayContaining(['volt', 'volt-prime']),
    );
    expect(byName.get('Venom Dose')?.exclusiveWarframeIds).toEqual(
      expect.arrayContaining(['saryn', 'saryn-prime']),
    );
    expect(byName.get('Chromatic Blade')?.exclusiveWarframeIds).toEqual(
      expect.arrayContaining(['excalibur', 'excalibur-prime', 'excalibur-umbra']),
    );

    // Specific variant Warframe augment matches ONLY that exact variant
    expect(byName.get("Warrior's Rest")?.exclusiveWarframeIds).toEqual(['excalibur-umbra']);

    // Weapon base-name augments match base + Kuva/Vandal variants
    expect(byName.get('Acid Shells')?.exclusiveWeaponIds).toEqual(
      expect.arrayContaining(['sobek', 'kuva-sobek']),
    );
    expect(byName.get('Clip Delegation')?.exclusiveWeaponIds).toEqual(
      expect.arrayContaining(['sobek', 'kuva-sobek']),
    );
    expect(byName.get('Shattering Justice')?.exclusiveWeaponIds).toEqual(
      expect.arrayContaining(['sobek', 'kuva-sobek']),
    );
    expect(byName.get('Entropy Burst')?.exclusiveWeaponIds).toEqual(
      expect.arrayContaining(['supra', 'supra-vandal']),
    );

    // Scattered Justice matches Hek and Kuva Hek, NOT Vaykor Hek (SYNDICATEMODBLOCKED)
    const scattered = byName.get('Scattered Justice');
    expect(scattered?.exclusiveWeaponIds).toEqual(expect.arrayContaining(['hek', 'kuva-hek']));
    expect(scattered?.exclusiveWeaponIds).not.toContain('vaykor-hek');

    // Variant-specific weapon augment matches ONLY Burston Prime
    const gilded = byName.get('Gilded Truth');
    expect(gilded?.exclusiveWeaponIds).toEqual(['burston-prime']);
    expect(gilded?.exclusiveWeaponIds).not.toContain('burston');

    // Generic mods must never get exclusive item IDs
    for (const name of ['Serration', 'Vitality', 'Hornet Strike', 'Pressure Point']) {
      const m = byName.get(name);
      expect(m, `Expected generic mod "${name}"`).toBeDefined();
      expect(m!.exclusiveWarframeIds).toBeUndefined();
      expect(m!.exclusiveWeaponIds).toBeUndefined();
    }
  });

  it('includes curated StatModifier[] effects on high-impact Warframe, Exalted, and weapon augments', () => {
    const mods = readSnapshotJson<Mod[]>('mods.json');
    const byName = new Map(mods.map((m) => [m.name, m]));

    // Elemental weapon-buff Warframe augments (rank 3: baseValue + valuePerRank * 3)
    const elementalBuffCases: Array<[string, string, number]> = [
      ['Shock Trooper', 'electricity', 1.0],
      ['Smite Infusion', 'radiation', 1.0],
      ['Freeze Force', 'cold', 1.0],
      ['Fireball Frenzy', 'heat', 1.0],
      ['Venom Dose', 'corrosive', 1.0],
      ['Thermal Transfer', 'blast', 0.75],
    ];
    for (const [name, stat, expectedMax] of elementalBuffCases) {
      const eff = byName.get(name)?.effects.find((e) => e.stat === stat);
      expect(eff, `Expected ${stat} effect on ${name}`).toBeDefined();
      expect(eff!.baseValue! + eff!.valuePerRank! * 3).toBeCloseTo(expectedMax, 4);
      expect(eff!.notes).toMatch(/buff registry/i);
    }

    // Notable Warframe / Exalted stat augments
    const bitingFrost = byName.get('Biting Frost')!;
    expect(bitingFrost.effects.find((e) => e.stat === 'critChance')?.valuePerRank).toBeCloseTo(0.5, 4);
    expect(bitingFrost.effects.find((e) => e.stat === 'critMultiplier')?.valuePerRank).toBeCloseTo(0.5, 4);

    const furiousJavelin = byName.get('Furious Javelin')!;
    expect(furiousJavelin.effects[0]?.stat).toBe('damage');
    expect(furiousJavelin.effects[0]!.baseValue! + furiousJavelin.effects[0]!.valuePerRank! * 3).toBeCloseTo(0.15, 4);

    const criticalSurge = byName.get('Critical Surge')!;
    expect(criticalSurge.effects[0]?.stat).toBe('critChance');
    expect(criticalSurge.effects[0]!.baseValue! + criticalSurge.effects[0]!.valuePerRank! * 3).toBeCloseTo(0.1, 4);

    const shadowHaze = byName.get('Shadow Haze')!;
    expect(shadowHaze.effects[0]?.stat).toBe('critChance');
    expect(shadowHaze.effects[0]!.baseValue! + shadowHaze.effects[0]!.valuePerRank! * 3).toBeCloseTo(0.5, 4);

    const chromaticBlade = byName.get('Chromatic Blade')!;
    expect(chromaticBlade.effects[0]?.stat).toBe('statusChance');
    expect(chromaticBlade.effects[0]!.baseValue! + chromaticBlade.effects[0]!.valuePerRank! * 3).toBeCloseTo(3.0, 4);

    const reactiveStorm = byName.get('Reactive Storm')!;
    expect(reactiveStorm.effects[0]?.stat).toBe('statusChance');
    expect(reactiveStorm.effects[0]!.baseValue! + reactiveStorm.effects[0]!.valuePerRank! * 3).toBeCloseTo(2.5, 4);

    const enraged = byName.get('Enraged')!;
    expect(enraged.effects.find((e) => e.stat === 'damage')?.valuePerRank).toBeCloseTo(0.875, 4);
    expect(enraged.effects.find((e) => e.stat === 'critChance')?.valuePerRank).toBeCloseTo(0.875, 4);

    // Clip Delegation: stacking maxStacks: 15 on both statusChance and multishot
    const clipDelegation = byName.get('Clip Delegation')!;
    const cdStatus = clipDelegation.effects.find((e) => e.stat === 'statusChance');
    const cdMulti = clipDelegation.effects.find((e) => e.stat === 'multishot');
    expect(cdStatus?.condition).toBe('on_reload');
    expect(cdStatus?.maxStacks).toBe(15);
    expect(cdStatus!.baseValue! + cdStatus!.valuePerRank! * 5).toBeCloseTo(0.15, 4);
    expect(cdMulti?.condition).toBe('on_reload');
    expect(cdMulti?.maxStacks).toBe(15);
    expect(cdMulti!.baseValue! + cdMulti!.valuePerRank! * 5).toBeCloseTo(0.15, 4);

    // Acid Shells: note-only override (zero value, does not pollute direct DPS)
    const acidShells = byName.get('Acid Shells')!;
    expect(acidShells.effects[0]?.operation).toBe('override');
    expect(acidShells.effects[0]?.baseValue).toBe(0);
    expect(acidShells.effects[0]?.valuePerRank).toBe(0);
    expect(acidShells.effects[0]?.notes).toMatch(/Corrosive/i);

    // Entropy Burst: flat +0.20 final status chance at rank 3
    const entropyBurst = byName.get('Entropy Burst')!;
    expect(entropyBurst.effects[0]?.stat).toBe('statusChance');
    expect(entropyBurst.effects[0]?.operation).toBe('flat');
    expect(entropyBurst.effects[0]!.baseValue! + entropyBurst.effects[0]!.valuePerRank! * 3).toBeCloseTo(0.2, 4);

    // Existing Syndicate weapon augments preserved
    expect(byName.get('Shattering Justice')?.effects[0]?.stat).toBe('statusChance');
    expect(byName.get('Shattering Justice')?.effects[0]?.valuePerRank).toBeCloseTo(0.225, 4);
    expect(byName.get('Scattered Justice')?.effects[0]?.stat).toBe('multishot');
    expect(byName.get('Scattered Justice')?.effects[0]?.valuePerRank).toBeCloseTo(0.5, 4);
    expect(byName.get('Gilded Truth')?.effects[0]?.stat).toBe('fireRate');
    expect(byName.get('Gilded Truth')?.effects[0]?.valuePerRank).toBeCloseTo(0.2, 4);
  });
});
