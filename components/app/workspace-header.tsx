'use client';
import {Brand} from '@/components/brand';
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
  return (
    <>
      <header className="topline">
        <span className="topline-brand">
          <Brand />
        </span>
        <span>
          {busy ? '正在处理…' : loaded ? '已同步' : '正在连接'} · {totalPoints.toFixed(1)} PT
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
          <h1>{['Today', 'Timeline', 'Life'].includes(view) ? view : current[1]}</h1>
        </div>
        {view === 'Today' && (
          <Button variant="ghost" className="page-heading-action" onClick={() => go('Timeline')}>
            展开时间线 <ArrowUpRight size={16} />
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
            {['Today', 'Life'].includes(view) ? '快速新增' : view === 'Settings' ? '新增每日任务' : '新增'}
          </Button>
        )}
      </div>
      {lifeViews.includes(view) && (
        <nav className="life-module-nav" aria-label="Life 模块">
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
                {name === 'Life' ? 'Life' : label}
              </Button>
            ))}
        </nav>
      )}
      {['Calendar', 'Time', 'To-Do'].includes(view) && (
        <div className="toolbar">
          <Button variant="ghost" onClick={() => go(view === 'To-Do' ? 'Today' : 'Timeline')}>
            <ChevronLeft size={15} />
            返回{view === 'To-Do' ? ' Today' : ' Timeline'}
          </Button>
          <Button variant="outline" onClick={() => go('Time')}>
            Focus & 时间周报
          </Button>
          <Button variant="outline" onClick={() => go('Calendar')}>
            月历
          </Button>
          <Button variant="outline" onClick={() => go('To-Do')}>
            全部任务
          </Button>
        </div>
      )}
    </>
  );
}
