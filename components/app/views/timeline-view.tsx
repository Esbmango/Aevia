'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {Button} from '@/components/ui/button';
import {ArrowUpRight} from 'lucide-react';
import {Timeline} from '@/components/aevia-system';
import type {HomeScope} from '../types';

export function TimelineView({
  go,
  state,
  date,
  setEditor,
  add
}: Pick<HomeScope, 'go' | 'state' | 'date' | 'setEditor' | 'add'>) {
  useLocale();
  return (
    <>
      <div className="timeline-intro">
        <Button variant="ghost" className="ml-auto" onClick={() => go('Time')}>
          {tr('Focus & 时间周报 ')}
          <ArrowUpRight size={16} />
        </Button>
      </div>
      <Timeline
        state={state}
        today={date}
        onEdit={setEditor}
        onAdd={d => add('event', {date: d})}
        onCalendar={() => go('Calendar')}
      />
    </>
  );
}
