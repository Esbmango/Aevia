'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {occurs} from '@/lib/life';
import {Empty} from './shared';
import type {HomeScope} from './types';

export function ScheduleList({
  forDay: d,
  events,
  actions,
  add
}: {forDay: string} & Pick<HomeScope, 'events' | 'actions' | 'add'>) {
  useLocale();
  const list = events.filter(e => occurs(e, d)).sort((a, b) => a.time.localeCompare(b.time));
  return list.length ? (
    list.map(e => (
      <div className="event-row" style={{borderLeftColor: e.color}} key={e.id}>
        <span>
          {e.time || tr('全天')}
          {e.endTime && ' – ' + e.endTime}
        </span>
        <div>
          <b>{e.title}</b>
          <p>
            {e.category}
            {e.notes && ' · ' + e.notes}
          </p>
        </div>
        {actions(e)}
      </div>
    ))
  ) : (
    <Empty text={tr('这一天没有安排。')} action={() => add('event', {date: d})} />
  );
}
