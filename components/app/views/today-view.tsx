'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {Button} from '@/components/ui/button';
import {ArrowUpRight, Check, Undo2} from 'lucide-react';
import {AssistantHandoff} from '@/components/assistant-handoff';
import {QuickTask} from '@/components/quick-task';
import {TimeTracker} from '@/components/time-tracker';
import {money, Empty} from '../shared';
import {Select} from '@/components/life-editor';
import {LifeOverview, Momentum} from '@/components/aevia-system';
import {type View} from '../navigation';
import type {HomeScope} from '../types';

type ExitRow = NonNullable<HomeScope['completionExit']>;

/** Inserts the presentational exit row where the task sat. aria-hidden and inert: it is not a control. */
function withExitRow(rows: React.ReactNode[], exit: ExitRow | null, onEnd: (key: string) => void) {
  if (!exit) return rows;
  const next = [...rows];
  next.splice(
    Math.max(0, Math.min(exit.index, next.length)),
    0,
    <div
      key={'exit-' + exit.key}
      className="todo-row done completion-exit"
      aria-hidden="true"
      style={{'--exit-height': exit.height + 'px'} as React.CSSProperties}
      onAnimationEnd={event => {
        // Removed only once its own 600 ms animation has finished, so the visible feedback is never cut short.
        if (event.target === event.currentTarget && event.animationName === 'completion-exit') onEnd(exit.key);
      }}
    >
      <span className="task-complete-target">
        <span className="completion-exit-check">
          <Check size={13} strokeWidth={3} />
        </span>
      </span>
      <div>
        <h3>{exit.title}</h3>
      </div>
    </div>
  );
  return next;
}

export function TodayView({
  go,
  accountId,
  accountEpoch,
  busy,
  createTodayTask,
  load,
  todayTodos,
  recentTaskId,
  restart,
  todoRow,
  schedule,
  date,
  state,
  timerCommand,
  setSelectedDay,
  setMonth,
  todayEvents,
  transactions,
  summary,
  todayPoints,
  totalPoints,
  missions,
  day,
  selection,
  claim,
  setSelection,
  add,
  completionExit,
  endCompletionExit
}: Pick<
  HomeScope,
  | 'go'
  | 'accountId'
  | 'accountEpoch'
  | 'busy'
  | 'createTodayTask'
  | 'load'
  | 'todayTodos'
  | 'recentTaskId'
  | 'restart'
  | 'todoRow'
  | 'schedule'
  | 'date'
  | 'state'
  | 'timerCommand'
  | 'setSelectedDay'
  | 'setMonth'
  | 'todayEvents'
  | 'transactions'
  | 'summary'
  | 'todayPoints'
  | 'totalPoints'
  | 'missions'
  | 'day'
  | 'selection'
  | 'claim'
  | 'setSelection'
  | 'add'
  | 'completionExit'
  | 'endCompletionExit'
>) {
  useLocale();
  // The completed task's exit row: only once saved state confirms it is done and it has left the list.
  const exitRow =
    completionExit &&
    !todayTodos.some(t => t.id === completionExit.id) &&
    state.items.find(i => i.id === completionExit.id)?.done
      ? completionExit
      : null;
  return (
    <>
      <AssistantHandoff
        key={accountId + ':siri:' + accountEpoch}
        busy={busy}
        onCreate={createTodayTask}
        onRecheck={load}
      />
      <QuickTask
        key={accountId + ':quick:' + accountEpoch}
        accountId={accountId}
        accountEpoch={accountEpoch}
        busy={busy}
        onCreate={createTodayTask}
      />
      <div className="two-columns today-columns">
        <section className="panel">
          <div className="section-heading">
            <h2>{tr('今天的任务')}</h2>
            <Button variant="ghost" onClick={() => go('To-Do')}>
              {tr('全部')}
            </Button>
          </div>
          {todayTodos.length || exitRow ? (
            withExitRow(
              [...todayTodos]
                .sort(
                  (a, b) =>
                    Number(b.id === recentTaskId) - Number(a.id === recentTaskId) ||
                    Number(b.id === restart.hint?.taskId) - Number(a.id === restart.hint?.taskId)
                )
                .slice(0, 5)
                .map(todoRow),
              exitRow,
              endCompletionExit
            )
          ) : (
            <p className="today-empty">{tr('今天还没有待办。写下一个小任务，从这里开始。')}</p>
          )}
        </section>
        <section className="panel today-agenda">
          <div className="section-heading">
            <h2>{tr('今日安排')}</h2>
            <Button variant="ghost" onClick={() => go('Timeline')}>
              {tr('时间线')}
            </Button>
          </div>
          {schedule(date)}
        </section>
      </div>
      <details className="today-focus">
        <summary>{tr('活动计时 · 独立于任务执行')}</summary>
        <TimeTracker
          tracking={state.timeTracking}
          busy={busy}
          command={timerCommand}
          compact
          onOpen={() => go('Time')}
        />
      </details>
      <section className="today-signals" aria-label={tr('今日概览')}>
        <button onClick={() => go('To-Do')}>
          <span>{tr('待办')}</span>
          <strong>
            {todayTodos.length}
            <small>{tr(' 项')}</small>
          </strong>
        </button>
        <button
          onClick={() => {
            setSelectedDay(date);
            setMonth(date.slice(0, 7));
            go('Calendar');
          }}
        >
          <span>{tr('事件')}</span>
          <strong>
            {todayEvents.length}
            <small>{tr(' 项')}</small>
          </strong>
          <p>{todayEvents[0]?.title || tr('今天的日程留有空间')}</p>
        </button>
        <button onClick={() => go('Finance')}>
          <span>{tr('今日支出')}</span>
          <div className="daily-expenses">
            {(['USD', 'CNY'] as const).map(c => (
              <b key={c}>
                {money(
                  transactions
                    .filter(t => t.date === date && t.direction === 'expense' && t.currency === c)
                    .reduce((n, t) => n + t.amount, 0),
                  c
                )}
              </b>
            ))}
          </div>
        </button>
        <button onClick={() => go('Workout')}>
          <span>{tr('健身')}</span>
          <strong className="fitness-state">
            {state.items.some(i => i.kind === 'workout' && i.date === date && i.done)
              ? tr('已完成')
              : state.items.some(i => i.kind === 'workout' && i.date === date)
                ? tr('训练中')
                : tr('未记录')}
          </strong>
        </button>
      </section>
      <div className="reward-strip">
        <span>
          <Check size={16} />
          {summary.count} / {summary.total}
          {tr(' 每日行动')}
        </span>
        <span>
          {tr('今日奖励 ')}
          <b>{todayPoints.toFixed(1)} PT</b>
        </span>
        <span>
          {tr('累计积分 ')}
          <b>{totalPoints.toFixed(1)} PT</b>
        </span>
      </div>
      <div className="section-heading">
        <h2>{tr('每日任务')}</h2>
        <Button variant="ghost" onClick={() => go('Settings')}>
          {tr('管理任务')}
        </Button>
      </div>
      <div className="mission-grid">
        {missions.map((m, i) => {
          const c = day?.claims[m.id];
          return (
            <article className={'mission ' + (c ? 'cleared' : '')} key={m.id}>
              <div className="mission-meta">
                {tr('行动 ')}
                {String(i + 1).padStart(2, '0')}
                <span>{'★'.repeat(m.difficulty) + '☆'.repeat(5 - m.difficulty)}</span>
              </div>
              <h3>{m.title}</h3>
              {m.link && (
                <p className="linked-objective">
                  → {state.items.find(t => t.id === m.link)?.title ?? tr('关联已删除')}
                </p>
              )}
              <p>{m.standards[c?.level ?? selection[m.id] ?? 2]}</p>
              <details>
                <summary>{tr('标准与备注')}</summary>
                {m.standards.map((s, j) => (
                  <p key={j}>
                    {[tr('未完成'), tr('部分完成'), tr('完成'), 'Bonus'][j]} · {s}
                  </p>
                ))}
                <p>{m.notes}</p>
              </details>
              <div className="mission-actions">
                {c ? (
                  <>
                    <span>
                      <Check size={14} /> {[tr('未完成'), 'PARTIAL', 'COMPLETED', 'BONUS'][c.level]} +
                      {c.points.toFixed(1)}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={tr('撤销 ') + m.title}
                      disabled={busy}
                      onClick={() => claim(m, true)}
                    >
                      <Undo2 size={16} />
                    </Button>
                  </>
                ) : (
                  <>
                    <Select
                      value={String(selection[m.id] ?? 2)}
                      onChange={v => setSelection({...selection, [m.id]: Number(v)})}
                      options={[
                        ['0', tr('未完成 +0')],
                        ['1', tr('部分 +{0}', [m.partial])],
                        ['2', tr('完成 +{0}', [m.points])],
                        ['3', `Bonus +${m.bonus}`]
                      ]}
                    />
                    <Button className="claim" disabled={busy} onClick={() => claim(m)}>
                      {tr('记录 ')}
                      <ArrowUpRight size={14} />
                    </Button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {missions.length === 0 && <Empty text={tr('还没有启用的每日任务。')} action={() => add('mission')} />}
      <LifeOverview state={state} today={date} onNavigate={v => go(v as View)} onAdd={add} />
      <Momentum state={state} today={date} />
    </>
  );
}
