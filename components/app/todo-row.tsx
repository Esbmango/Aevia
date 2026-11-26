'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {Checkbox} from '@/components/ui/checkbox';
import {AdaptiveExecution} from '@/components/adaptive-execution';
import {TaskDecomposition} from '@/components/task-decomposition';
import {TaskGuidance} from '@/components/task-guidance';
import type {Item} from '@/lib/life';
import type {HomeScope} from './types';

export function TodoRow({
  task: t,
  date,
  busy,
  toggleTask,
  state,
  accountId,
  accountEpoch,
  restart,
  restoreNavigation,
  saveExecution,
  saveRecovery,
  executeTask,
  saveDecomposition,
  go,
  actions
}: {task: Item} & Pick<
  HomeScope,
  | 'date'
  | 'busy'
  | 'toggleTask'
  | 'state'
  | 'accountId'
  | 'accountEpoch'
  | 'restart'
  | 'restoreNavigation'
  | 'saveExecution'
  | 'saveRecovery'
  | 'executeTask'
  | 'saveDecomposition'
  | 'go'
  | 'actions'
>) {
  useLocale();
  const overdue =
    !t.done &&
    t.execution !== 'cancelled' &&
    !!t.date &&
    (t.date < date || (t.date === date && !!t.time && t.time < new Date().toTimeString().slice(0, 5)));
  return (
    <div className={'todo-row ' + (t.done ? 'done' : '')} data-task-id={t.id} data-execution={t.execution}>
      <label className="task-complete-target">
        <Checkbox
          aria-label={tr('完成 ') + t.title}
          checked={t.done}
          disabled={busy || t.execution === 'cancelled'}
          onCheckedChange={() => toggleTask(t)}
        />
      </label>
      <div>
        <h3>{t.title}</h3>
        <p className="meta">
          <span className={overdue ? 'danger' : ''}>
            {overdue ? tr('已逾期 · ') : ''}
            {t.date || tr('无截止日期')} {t.time}
          </span>
          {t.priority !== 'none' && (
            <span className={'priority ' + t.priority}>
              {({high: tr('高'), medium: tr('中'), low: tr('低')} as Record<string, string>)[t.priority]}
              {tr('优先级#badge')}
            </span>
          )}
          {t.category && <span>{t.category}</span>}
          {t.link && <span>→ {state.items.find(i => i.id === t.link)?.title ?? tr('关联已删除')}</span>}
          {t.repeat !== 'none' && <span>{tr('重复')}</span>}
        </p>
        <AdaptiveExecution
          key={accountId + ':execute:' + t.id}
          task={t}
          busy={busy}
          accountId={accountId}
          accountEpoch={accountEpoch}
          restartHint={restart.hint?.taskId === t.id ? restart.hint : null}
          restartSaving={restart.saving}
          restartUnavailable={restart.unavailable}
          onNavigation={restart.record}
          onRestoreNavigation={restoreNavigation}
          onDismissNavigation={restart.dismiss}
          onWrite={saveExecution}
          onComplete={toggleTask}
          onSaveRecovery={saveRecovery}
          onResume={expected => executeTask(expected, 'resume')}
        />
        {t.execution !== 'cancelled' && (
          <>
            {t.subtasks.length ? (
              <details className="task-plan-tools">
                <summary>{tr('调整拆解方案')}</summary>
                <TaskDecomposition
                  key={accountId + ':plan:' + t.id}
                  task={t}
                  busy={busy}
                  accountId={accountId}
                  accountEpoch={accountEpoch}
                  onSave={saveDecomposition}
                />
              </details>
            ) : (
              <TaskDecomposition
                key={accountId + ':plan:' + t.id}
                task={t}
                busy={busy}
                accountId={accountId}
                accountEpoch={accountEpoch}
                onSave={saveDecomposition}
              />
            )}
            <details className="task-guidance-tools">
              <summary>{tr('更多本地建议')}</summary>
              <TaskGuidance key={t.id + ':' + t.executionRevision} task={t} onPrivacy={() => go('Settings')} />
            </details>
          </>
        )}
      </div>
      {actions(t)}
    </div>
  );
}
