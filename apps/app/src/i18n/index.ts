import { enMessages } from './en';

export type MessageParams = Record<string, string | number | undefined>;

export function t(key: string, params?: MessageParams): string {
  const template = enMessages[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const val = params[name];
    return val === undefined ? `{${name}}` : String(val);
  });
}

/**
 * Resolves a localized display name from the Public Export locale map
 * (locales/en.json), falling back cleanly to entity.name.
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
