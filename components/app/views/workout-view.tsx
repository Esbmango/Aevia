'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {Button} from '@/components/ui/button';
import {Play, Trash2} from 'lucide-react';
import {Empty} from '../shared';
import {Checkbox} from '@/components/ui/checkbox';
import type {HomeScope} from '../types';

export function WorkoutView({
  state,
  actions,
  busy,
  startWorkout,
  add,
  setDeleting,
  upsert,
  date
}: Pick<HomeScope, 'state' | 'actions' | 'busy' | 'startWorkout' | 'add' | 'setDeleting' | 'upsert' | 'date'>) {
  useLocale();
  return (
    <>
      <div className="section-heading">
        <h2>{tr('训练计划')}</h2>
      </div>
      <div className="cards">
        {state.items
          .filter(i => i.kind === 'plan')
          .map(p => (
            <article className="panel" key={p.id}>
              <div className="card-top">
                <span className="eyebrow">{p.status || 'Strength'}</span>
                {actions(p)}
              </div>
              <h2>{p.title}</h2>
              {p.exercises.map((e, i) => (
                <p className="exercise-line" key={i}>
                  <b>{e.name}</b>
                  <span>
                    {p.status === 'Running' || p.status === 'Swimming'
                      ? `${e.minutes} min · ${e.distance} km`
                      : tr('{0} lb × {1} 次 × {2} 组', [e.weight, e.reps, e.sets])}
                  </span>
                </p>
              ))}
              <p className="note-text">{p.notes}</p>
              <Button disabled={busy || !p.exercises.length} onClick={() => startWorkout(p)}>
                <Play size={16} />
                {tr('开始训练')}
              </Button>
            </article>
          ))}
      </div>
      {!state.items.some(i => i.kind === 'plan') && (
        <Empty text={tr('创建你的训练计划，开始逐组记录。')} action={() => add('plan')} />
      )}
      <div className="section-heading">
        <h2>{tr('训练记录')}</h2>
      </div>
      {state.items
        .filter(i => i.kind === 'workout')
        .slice()
        .reverse()
        .map(w => (
          <article className="panel workout-log" key={w.id}>
            <div className="card-top">
              <div>
                <h2>{w.title}</h2>
                <p className="meta">
                  {w.date} · {w.done ? tr('已完成 · {0} 分钟', [w.duration]) : tr('训练中')}
                </p>
              </div>
              <Button variant="ghost" size="icon" aria-label={tr('删除 ') + w.title} onClick={() => setDeleting(w)}>
                <Trash2 size={16} />
              </Button>
            </div>
            {w.exercises.map((e, i) => (
              <div className="exercise-line" key={i}>
                <div>
                  <b>{e.name}</b>
                  <p className="meta">
                    {e.weight} lb · {e.reps}
                    {tr(' 次 · ')}
                    {e.minutes} min · {e.distance} km
                  </p>
                </div>
                <div className="set-checks">
                  {Array.from({length: e.sets}, (_, j) => (
                    <label key={j}>
                      <Checkbox
                        aria-label={tr('{0} 第 {1} 组', [e.name, j + 1])}
                        checked={e.checks[j] ?? false}
                        disabled={busy || w.done}
                        onCheckedChange={v =>
                          upsert({
                            ...w,
                            exercises: w.exercises.map((x, n) =>
                              n === i
                                ? {
                                    ...x,
                                    checks: Array.from({length: x.sets}, (_, k) =>
                                      k === j ? !!v : (x.checks[k] ?? false)
                                    )
                                  }
                                : x
                            )
                          })
                        }
                      />
                      {j + 1}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            {!w.done && (
              <Button
                disabled={busy || !w.exercises.every(e => e.checks.length === e.sets && e.checks.every(Boolean))}
                onClick={() =>
                  upsert({
                    ...w,
                    done: true,
                    completedAt: date,
                    duration: Math.max(1, Math.round((Date.now() - new Date(w.startedAt).getTime()) / 60000))
                  })
                }
              >
                {tr('完成本次训练')}
              </Button>
            )}
          </article>
        ))}
    </>
  );
}
