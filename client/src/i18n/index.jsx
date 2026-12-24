/*
 * client/src/i18n/index.jsx
 * Extra feature: internationalisation. A small context provides t(key, vars)
 * for interface text plus helpers for data values that have well-known
 * translations (districts, regions, weekdays, activity categories).
 * The choice is remembered in localStorage and in the user's profile.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './en.js';
import zh from './zh.js';

const DICTS = { en, zh };
const STORAGE_KEY = 'courtline.lang';

function lookup(dict, key) {
  return key.split('.').reduce((node, part) => (node && node[part] !== undefined ? node[part] : undefined), dict);
}

function interpolate(text, vars) {
  return text.replace(/\{(\w+)\}/g, (match, name) => (vars && vars[name] !== undefined ? String(vars[name]) : match));
}

function initialLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    /* storage blocked */
  }
  return 'en';
}

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang === 'zh' ? 'zh-HK' : 'en');
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  const setLang = useCallback((next) => setLangState(next === 'zh' ? 'zh' : 'en'), []);

  const t = useCallback((key, vars) => {
    let value = lookup(DICTS[lang], key);
    if (value === undefined) value = lookup(en, key);
    if (value === undefined) return key;
    if (typeof value === 'function') return value(vars || {});
    if (typeof value === 'string') return interpolate(value, vars);
    return value;
  }, [lang]);

  const helpers = useMemo(() => {
    const pick = (group, value) => {
      if (lang !== 'zh' || value === null || value === undefined) return value;
      return (zh[group] && zh[group][value]) || value;
    };
    return {
      district: (d) => pick('districts', d),
      region: (r) => pick('regions', r),
      target: (g) => (g || '').split(',').map((part) => pick('targets', part.trim())).join(lang === 'zh' ? '、' : ', '),
      category: (c) => lookup(DICTS[lang], `categories.${c}`) || lookup(en, `categories.${c}`) || c,
      dayShort: (d) => lookup(DICTS[lang], `days.short.${d}`) || d,
      dayLong: (d) => lookup(DICTS[lang], `days.long.${d}`) || d,
      /** ['Tue','Thu'] -> "Tue and Thu" / "逢星期二、四" */
      dayList: (days) => {
        if (!days || days.length === 0 || days.length === 7) return lookup(DICTS[lang], 'event.everyDay');
        if (lang === 'zh') return `逢星期${days.map((d) => zh.days.short[d]).join('、')}`;
        const names = days.map((d) => en.days.short[d]);
        return names.length === 1 ? `Every ${en.days.long[days[0]]}` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
      },
      /** Server error -> translated message when we have one. */
      error: (err) => {
        if (!err) return '';
        const translated = err.code ? lookup(DICTS[lang], `errors.${err.code}`) : undefined;
        if (typeof translated === 'string' && (lang === 'zh' || !err.message)) return translated;
        return err.message || translated || lookup(DICTS[lang], 'errors.server_error');
      },
    };
  }, [lang]);

  const value = useMemo(() => ({ lang, setLang, t, ...helpers }), [lang, setLang, t, helpers]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
