import { useCallback, useEffect, useSyncExternalStore } from 'react';

export type Locale = 'en' | 'ru';

export const LOCALE_STORAGE_KEY = 'wf-builder-locale';

function readInitialLocale(): Locale {
  if (typeof window === 'undefined') {
    return 'en';
  }
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored === 'en' || stored === 'ru') {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

export function applyLocaleToDocument(locale: Locale): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.lang = locale;
  document.documentElement.dataset.locale = locale;
  document.title =
    locale === 'ru'
      ? 'Warframe Builder — Панель команд'
      : 'Warframe Builder — Command Rail';
}

let currentLocale: Locale = readInitialLocale();
const listeners = new Set<() => void>();

// Ensure <html lang> matches persisted locale on initial module load
applyLocaleToDocument(currentLocale);

export function getLocale(): Locale {
  return currentLocale;
}

export function setLocale(next: Locale): void {
  if (next !== 'en' && next !== 'ru') {
    return;
  }
  const changed = currentLocale !== next;
  currentLocale = next;
  applyLocaleToDocument(next);
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    }
  } catch {
    // Ignore storage access errors
  }
  if (changed) {
    for (const listener of listeners) {
      listener();
    }
  }
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLocale(): {
  locale: Locale;
  setLocale: (next: Locale) => void;
} {
  const locale = useSyncExternalStore(subscribeLocale, getLocale, (): Locale => 'en');

  useEffect(() => {
    applyLocaleToDocument(locale);
  }, [locale]);

  const updateLocale = useCallback((next: Locale) => {
    setLocale(next);
  }, []);

  return { locale, setLocale: updateLocale };
}
