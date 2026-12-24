import type { ArchonShardColor, BuffGroup, DamageType, Mod } from '@wf-builder/data';
import { getLocale, getLocalizedName, t } from './index';

function slugifyKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getLocalizedRarity(rarity: string): string {
  const key = `rarity.${rarity.toLowerCase()}`;
  const out = t(key);
  return out === key ? rarity : out;
}

export function getLocalizedSubCategory(subCategory: string): string {
  const key = `subcat.${slugifyKey(subCategory)}`;
  const out = t(key);
  return out === key ? subCategory : out;
}

export function getLocalizedTriggerType(trigger: string): string {
  const key = `trigger.${trigger.trim().toLowerCase()}`;
  const out = t(key);
  return out === key ? trigger : out;
}

export function getLocalizedBuffGroup(group: BuffGroup): string {
  const key = `buffGroup.${group}`;
  const out = t(key);
  return out === key ? group : out;
}

export function getLocalizedBuffScope(scope: string): string {
  const key = `buffScope.${scope.toLowerCase()}`;
  const out = t(key);
  return out === key ? scope : out;
}

export function getLocalizedBuffLabel(buffId: string, fallback: string): string {
  const key = `buff.${buffId}.label`;
  const out = t(key);
  return out === key ? fallback : out;
}

export function getLocalizedBuffNote(buffId: string, fallback?: string): string | undefined {
  const key = `buff.${buffId}.note`;
  const out = t(key);
  return out === key ? fallback : out;
}

export function getLocalizedStatLabel(statKey: string, fallback?: string): string {
  const key = `stat.${statKey}`;
  const out = t(key);
  return out === key ? (fallback ?? statKey) : out;
}

export function getLocalizedShardColor(color: ArchonShardColor): string {
  const key = `shardColor.${color}`;
  const out = t(key);
  return out === key ? color : out;
}

export function getLocalizedSourceWarframe(name: string): string {
  const key = `wf.source.${slugifyKey(name)}`;
  const out = t(key);
  return out === key ? name : out;
}

export function getLocalizedDrScope(scope: string): string {
  const key = `drScope.${scope.toLowerCase()}`;
  const out = t(key);
  return out === key ? scope : out;
}

export function getLocalizedDrName(name: string): string {
  if (getLocale() !== 'ru') return name;
  switch (name) {
    case 'Tenno Armor':
      return 'Броня Тэнно';
    case 'Shield Innate DR':
      return 'Врождённое снижение щитов';
    case 'Adaptation (avg 75% uptime)':
      return 'Адаптация (средн. 75% времени)';
    case 'Mod / Arcane DR':
      return 'Снижение от модов / мистификаторов';
    default:
      return name;
  }
}

export function getLocalizedEnergyNote(note: string): string {
  if (getLocale() !== 'ru') return note;
  let m: RegExpExecArray | null;
  if ((m = /^Energy Siphon: (.+)$/.exec(note))) {
    return `Энергетический источник: ${m[1]}`;
  }
  if ((m = /^Energy Nexus: (.+)$/.exec(note))) {
    return `Энергетический узел: ${m[1]}`;
  }
  if ((m = /^Archon Stretch: (.+?) \(on Electricity hit\)$/.exec(note))) {
    return `Архонтовое Растяжение: ${m[1]} (при попадании Электричеством)`;
  }
  if ((m = /^Equilibrium: (.+?) health\/energy conversion$/.exec(note))) {
    return `Равновесие: конвертация здоровье/энергия ${m[1]}`;
  }
  if ((m = /^Amber Shard Energy Orb Bonus: (.+)$/.exec(note))) {
    return `Янтарный осколок (сферы энергии): ${m[1]}`;
  }
  if ((m = /^Amber Shard Health Orb Effectiveness: (.+)$/.exec(note))) {
    return `Янтарный осколок (сферы здоровья): ${m[1]}`;
  }
  if ((m = /^Amber Shard Starting Energy: (.+)$/.exec(note))) {
    return `Янтарный осколок (начальная энергия): ${m[1]}`;
  }
  if ((m = /^Violet Shard Equilibrium Conversion: (.+)$/.exec(note))) {
    return `Фиолетовый осколок (конвертация Равновесия): ${m[1]}`;
  }
  if ((m = /^Arcane Energize R(\d+): (.+)$/.exec(note))) {
    return `Мистическая зарядка Р${m[1]}: ${m[2]}`;
  }
  if ((m = /^Channeled drain: (.+?) avg \(25% floor\)$/.exec(note))) {
    return `Потоковый расход: ${m[1]} в средн. (минимум 25%)`;
  }
  return note;
}

const KNOWN_DAMAGE_TYPES = new Set<string>([
  'impact', 'puncture', 'slash', 'heat', 'cold', 'electricity', 'toxin',
  'blast', 'corrosive', 'gas', 'magnetic', 'radiation', 'viral',
  'void', 'tau', 'bind', 'marrow', 'rend', 'true',
]);

function localizeDamageOrCap(token: string): string {
  const lower = token.trim().toLowerCase();
  if (KNOWN_DAMAGE_TYPES.has(lower)) {
    return t(`dmg.${lower as DamageType}`);
  }
  return token.charAt(0).toUpperCase() + token.slice(1);
}

export function formatLocalizedElementSource(
  source: string,
  localeStrings?: Record<string, string>,
  modsByName?: Map<string, Mod>,
  arcaneNameMap?: Map<string, string>,
): string {
  const slotMatch = /^slot:(\d+):(.+)$/.exec(source);
  if (slotMatch) {
    const rawName = slotMatch[2]!;
    const mod = modsByName?.get(rawName.toLowerCase());
    const name = mod ? getLocalizedName(mod, localeStrings) : rawName;
    return t('stats.elemSource.slot', { slot: slotMatch[1], name });
  }
  if (source.startsWith('innate:')) {
    const label = source.slice('innate:'.length);
    return t('stats.elemSource.innate', { element: localizeDamageOrCap(label) });
  }
  if (source.startsWith('valence:')) {
    const label = source.slice('valence:'.length);
    return t('stats.elemSource.valence', { element: localizeDamageOrCap(label) });
  }
  if (source.startsWith('arcane:')) {
    const rawName = source.slice('arcane:'.length);
    const name = arcaneNameMap?.get(rawName.toLowerCase()) ?? rawName;
    return t('stats.elemSource.arcane', { name });
  }
  if (source.startsWith('tau_combine:')) {
    const body = source.slice('tau_combine:'.length);
    const arrowIdx = body.indexOf('->');
    const lhs = arrowIdx >= 0 ? body.slice(0, arrowIdx) : body;
    const rhs = arrowIdx >= 0 ? body.slice(arrowIdx + 2) : '';
    const parts = lhs.split('+').map(localizeDamageOrCap).join(' + ');
    return rhs ? `${parts} → ${localizeDamageOrCap(rhs)}` : parts;
  }
  if (source === 'buff:nourish') {
    return t('stats.elemSource.nourish');
  }
  if (source === 'set_bonus') {
    return t('stats.elemSource.setBonus');
  }
  if (source === 'incarnon_evolution') {
    return t('stats.elemSource.incarnon');
  }
  return source;
}

const SPLICE_RECIPE_RU: Record<string, string> = {
  gas: 'Газ',
  viral: 'Вирус',
  corrosive: 'Коррозия',
  magnetic: 'Магнит',
  blast: 'Взрыв',
  radiation: 'Радиация',
  'damage-orokin': 'Урон по Орокин (Порабощённым)',
  'damage-techrot': 'Урон по Техроту',
  'damage-scaldra': 'Урон по Скальдре',
  'weakpoint-damage': 'Урон по уязвимым точкам',
  'weakpoint-crit-chance': 'Шанс крита в уязвимую точку',
  'status-damage': 'Урон статуса',
  'ammo-efficiency': 'Эфф. боеприпасов',
  'reload-holstered': 'Перезарядка в кобуре',
  'heavy-attack-damage': 'Урон тяжёлой атаки',
  'heavy-windup': 'Скорость подготовки тяж. атаки',
  'parry-angle': 'Угол парирования',
  'slam-damage': 'Урон от удара по земле',
};

export function getLocalizedSpliceLabel(recipeId: string, fallback: string): string {
  if (getLocale() !== 'ru') return fallback;
  const hit = SPLICE_RECIPE_RU[recipeId];
  if (hit) return hit;
  // Soft fallback by matching English label keywords
  const lower = fallback.toLowerCase();
  if (lower.includes('orokin') || lower.includes('corrupted')) return 'Урон по Орокин (Порабощённым)';
  if (lower.includes('techrot')) return 'Урон по Техроту';
  if (lower.includes('scaldra')) return 'Урон по Скальдре';
  if (lower.includes('weakpoint') && lower.includes('crit')) return 'Шанс крита в уязвимую точку';
  if (lower.includes('weakpoint')) return 'Урон по уязвимым точкам';
  if (lower.includes('status damage')) return 'Урон статуса';
  if (lower.includes('ammo eff')) return 'Эфф. боеприпасов';
  if (lower.includes('holstered')) return 'Перезарядка в кобуре';
  if (lower.includes('heavy attack damage')) return 'Урон тяжёлой атаки';
  if (lower.includes('windup') || lower.includes('wind up')) return 'Скорость подготовки тяж. атаки';
  if (lower.includes('parry')) return 'Угол парирования';
  if (lower.includes('slam')) return 'Урон от удара по земле';
  if (KNOWN_DAMAGE_TYPES.has(lower)) return t(`dmg.${lower as DamageType}`);
  return fallback;
}
