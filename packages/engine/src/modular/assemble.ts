import type { DamageMap, ModularPart, WeaponItem } from '@wf-builder/data';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Scales a DamageMap proportionally so its new sum equals `Math.max(0, total + delta)`,
 * preserving exact IPS / elemental damage ratios.
 */
function applyDamageDelta(
  baseDamage: DamageMap | undefined,
  delta: number,
): DamageMap {
  const entries = Object.entries(baseDamage ?? {}).filter(
    (entry): entry is [keyof DamageMap, number] =>
      typeof entry[1] === 'number' && entry[1] > 0,
  );
  if (entries.length === 0) {
    return delta > 0 ? { impact: Number(delta.toFixed(4)) } : {};
  }

  const baseTotal = entries.reduce((sum, [, val]) => sum + val, 0);
  if (baseTotal <= 0) {
    return delta > 0 ? { impact: Number(delta.toFixed(4)) } : {};
  }

  const targetTotal = Math.max(0, baseTotal + delta);
  const scale = targetTotal / baseTotal;
  const result: DamageMap = {};
  for (const [type, val] of entries) {
    const scaled = Number((val * scale).toFixed(4));
    if (scaled > 0) {
      result[type] = scaled;
    }
  }
  return result;
}

function roundStat(value: number, digits = 4): number {
  return Number(value.toFixed(digits));
}

/**
 * Assembles a modular Kitgun (Chamber + Grip + Loader) into a complete WeaponItem
 * that can be passed directly into `evaluateBuild(...)`.
 */
export function assembleKitgun(
  chamber: ModularPart,
  grip: ModularPart,
  loader: ModularPart,
  isGilded = true,
): WeaponItem {
  const category: 'primary' | 'secondary' =
    grip.category === 'primary' ? 'primary' : 'secondary';

  const gildBonus = isGilded ? 0.1 : 0;

  const damageDelta =
    (grip.damageDelta ?? 0) + (loader.damageDelta ?? 0);
  const damage = applyDamageDelta(chamber.damage, damageDelta);

  const baseFireRate = grip.fireRate ?? chamber.fireRate ?? 1;
  const fireRate = roundStat(
    Math.max(
      0.1,
      baseFireRate +
        (grip.fireRate !== undefined ? 0 : (grip.fireRateDelta ?? 0)) +
        (loader.fireRateDelta ?? 0),
    ),
  );

  const critChance = roundStat(
    Math.max(
      0,
      (chamber.critChance ?? 0) +
        (grip.critChanceDelta ?? 0) +
        (loader.critChanceDelta ?? 0) +
        gildBonus,
    ),
  );

  const critMultiplier = roundStat(
    Math.max(
      1,
      (chamber.critMultiplier ?? 2.0) +
        (grip.critMultiplierDelta ?? 0) +
        (loader.critMultiplierDelta ?? 0),
    ),
  );

  const statusChance = roundStat(
    Math.max(
      0,
      (chamber.statusChance ?? 0) +
        (grip.statusChanceDelta ?? 0) +
        (loader.statusChanceDelta ?? 0) +
        gildBonus,
    ),
  );

  const baseMag = loader.magazineSize ?? chamber.magazineSize ?? 20;
  const magazineSize = Math.max(
    1,
    Math.round(
      baseMag +
        (loader.magazineSize !== undefined ? 0 : (loader.magazineDelta ?? 0)) +
        (grip.magazineDelta ?? 0),
    ),
  );

  const baseReload = loader.reloadTime ?? chamber.reloadTime ?? 1.5;
  const reloadTime = roundStat(
    Math.max(
      0.1,
      baseReload +
        (loader.reloadTime !== undefined ? 0 : (loader.reloadTimeDelta ?? 0)) +
        (grip.reloadTimeDelta ?? 0),
    ),
  );

  const disposition =
    category === 'primary'
      ? (chamber.primaryDisposition ?? chamber.disposition)
      : (chamber.secondaryDisposition ?? chamber.disposition);

  const name = `${chamber.name} + ${grip.name} + ${loader.name}`;
  const id = `kitgun_${slugify(chamber.id)}_${slugify(grip.id)}_${slugify(loader.id)}${isGilded ? '_gilded' : ''}`;

  const polarities = [
    ...(chamber.polarities ?? []),
    ...(grip.polarities ?? []),
    ...(loader.polarities ?? []),
  ];

  return {
    id,
    uniqueName: `/Lotus/Weapons/Modular/Kitguns/${id}`,
    name,
    category,
    subCategory: category === 'primary' ? 'rifle' : 'pistol',
    masteryReq: 0,
    maxRank: 30,
    polarities,
    arcaneSlots: isGilded ? 1 : 0,
    i18nKey: `weapon.${id}`,
    disposition,
    rivenFamily: chamber.name,
    sourceRef: {},
    gunCo: {
      directScaling: 'additive',
      radialAffected: false,
      source: 'modular_kitgun_default',
    },
    attacks: [
      {
        id: 'normal',
        name: `${chamber.name} (${category === 'primary' ? 'Primary' : 'Secondary'})`,
        modeGroup: 'normal',
        damage,
        critChance,
        critMultiplier,
        statusChance,
        multishot: 1,
        fireRate,
        magazineSize,
        reloadTime,
        triggerType: chamber.triggerType ?? 'semi',
      },
    ],
    modularConfig: {
      kind: 'kitgun',
      validPartIds: {
        primary: [chamber.id],
        grip: [grip.id],
        loaderOrLink: [loader.id],
      },
    },
  };
}

/**
 * Assembles a modular Zaw (Strike + Grip + Link) into a complete Melee WeaponItem
 * that can be passed directly into `evaluateBuild(...)`.
 */
export function assembleZaw(
  strike: ModularPart,
  grip: ModularPart,
  link: ModularPart,
  isGilded = true,
): WeaponItem {
  const isTwoHanded = Boolean(grip.isTwoHanded);
  const subCategory = isTwoHanded
    ? (strike.twoHandedSubCategory ?? strike.subCategory ?? 'heavy_blade')
    : (strike.oneHandedSubCategory ?? strike.subCategory ?? 'sword');

  const gildCritStatusBonus = isGilded ? 0.1 : 0;
  const gildDamageBonus = isGilded ? 10 : 0;

  const damageDelta =
    (grip.damageDelta ?? 0) + (link.damageDelta ?? 0) + gildDamageBonus;
  const damage = applyDamageDelta(strike.damage, damageDelta);

  const attackSpeed = roundStat(
    Math.max(
      0.1,
      (strike.attackSpeed ?? 1) +
        (grip.attackSpeedDelta ?? 0) +
        (link.attackSpeedDelta ?? 0),
    ),
  );

  const critChance = roundStat(
    Math.max(
      0,
      (strike.critChance ?? 0) +
        (grip.critChanceDelta ?? 0) +
        (link.critChanceDelta ?? 0) +
        gildCritStatusBonus,
    ),
  );

  const critMultiplier = roundStat(
    Math.max(
      1,
      (strike.critMultiplier ?? 2.0) +
        (grip.critMultiplierDelta ?? 0) +
        (link.critMultiplierDelta ?? 0),
    ),
  );

  const statusChance = roundStat(
    Math.max(
      0,
      (strike.statusChance ?? 0) +
        (grip.statusChanceDelta ?? 0) +
        (link.statusChanceDelta ?? 0) +
        gildCritStatusBonus,
    ),
  );

  const range = roundStat(strike.range ?? (isTwoHanded ? 3.0 : 2.5));
  const followThrough = isTwoHanded ? 0.5 : 0.6;

  const name = `${strike.name} + ${grip.name} + ${link.name}`;
  const id = `zaw_${slugify(strike.id)}_${slugify(grip.id)}_${slugify(link.id)}${isGilded ? '_gilded' : ''}`;

  const polarities = [
    ...(strike.polarities ?? []),
    ...(grip.polarities ?? []),
    ...(link.polarities ?? []),
  ];

  return {
    id,
    uniqueName: `/Lotus/Weapons/Modular/Zaws/${id}`,
    name,
    category: 'melee',
    subCategory,
    masteryReq: 0,
    maxRank: 30,
    polarities,
    arcaneSlots: isGilded ? 1 : 0,
    i18nKey: `weapon.${id}`,
    disposition: strike.disposition,
    rivenFamily: strike.name,
    sourceRef: {},
    gunCo: {
      directScaling: 'none',
      radialAffected: false,
      source: 'melee',
    },
    attacks: [
      {
        id: 'normal',
        name: `${strike.name} (${subCategory})`,
        modeGroup: 'normal',
        damage,
        critChance,
        critMultiplier,
        statusChance,
        multishot: 1,
        fireRate: attackSpeed,
        triggerType: 'melee',
        melee: {
          range,
          followThrough,
          heavyDamageMultiplier: 5,
        },
      },
    ],
    modularConfig: {
      kind: 'zaw',
      validPartIds: {
        primary: [strike.id],
        grip: [grip.id],
        loaderOrLink: [link.id],
      },
    },
  };
}
