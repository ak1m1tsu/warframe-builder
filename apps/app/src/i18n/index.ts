import { enMessages, type MessageKey } from './en';
import { ruMessages } from './ru';
import {
  LOCALE_STORAGE_KEY,
  applyLocaleToDocument,
  getLocale,
  setLocale,
  subscribeLocale,
  useLocale,
  type Locale,
} from './useLocale';

export type { Locale, MessageKey };
export {
  LOCALE_STORAGE_KEY,
  applyLocaleToDocument,
  getLocale,
  setLocale,
  subscribeLocale,
  useLocale,
};

export type MessageParams = Record<string, string | number | undefined>;

const MESSAGES_BY_LOCALE: Record<Locale, Record<string, string>> = {
  en: enMessages,
  ru: ruMessages,
};

export function t(key: MessageKey | (string & {}), params?: MessageParams): string {
  const active = MESSAGES_BY_LOCALE[getLocale()] ?? enMessages;
  const template = active[key] ?? (enMessages as Record<string, string>)[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const val = params[name];
    return val === undefined ? `{${name}}` : String(val);
  });
}

/**
 * Resolves a localized display name from the Public Export locale map
 * (locales/en.json or merged locales/ru.json), falling back cleanly to entity.name.
 */
export function getLocalizedName(
  entity: { name: string; i18nKey?: string },
  localeStrings?: Record<string, string>,
): string {
  if (entity.i18nKey && localeStrings) {
    const localized = localeStrings[entity.i18nKey];
    if (localized && localized.trim().length > 0) {
      return localized;
    }
  }
  return entity.name;
}

/**
 * Resolves a localized enemy preset name via UI dictionary (`enemy.preset.<id>`),
 * falling back cleanly to enemy.name.
 */
export function getLocalizedEnemyName(enemy: { id?: string; name: string }): string {
  if (!enemy.id) return enemy.name;
  const key = `enemy.preset.${enemy.id}`;
  const translated = t(key);
  return translated === key ? enemy.name : translated;
}

/**
 * Resolves a localized Warframe ability name from localeStrings (`ability.<id>.name`),
 * falling back cleanly to ability.name.
 */
export function getLocalizedAbilityName(
  ability: { id: string; name: string },
  localeStrings?: Record<string, string>,
): string {
  return getLocalizedName(
    { name: ability.name, i18nKey: `ability.${ability.id}.name` },
    localeStrings,
  );
}

/**
 * Resolves a localized mod description from Public Export `locales/ru.json`
 * (`mod.<id>.desc`) when in Russian mode, falling back cleanly to `mod.rawDescription`.
 */
export function getLocalizedModDescription(
  mod: { id: string; rawDescription: string },
  localeStrings?: Record<string, string>,
): string {
  if (getLocale() === 'ru' && localeStrings) {
    const localized = localeStrings[`mod.${mod.id}.desc`];
    if (localized && localized.trim().length > 0) {
      return localized;
    }
  }
  return mod.rawDescription;
}
