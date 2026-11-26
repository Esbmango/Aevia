// UI language for AETIVA: Chinese source text, English translation.
// The language is a device-only preference: it is never sent to the server and is not part of account data.
// Message keys are the Chinese source strings, so the Chinese UI renders exactly the source text and the
// English catalog (./en) is type-checked for completeness. Placeholders are {0}, {1}… or {name}.
// A key may end in a context suffix (`项目#section`) when one Chinese word needs different English in different
// places; the suffix is never shown in Chinese.
import {en} from './en';

export type Locale = 'zh-CN' | 'en';
export type MessageKey = keyof typeof en;
export type MessageParams = readonly (string | number)[] | Readonly<Record<string, string | number>>;

export const LOCALES: readonly Locale[] = ['zh-CN', 'en'];
export const DEFAULT_LOCALE: Locale = 'zh-CN';
export const LOCALE_STORAGE_KEY = 'aetiva-locale';
/** BCP 47 tag used for Intl formatting and the document language. */
export const LANGUAGE_TAG: Record<Locale, string> = {'zh-CN': 'zh-CN', en: 'en-US'};

export const isLocale = (value: unknown): value is Locale => value === 'zh-CN' || value === 'en';

/** Maps a browser language tag to a supported locale, or null when unsupported. */
export function matchLanguage(tag: string): Locale | null {
  const t = tag.trim().toLowerCase();
  if (t === 'zh' || t.startsWith('zh-')) return 'zh-CN';
  if (t === 'en' || t.startsWith('en-')) return 'en';
  return null;
}

/** Priority: saved preference → first supported system language → Chinese. Unsupported values fall through. */
export function resolveLocale(saved: string | null | undefined, languages: readonly string[] = []): Locale {
  if (isLocale(saved)) return saved;
  for (const tag of languages) {
    const match = matchLanguage(tag);
    if (match) return match;
  }
  return DEFAULT_LOCALE;
}

export function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = (params as Record<string, string | number>)[name];
    return value === undefined ? whole : String(value);
  });
}

const CONTEXT_SUFFIX = /#[a-z][a-z-]*$/;

export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  return interpolate(locale === 'en' ? en[key] : key.replace(CONTEXT_SUFFIX, ''), params);
}

// ---------------------------------------------------------------- device-local store
// Starts at the default locale on both server and client, and switches to the device preference only after
// hydration (activateLocale, called from an effect), so server and first client render always match.
let active: Locale = DEFAULT_LOCALE;
let activated = false;
const listeners = new Set<() => void>();

function apply(next: Locale) {
  if (typeof document !== 'undefined') document.documentElement.lang = LANGUAGE_TAG[next];
  if (next === active) return;
  active = next;
  listeners.forEach(listener => listener());
}

export const getLocale = (): Locale => active;
export const getServerLocale = (): Locale => DEFAULT_LOCALE;

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function readSavedLocale(): string | null {
  try {
    return localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Applies the device preference once, after hydration. */
export function activateLocale() {
  if (activated || typeof window === 'undefined') return;
  activated = true;
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  apply(resolveLocale(readSavedLocale(), languages));
}

/** User choice from the language switch: saved on this device only. */
export function setLocale(next: Locale) {
  activated = true;
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    // Storage unavailable: the choice still applies for this page.
  }
  apply(next);
}

/** Translate with the active locale. Components that call this subscribe with useLocale(). */
export function tr(key: MessageKey, params?: MessageParams): string {
  return translate(active, key, params);
}

/** Inline script for <head>: sets the document language before first paint (no React state involved). */
export const LOCALE_PREPAINT_SCRIPT = `(function(){try{var s=null;try{s=localStorage.getItem('${LOCALE_STORAGE_KEY}')}catch(e){}var l=s==='en'||s==='zh-CN'?s:null;if(!l){var n=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||''];for(var i=0;i<n.length&&!l;i++){var t=String(n[i]).toLowerCase();if(t==='zh'||t.indexOf('zh-')===0)l='zh-CN';else if(t==='en'||t.indexOf('en-')===0)l='en';}}document.documentElement.lang=l==='en'?'en-US':'zh-CN';}catch(e){}})();`;
