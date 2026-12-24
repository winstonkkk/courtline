/*
 * public/theme-init.js - set data-theme and lang before React loads, so the
 * page never flashes the wrong theme.
 */
(function () {
  try {
    var pref = localStorage.getItem('courtline.theme') || 'system';
    var dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var lang = localStorage.getItem('courtline.lang');
    if (lang === 'zh') document.documentElement.setAttribute('lang', 'zh-HK');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
