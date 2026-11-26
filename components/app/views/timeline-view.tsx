'use client';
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
  return (
    <>
      <div className="timeline-intro">
        <p>过去的记录，今天的位置，下一步的方向。</p>
        <Button variant="ghost" onClick={() => go('Time')}>
          Focus & 时间周报 <ArrowUpRight size={16} />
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
