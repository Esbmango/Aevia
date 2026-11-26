'use client';
import {useEffect, useSyncExternalStore} from 'react';
import {activateLocale, getLocale, getServerLocale, setLocale, subscribeLocale, tr, type Locale} from '@/lib/i18n';
import {cn} from '@/lib/utils';

/** Subscribes the calling component to the UI language; re-renders it when the language changes. */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getServerLocale);
}

/** Mount once per page: applies the device language preference after hydration. */
export function LocaleActivator() {
  useEffect(() => activateLocale(), []);
  return null;
}

/** Compact 中 / EN switch for the sidebar. */
export function LanguageSwitch({className}: {className?: string}) {
  const locale = useLocale();
  return (
    <div className={cn('language-switch', className)} role="group" aria-label={tr('界面语言')}>
      {(
        [
          ['zh-CN', '中', '中文'],
          ['en', 'EN', 'English']
        ] as const
      ).map(([value, short, name]) => (
        <button
          key={value}
          type="button"
          lang={value === 'en' ? 'en' : 'zh-CN'}
          aria-pressed={locale === value}
          aria-label={`${short} ${name}`}
          onClick={() => setLocale(value)}
        >
          {short}
        </button>
      ))}
    </div>
  );
}
