'use client';
import {LifeOverview, Momentum} from '@/components/aevia-system';
import {type View} from '../navigation';
import type {HomeScope} from '../types';

export function LifeView({state, date, go, add}: Pick<HomeScope, 'state' | 'date' | 'go' | 'add'>) {
  return (
    <>
      <LifeOverview state={state} today={date} onNavigate={v => go(v as View)} onAdd={add} />
      <Momentum state={state} today={date} />
    </>
  );
}
