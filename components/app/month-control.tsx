'use client';
import {Button} from '@/components/ui/button';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {Input} from '@/components/ui/input';
import type {HomeScope} from './types';

export function MonthControl({
  shiftMonth,
  month,
  setMonth,
  date,
  setSelectedDay
}: Pick<HomeScope, 'shiftMonth' | 'month' | 'setMonth' | 'date' | 'setSelectedDay'>) {
  return (
    <div className="month-control">
      <Button variant="outline" size="icon" aria-label="上个月" onClick={() => shiftMonth(-1)}>
        <ChevronLeft size={18} />
      </Button>
      <Input
        aria-label="月份"
        type="month"
        value={month}
        onChange={e => {
          if (e.target.value) setMonth(e.target.value);
        }}
      />
      <Button variant="outline" size="icon" aria-label="下个月" onClick={() => shiftMonth(1)}>
        <ChevronRight size={18} />
      </Button>
      <Button
        variant="ghost"
        onClick={() => {
          setMonth(date.slice(0, 7));
          setSelectedDay(date);
        }}
      >
        今天
      </Button>
    </div>
  );
}
