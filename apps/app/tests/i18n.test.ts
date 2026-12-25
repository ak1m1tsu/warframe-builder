import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleBundleSchema } from '@wf-builder/data';
import enSnapshot from '@wf-builder/data/snapshot/locales/en.json';
import ruSnapshot from '@wf-builder/data/snapshot/locales/ru.json';
import { enMessages } from '../src/i18n/en';
import { ruMessages } from '../src/i18n/ru';
import {
  LOCALE_STORAGE_KEY,
  getLocale,
  getLocalizedAbilityName,
  getLocalizedEnemyName,
  getLocalizedName,
  setLocale,
  subscribeLocale,
  t,
} from '../src/i18n';

function extractPlaceholders(text: string): string[] {
  const matches = text.match(/\{(\w+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

describe('i18n en / ru localization', () => {
  afterEach(() => {
    setLocale('en');
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(LOCALE_STORAGE_KEY);
    }
  });

  it('has exact key parity between en.ts and ru.ts', () => {
    const enKeys = Object.keys(enMessages).sort();
    const ruKeys = Object.keys(ruMessages).sort();
    expect(ruKeys).toEqual(enKeys);
  });

  it('preserves identical {placeholder} tokens and non-empty values for every key', () => {
    const mismatches: string[] = [];
    for (const key of Object.keys(enMessages) as Array<keyof typeof enMessages>) {
      const enVal = enMessages[key];
      const ruVal = ruMessages[key];
      if (!ruVal || ruVal.trim().length === 0) {
        mismatches.push(`${key}: empty Russian value`);
        continue;
      }
      const enTokens = extractPlaceholders(enVal);
      const ruTokens = extractPlaceholders(ruVal);
      if (enTokens.join(',') !== ruTokens.join(',')) {
        mismatches.push(
          `${key}: placeholder mismatch EN=[${enTokens.join(', ')}] RU=[${ruTokens.join(', ')}]`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('switches locale reactively, notifies subscribers, persists to localStorage, and updates html lang', () => {
    const listener = vi.fn();
    const unsub = subscribeLocale(listener);

    expect(getLocale()).toBe('en');
    expect(t('about.title')).toBe('About Warframe Builder');

    setLocale('ru');
    expect(getLocale()).toBe('ru');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(t('about.title')).toBe('О Warframe Builder');
    expect(t('toolbar.overCapacity', { amount: 4 })).toBe('Превышение вместимости на 4');
    if (typeof window !== 'undefined') {
      expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ru');
    }
    if (typeof document !== 'undefined') {
      expect(document.documentElement.lang).toBe('ru');
    }

    // Setting same locale does not re-notify
    setLocale('ru');
    expect(listener).toHaveBeenCalledTimes(1);

    // Fallback to key for unknown key
    expect(t('nonexistent.key')).toBe('nonexistent.key');

    unsub();
    setLocale('en');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('resolves localized entity, ability, and enemy preset names with English fallback', () => {
    const ruMap: Record<string, string> = {
      'item.ash.name': 'Эш',
      'ability.roar.name': 'Рёв',
    };
    expect(getLocalizedName({ name: 'Ash', i18nKey: 'item.ash.name' }, ruMap)).toBe('Эш');
    expect(getLocalizedName({ name: 'Unknown', i18nKey: 'item.missing.name' }, ruMap)).toBe('Unknown');
    expect(getLocalizedAbilityName({ id: 'roar', name: 'Roar' }, ruMap)).toBe('Рёв');
    expect(getLocalizedAbilityName({ id: 'other', name: 'Other' }, ruMap)).toBe('Other');

    setLocale('en');
    expect(getLocalizedEnemyName({ id: 'corrupted_heavy_gunner', name: 'Corrupted Heavy Gunner' })).toBe(
      'Corrupted Heavy Gunner',
    );
    setLocale('ru');
    expect(getLocalizedEnemyName({ id: 'corrupted_heavy_gunner', name: 'Corrupted Heavy Gunner' })).toBe(
      'Порабощённый тяжёлый пулемётчик',
    );
    expect(getLocalizedEnemyName({ id: 'custom_enemy', name: 'Custom Target' })).toBe(
      'Custom Target',
    );
  });

  it('validates official snapshot locales/ru.json against LocaleBundleSchema and en.json keys', () => {
    const enParsed = LocaleBundleSchema.parse(enSnapshot);
    const ruParsed = LocaleBundleSchema.parse(ruSnapshot);

    expect(ruParsed.locale).toBe('ru');
    expect(ruParsed.strings['item.ash.name']).toBe('Эш');
    expect(ruParsed.strings['mod.serration.name']).toBe('Зазубрины');
    expect(ruParsed.strings['mod.serration.desc']).toBe('+165% урона');
    expect(ruParsed.strings['mod.split-chamber.desc']).toBe('+90% мультивыстрел');
    expect(ruParsed.strings['arcane.arcane-energize.name']).toBe('Мистическая зарядка');
    expect(ruParsed.strings['ability.roar.name']).toBe('Рёв');

    // Every key in ru.json other than ability.*/mod.*.desc/arcane.*.desc must exist in en.json
    const orphanKeys = Object.keys(ruParsed.strings).filter(
      (k) =>
        !k.startsWith('ability.') &&
        !/^(mod|arcane)\..+\.desc$/.test(k) &&
        !(k in enParsed.strings),
    );
    expect(orphanKeys).toEqual([]);
  });
});
