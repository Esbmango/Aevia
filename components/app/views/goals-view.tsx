'use client';
import {ProgressMotion as Progress, AnimatedNumber} from '@/components/motion';
import {progressOf} from '@/lib/life-os';
import {ArrowUpRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {statusLabels, Empty} from '../shared';
import {Checkbox} from '@/components/ui/checkbox';
import type {HomeScope} from '../types';

export function GoalsView({
  state,
  view,
  actions,
  setEditor,
  add,
  busy,
  upsert,
  date
}: Pick<HomeScope, 'state' | 'view' | 'actions' | 'setEditor' | 'add' | 'busy' | 'upsert' | 'date'>) {
  return (
    <>
      <div className="toolbar">
        <p className="muted">
          {state.items.filter(i => i.kind === (view === 'Projects' ? 'project' : 'goal') && i.done).length} 个已完成 ·{' '}
          {state.items
            .filter(i => i.kind === (view === 'Projects' ? 'project' : 'goal') && i.done)
            .reduce((n, i) => n + i.points, 0)}{' '}
          奖励积分
        </p>
      </div>
      <div className="cards">
        {state.items
          .filter(i => i.kind === (view === 'Projects' ? 'project' : 'goal'))
          .map(g => (
            <article className="panel" key={g.id}>
              <div className="card-top">
                <span className="eyebrow">
                  {'★'.repeat(g.difficulty)} · {g.points} PT
                </span>
                {actions(g)}
              </div>
              <h2>{g.title}</h2>
              <p className="meta">
                {g.date} → {g.endDate || '无截止日期'}
              </p>
              <p className="note-text">{g.notes}</p>
              <Progress value={progressOf(state, g)} />
              <p className="meta">
                基础进度 {g.progress}% · 关联行动贡献{' '}
                {state.growth
                  .filter(x => x.targetId === g.id)
                  .reduce((n, x) => n + x.delta, 0)
                  .toFixed(1)}
                %
              </p>
              <details className="goal-links">
                <summary>关联行动 {state.items.filter(i => i.link === g.id).length} 项</summary>
                {state.items
                  .filter(i => i.link === g.id)
                  .map(i => (
                    <button key={i.id} onClick={() => setEditor(i)}>
                      {i.title} <ArrowUpRight size={13} />
                    </button>
                  ))}
                <Button variant="ghost" onClick={() => add('todo', {link: g.id})}>
                  ＋ 添加关联任务
                </Button>
                <Button variant="ghost" onClick={() => add('mission', {link: g.id})}>
                  ＋ 添加每日行动
                </Button>
              </details>
              <p className="meta">
                {g.done ? (
                  '已完成'
                ) : (
                  <>
                    <AnimatedNumber value={progressOf(state, g)} digits={1} />% · {statusLabels[g.status] || '进行中'}
                  </>
                )}
              </p>
              {g.subtasks.map((s, i) => (
                <label className="checklabel" key={i}>
                  <Checkbox
                    disabled={busy}
                    checked={s.done}
                    onCheckedChange={v => {
                      const subs = g.subtasks.map((x, j) => (j === i ? {...x, done: !!v} : x));
                      upsert({
                        ...g,
                        subtasks: subs,
                        progress: Math.round((subs.filter(x => x.done).length / subs.length) * 100)
                      });
                    }}
                  />
                  {s.title}
                </label>
              ))}
              <Button
                variant={g.done ? 'outline' : 'default'}
                disabled={busy}
                onClick={() =>
                  upsert({
                    ...g,
                    done: !g.done,
                    status: g.done ? 'in-progress' : 'completed',
                    progress: g.done ? 0 : 100,
                    completedAt: g.done ? '' : date
                  })
                }
              >
                {g.done ? '撤销完成' : `完成目标 · +${g.points} PT`}
              </Button>
            </article>
          ))}
      </div>
      {!state.items.some(i => i.kind === (view === 'Projects' ? 'project' : 'goal')) && (
        <Empty text="把想完成的事，写成一个目标或项目。" action={() => add(view === 'Projects' ? 'project' : 'goal')} />
      )}
    </>
  );
}
