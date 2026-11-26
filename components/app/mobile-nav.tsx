'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {primaryNav, lifeViews} from './navigation';
import {Plus} from 'lucide-react';
import type {HomeScope} from './types';

export function MobileNav({view, go, setQuick, loaded}: Pick<HomeScope, 'view' | 'go' | 'setQuick' | 'loaded'>) {
  useLocale();
  return (
    <nav className="mobile-nav" aria-label={tr('主导航')}>
      {primaryNav.map(([name, , Icon]) => (
        <button
          className={
            view === name ||
            (name === 'Life' && lifeViews.includes(view)) ||
            (name === 'Timeline' && ['Calendar', 'Time'].includes(view)) ||
            (name === 'Today' && view === 'To-Do')
              ? 'active'
              : ''
          }
          key={name}
          onClick={() => go(name)}
        >
          <Icon size={19} />
          {name}
        </button>
      ))}
      <button aria-label={tr('全局快速新增')} onClick={() => setQuick(true)} disabled={!loaded}>
        <Plus size={21} />
        {tr('新增')}
      </button>
    </nav>
  );
}
