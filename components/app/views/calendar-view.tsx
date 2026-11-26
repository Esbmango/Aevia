'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {totals, occurs} from '@/lib/life';
import type {HomeScope} from '../types';

export function CalendarView({
  monthControl,
  month,
  state,
  events,
  todos,
  date,
  selectedDay,
  setSelectedDay,
  schedule,
  todoRow
}: Pick<
  HomeScope,
  | 'monthControl'
  | 'month'
  | 'state'
  | 'events'
  | 'todos'
  | 'date'
  | 'selectedDay'
  | 'setSelectedDay'
  | 'schedule'
  | 'todoRow'
>) {
  useLocale();
  return (
    <>
      {monthControl}
      <div className="calendar">
        <div className="calendar-grid week-header">
          {[tr('周日'), tr('周一'), tr('周二'), tr('周三'), tr('周四'), tr('周五'), tr('周六')].map(d => (
            <div key={d}>{d}</div>
          ))}
        </div>
        <div className="calendar-grid">
          {(() => {
            const first = new Date(month + '-01T12:00'),
              days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
            return [...Array(first.getDay())]
              .map((_, i) => <div className="day-cell blank" key={'b' + i} />)
              .concat(
                [...Array(days)].map((_, i) => {
                  const d = month + '-' + String(i + 1).padStart(2, '0'),
                    s = totals(state, d),
                    list = [...events.filter(e => occurs(e, d)), ...todos.filter(t => t.date === d)];
                  return (
                    <button
                      key={d}
                      className={'day-cell ' + (d === date ? 'is-today ' : '') + (d === selectedDay ? 'selected' : '')}
                      onClick={() => setSelectedDay(d)}
                    >
                      <b>{i + 1}</b>
                      {state.days[d] && (
                        <span className="day-score">
                          {s.count}/{s.total} · {s.points.toFixed(1)} PT
                        </span>
                      )}
                      {list.slice(0, 2).map(e => (
                        <span
                          className={'event-pill ' + (e.done ? 'done' : '')}
                          style={{borderLeftColor: e.color}}
                          key={e.id}
                        >
                          {e.category === 'Exam' ? 'EXAM · ' : ''}
                          {e.title}
                        </span>
                      ))}
                      {list.length > 2 && <small>+{list.length - 2} more</small>}
                    </button>
                  );
                })
              );
          })()}
        </div>
      </div>
      <section className="panel day-detail">
        <div className="section-heading">
          <h2>{selectedDay}</h2>
          <span>
            {totals(state, selectedDay).count}/{totals(state, selectedDay).total} DAILY ·{' '}
            {totals(state, selectedDay).points.toFixed(1)} PT
          </span>
        </div>
        {schedule(selectedDay)}
        {todos.filter(t => t.date === selectedDay).map(todoRow)}
        {state.days[selectedDay] && (
          <details>
            <summary>{tr('查看每日任务记录')}</summary>
            {state.days[selectedDay].missions.map(m => (
              <p className="history-line" key={m.id}>
                {m.title}
                <b>{state.days[selectedDay].claims[m.id]?.points ?? 0} PT</b>
              </p>
            ))}
          </details>
        )}
      </section>
    </>
  );
}
