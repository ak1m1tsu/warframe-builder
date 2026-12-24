/* global window, document */
(function () {
  try {
    var key = 'wf-builder-theme';
    var stored = window.localStorage.getItem(key);
    var prefersLight =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: light)').matches;
    var theme =
      stored === 'light' || stored === 'dark' ? stored : prefersLight ? 'light' : 'dark';
    var root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.dataset.theme = 'dark';
    } else {
      root.classList.remove('dark');
      root.dataset.theme = 'light';
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0b0e14' : '#f4f2ec');
    }
    var locale = window.localStorage.getItem('wf-builder-locale');
    if (locale === 'ru' || locale === 'en') {
      root.lang = locale;
      root.dataset.locale = locale;
    }
  } catch {
    document.documentElement.classList.add('dark');
    document.documentElement.dataset.theme = 'dark';
  }
})();
