'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {Brand} from '@/components/brand';
import {AnimatedNumber} from '@/components/motion';
import {Button} from '@/components/ui/button';
import {kindFor, lifeViews, nav} from './navigation';
import {Plus, ChevronLeft, ArrowUpRight} from 'lucide-react';
import type {HomeScope} from './types';

export function WorkspaceHeader({
  busy,
  loaded,
  totalPoints,
  view,
  date,
  current,
  setQuick,
  add,
  selectedDay,
  currency,
  go
}: Pick<
  HomeScope,
  | 'busy'
  | 'loaded'
  | 'totalPoints'
  | 'view'
  | 'date'
  | 'current'
  | 'setQuick'
  | 'add'
  | 'selectedDay'
  | 'currency'
  | 'go'
>) {
  useLocale();
  return (
    <>
      <header className="topline">
        <span className="topline-brand">
          <Brand />
        </span>
        <span>
          {busy ? tr('正在处理…') : loaded ? tr('已同步') : tr('正在连接')} ·{' '}
          <AnimatedNumber value={totalPoints} digits={1} /> PT
        </span>
      </header>
      <div className="page-heading" key={`heading-${view}`}>
        <div>
          <p className="eyebrow">
            <span className="now-dot" />
            {loaded
              ? new Date(date + 'T12:00')
                  .toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})
                  .toUpperCase()
              : 'LOCAL TIME'}
          </p>
          <h1>{['Today', 'Timeline', 'Life'].includes(view) ? view : tr(current[1])}</h1>
        </div>
        {view === 'Today' && (
          <Button variant="ghost" className="page-heading-action" onClick={() => go('Timeline')}>
            {tr('展开时间线 ')}
            <ArrowUpRight size={16} />
          </Button>
        )}
        {view !== 'Time' && view !== 'Today' && (
          <Button
            onClick={() =>
              ['Today', 'Life'].includes(view)
                ? setQuick(true)
                : add(
                    kindFor[view] ?? 'todo',
                    view === 'Calendar'
                      ? {date: selectedDay}
                      : view === 'Finance'
                        ? {currency: currency as 'USD' | 'CNY'}
                        : {}
                  )
            }
            disabled={!loaded}
          >
            <Plus size={16} />
            {['Today', 'Life'].includes(view) ? tr('快速新增') : view === 'Settings' ? tr('新增每日任务') : tr('新增')}
          </Button>
        )}
      </div>
      {lifeViews.includes(view) && (
        <nav className="life-module-nav" aria-label={tr('Life 模块')}>
          {nav
            .filter(n => lifeViews.includes(n[0]))
            .map(([name, label, Icon]) => (
              <Button
                variant={view === name ? 'secondary' : 'ghost'}
                aria-current={view === name ? 'page' : undefined}
                key={name}
                onClick={() => go(name)}
              >
                <Icon size={16} />
                {name === 'Life' ? 'Life' : tr(label)}
              </Button>
            ))}
        </nav>
      )}
      {['Calendar', 'Time', 'To-Do'].includes(view) && (
        <div className="toolbar">
          <Button variant="ghost" onClick={() => go(view === 'To-Do' ? 'Today' : 'Timeline')}>
            <ChevronLeft size={15} />
            {tr('返回')}
            {view === 'To-Do' ? ' Today' : ' Timeline'}
          </Button>
          <Button variant="outline" onClick={() => go('Time')}>
            {tr('Focus & 时间周报')}
          </Button>
          <Button variant="outline" onClick={() => go('Calendar')}>
            {tr('月历')}
          </Button>
          <Button variant="outline" onClick={() => go('To-Do')}>
            {tr('全部任务')}
          </Button>
        </div>
      )}
    </>
  );
}
