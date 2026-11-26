'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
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
  useLocale();
  return (
    <div className="month-control">
      <Button variant="outline" size="icon" aria-label={tr('上个月')} onClick={() => shiftMonth(-1)}>
        <ChevronLeft size={18} />
      </Button>
      <Input
        aria-label={tr('月份')}
        type="month"
        value={month}
        onChange={e => {
          if (e.target.value) setMonth(e.target.value);
        }}
      />
      <Button variant="outline" size="icon" aria-label={tr('下个月')} onClick={() => shiftMonth(1)}>
        <ChevronRight size={18} />
      </Button>
      <Button
        variant="ghost"
        onClick={() => {
          setMonth(date.slice(0, 7));
          setSelectedDay(date);
        }}
      >
        {tr('今天')}
      </Button>
    </div>
  );
}
