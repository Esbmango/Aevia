'use client';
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
  add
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
>) {
  return (
    <>
      <div className="today-position">
        <span className="life-line-dot" />
        <span>YOU ARE HERE</span>
        <p>看见现在，走向你选择的方向。</p>
        <Button variant="ghost" onClick={() => go('Timeline')}>
          展开时间线 <ArrowUpRight size={16} />
        </Button>
      </div>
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
            <h2>今天的任务</h2>
            <Button variant="ghost" onClick={() => go('To-Do')}>
              全部
            </Button>
          </div>
          {todayTodos.length ? (
            [...todayTodos]
              .sort(
                (a, b) =>
                  Number(b.id === recentTaskId) - Number(a.id === recentTaskId) ||
                  Number(b.id === restart.hint?.taskId) - Number(a.id === restart.hint?.taskId)
              )
              .slice(0, 5)
              .map(todoRow)
          ) : (
            <p className="today-empty">今天还没有待办。写下一个小任务，从这里开始。</p>
          )}
        </section>
        <section className="panel today-agenda">
          <div className="section-heading">
            <h2>今日安排</h2>
            <Button variant="ghost" onClick={() => go('Timeline')}>
              时间线
            </Button>
          </div>
          {schedule(date)}
        </section>
      </div>
      <details className="today-focus">
        <summary>活动计时 · 独立于任务执行</summary>
        <TimeTracker
          tracking={state.timeTracking}
          busy={busy}
          command={timerCommand}
          compact
          onOpen={() => go('Time')}
        />
      </details>
      <section className="today-signals" aria-label="今日概览">
        <button onClick={() => go('To-Do')}>
          <span>待办</span>
          <strong>
            {todayTodos.length}
            <small> 项</small>
          </strong>
          <p>今天与待安排</p>
        </button>
        <button
          onClick={() => {
            setSelectedDay(date);
            setMonth(date.slice(0, 7));
            go('Calendar');
          }}
        >
          <span>事件</span>
          <strong>
            {todayEvents.length}
            <small> 项</small>
          </strong>
          <p>{todayEvents[0]?.title || '今天的日程留有空间'}</p>
        </button>
        <button onClick={() => go('Finance')}>
          <span>今日支出</span>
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
          <p>各币种分别记录</p>
        </button>
        <button onClick={() => go('Workout')}>
          <span>健身</span>
          <strong className="fitness-state">
            {state.items.some(i => i.kind === 'workout' && i.date === date && i.done)
              ? '已完成'
              : state.items.some(i => i.kind === 'workout' && i.date === date)
                ? '训练中'
                : '未记录'}
          </strong>
          <p>按自己的节奏开始</p>
        </button>
      </section>
      <div className="reward-strip">
        <span>
          <Check size={16} />
          {summary.count} / {summary.total} 每日行动
        </span>
        <span>
          今日奖励 <b>{todayPoints.toFixed(1)} PT</b>
        </span>
        <span>
          累计积分 <b>{totalPoints.toFixed(1)} PT</b>
        </span>
      </div>
      <div className="section-heading">
        <h2>每日任务</h2>
        <Button variant="ghost" onClick={() => go('Settings')}>
          管理任务
        </Button>
      </div>
      <div className="mission-grid">
        {missions.map((m, i) => {
          const c = day?.claims[m.id];
          return (
            <article className={'mission ' + (c ? 'cleared' : '')} key={m.id}>
              <div className="mission-meta">
                行动 {String(i + 1).padStart(2, '0')}
                <span>{'★'.repeat(m.difficulty) + '☆'.repeat(5 - m.difficulty)}</span>
              </div>
              <h3>{m.title}</h3>
              {m.link && (
                <p className="linked-objective">→ {state.items.find(t => t.id === m.link)?.title ?? '关联已删除'}</p>
              )}
              <p>{m.standards[c?.level ?? selection[m.id] ?? 2]}</p>
              <details>
                <summary>标准与备注</summary>
                {m.standards.map((s, j) => (
                  <p key={j}>
                    {['未完成', '部分完成', '完成', 'Bonus'][j]} · {s}
                  </p>
                ))}
                <p>{m.notes}</p>
              </details>
              <div className="mission-actions">
                {c ? (
                  <>
                    <span>
                      <Check size={14} /> {['未完成', 'PARTIAL', 'COMPLETED', 'BONUS'][c.level]} +{c.points.toFixed(1)}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={'撤销 ' + m.title}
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
                        ['0', '未完成 +0'],
                        ['1', `部分 +${m.partial}`],
                        ['2', `完成 +${m.points}`],
                        ['3', `Bonus +${m.bonus}`]
                      ]}
                    />
                    <Button className="claim" disabled={busy} onClick={() => claim(m)}>
                      记录 <ArrowUpRight size={14} />
                    </Button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {missions.length === 0 && <Empty text="还没有启用的每日任务。" action={() => add('mission')} />}
      <LifeOverview state={state} today={date} onNavigate={v => go(v as View)} onAdd={add} />
      <Momentum state={state} today={date} />
    </>
  );
}
