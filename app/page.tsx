'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {completeTask, reconcilePlan} from '@/lib/execution-loop';
import {BackupActions} from '@/components/backup-actions-context';
import {THEME_COLOR} from '@/lib/theme';
import {PageReveal, CompletionMotion} from '@/components/motion';
import {useRestartNavigation} from '@/components/use-restart-navigation';
import {validateRestartHint, type RestartHint} from '@/lib/restart-navigation';
import {assertEditorSave} from '@/lib/task-editor';
import {quickTaskStatus} from '@/lib/quick-task';
import {validExecutionUpdate} from '@/lib/adaptive-execution';
import type {Revision as PlanRevision} from '@/components/task-decomposition';
import {sameDecompositionTask, type Granularity, type DecompositionTrace} from '@/lib/task-decomposition';
import {TaskAccountBoundary, AccountLoadFeedback} from '@/components/task-account-boundary';
import {type TaskAccountSession} from '@/lib/task-session';
import {sameRecoveryRevision} from '@/lib/task-recovery';
import {BehaviorProvider, useBehavior} from '@/components/behavior-provider';
import {transitionTask} from '@/lib/behavior/lifecycle';
import {BootSequence, MottoDialog} from '@/components/aevia-system';
import {creditAction, completionMessage, isComplete} from '@/lib/life-os';
import {TimeTracker, ActiveTimer, TimerCommand} from '@/components/time-tracker';
import {useCallback, useContext, useEffect, useRef, useState} from 'react';
import {SidebarProvider} from '@/components/ui/sidebar';
import {Button} from '@/components/ui/button';
import {State, Item, initialState, itemSchema, todayKey, totals, occurs, completeTodo} from '@/lib/life';
import {Editor} from '@/components/life-editor';
import {TimelineView} from '@/components/app/views/timeline-view';
import {LifeView} from '@/components/app/views/life-view';
import {TodayView} from '@/components/app/views/today-view';
import {TodoListView} from '@/components/app/views/todo-list-view';
import {CalendarView} from '@/components/app/views/calendar-view';
import {GoalsView} from '@/components/app/views/goals-view';
import {ReadingView} from '@/components/app/views/reading-view';
import {WorkoutView} from '@/components/app/views/workout-view';
import {FinanceView} from '@/components/app/views/finance-view';
import {NotesView} from '@/components/app/views/notes-view';
import {SettingsView} from '@/components/app/views/settings-view';
import {MobileNav} from '@/components/app/mobile-nav';
import {QuickAddDialog} from '@/components/app/quick-add-dialog';
import {DeleteDialog} from '@/components/app/delete-dialog';
import {WorkspaceHeader} from '@/components/app/workspace-header';
import {MonthControl} from '@/components/app/month-control';
import {ItemActions} from '@/components/app/item-actions';
import {TodoRow} from '@/components/app/todo-row';
import {ScheduleList} from '@/components/app/schedule-list';
import {AppSidebar} from '@/components/app/app-sidebar';
import {nav, type View} from '@/components/app/navigation';
type CompletionExit = {key: string; id: string; title: string; index: number; height: number};
/** Reads the row's place in Today's list before saving (no render). Null when motion is reduced or the row isn't there. */
function captureCompletionExit(task: Item): CompletionExit | null {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const row = document.querySelector<HTMLElement>(
    `.today-columns > .panel:first-child .todo-row[data-task-id="${CSS.escape(task.id)}"]`
  );
  if (!row?.parentElement) return null;
  const rows = [...row.parentElement.querySelectorAll<HTMLElement>(':scope > .todo-row')];
  return {
    key: task.id + ':' + Date.now(),
    id: task.id,
    title: task.title,
    index: rows.indexOf(row),
    height: row.getBoundingClientRect().height
  };
}
export default function Home({
  transport,
  signInHref,
  startupAnimation = true,
  syncNotice,
  startupManaged = false,
  onLoadStatusChange
}: {
  transport?: typeof fetch;
  signInHref?: string;
  startupAnimation?: boolean;
  syncNotice?: React.ReactNode;
  startupManaged?: boolean;
  onLoadStatusChange?: (pending: boolean, failed: boolean) => void;
} = {}) {
  return (
    <TaskAccountBoundary
      transport={transport}
      signInHref={signInHref}
      startupManaged={startupManaged}
      onLoadStatusChange={onLoadStatusChange}
    >
      {(session, accountEpoch) => (
        <BehaviorProvider key={accountEpoch} transport={transport}>
          <HomeContent
            session={session}
            accountEpoch={accountEpoch}
            startupAnimation={startupAnimation}
            syncNotice={syncNotice}
          />
        </BehaviorProvider>
      )}
    </TaskAccountBoundary>
  );
}
function HomeContent({
  session,
  accountEpoch,
  startupAnimation,
  syncNotice
}: {
  session: TaskAccountSession;
  accountEpoch: number;
  startupAnimation: boolean;
  syncNotice?: React.ReactNode;
}) {
  useLocale();
  const backupActions = useContext(BackupActions);
  const behavior = useBehavior();
  const reportAccountLoad = useContext(AccountLoadFeedback);
  const [accountId, setAccountId] = useState('');
  const [state, setState] = useState<State>(initialState);
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [auth, setAuth] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [view, setView] = useState<View>('Today');
  const [date, setDate] = useState(todayKey);
  const [month, setMonth] = useState(todayKey().slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(todayKey);
  const [editor, setEditor] = useState<Partial<Item> | null>(null);
  const [quick, setQuick] = useState(false);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [selection, setSelection] = useState<Record<string, number>>({});
  const [budget, setBudget] = useState('');
  const [settingsDraft, setSettingsDraft] = useState<State['settings'] | null>(null);
  const restart = useRestartNavigation({accountId, accountEpoch, loaded, items: state.items});
  const [recentTaskId, setRecentTaskId] = useState<string | null>(null);
  // Presentational only: where a task being completed sat in Today's list. Rendered as a 600 ms exit row
  // only once the saved state confirms completion; a failed save never renders it.
  const [completionExit, setCompletionExit] = useState<CompletionExit | null>(null);
  const endCompletionExit = useCallback(
    (key: string) => setCompletionExit(current => (current?.key === key ? null : current)),
    []
  );
  useEffect(() => {
    if (!recentTaskId) return;
    const frame = requestAnimationFrame(() => document.getElementById('task-start-' + recentTaskId)?.focus());
    return () => cancelAnimationFrame(frame);
  }, [recentTaskId]);
  const [mottoOpen, setMottoOpen] = useState(false);
  const snapshotAttempt = useRef('');
  const load = useCallback(async () => {
    snapshotAttempt.current = '';
    setError('');
    reportAccountLoad(accountEpoch, false);
    try {
      const data = await session.read(accountEpoch);
      if (!session.canUse(data.accountId, accountEpoch)) return;
      setState(data.state);
      setAccountId(data.accountId);
      setRevision(data.revision);
      setSettingsDraft(data.state.settings);
      setLoaded(true);
      setAuth(false);
      return data;
    } catch (e) {
      if (session.sameScope(accountEpoch)) {
        setError(e instanceof Error ? e.message : tr('读取失败'));
        reportAccountLoad(accountEpoch, true);
      }
    }
  }, [session, accountEpoch, reportAccountLoad]);
  useEffect(() => {
    const start = setTimeout(() => void load(), 0);
    const timer = setInterval(() => setDate(todayKey()), 15000);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
    };
  }, [load]);
  useEffect(() => {
    if (!loaded) return;
    const theme = state.settings;
    document.documentElement.dataset.theme = theme.theme;
    document.documentElement.classList.toggle('dark', theme.theme === 'dark');
    document.documentElement.style.colorScheme = theme.theme;
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach(meta => meta.setAttribute('content', THEME_COLOR[theme.theme]));
    document.documentElement.style.setProperty('--module-accent', theme.accent);
    try {
      localStorage.setItem('aevia-appearance', JSON.stringify({theme: theme.theme, accent: theme.accent}));
    } catch {}
  }, [loaded, state.settings]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(id);
  }, [toast]);
  const save = useCallback(
    async (
      next: State,
      message = tr('已保存'),
      planChange?: {taskId: string; id: string; granularity: Granularity; policyVersion?: DecompositionTrace['version']}
    ) => {
      const lease = session.lease(accountId, accountEpoch);
      if (lock.current || !loaded || !lease) return false;
      lock.current = true;
      setBusy(true);
      setError('');
      try {
        const ticket = await behavior.capture(accountId);
        for (const item of next.items) {
          const before = state.items.find(old => old.id === item.id);
          if (item.kind !== 'todo' || !before || before.done === item.done) continue;
          if (before.execution === 'cancelled') throw Error(tr('已取消的任务不能标记为完成。'));
          if (
            item.done &&
            (!item.executionClock ||
              item.executionClock.activeSessionId ||
              item.executionRevision === before.executionRevision)
          ) {
            const closed = completeTask(before, item.completedAt || date);
            item.execution = closed.execution;
            item.executionClock = closed.executionClock;
          }
          item.executionRevision = Math.max(item.executionRevision, before.executionRevision + 1);
          if (!item.done) {
            item.execution = 'ready';
            if (item.executionCycle === before.executionCycle) item.executionCycle = crypto.randomUUID();
            delete item.executionClock;
          }
        }
        const data = await session.write('/api/state', {state: next, revision, accountId}, lease);
        if (!session.live(lease)) return false;
        setState(data.state);
        setRevision(data.revision);
        for (const item of data.state.items) {
          if (!ticket) break;
          if (!session.live(lease)) return false;
          const prior = state.items.find(old => old.id === item.id);
          if (
            item.kind === 'todo' &&
            (!prior || prior.executionRevision !== item.executionRevision || prior.done !== item.done)
          )
            await behavior.record(
              {
                userId: data.accountId,
                timestamp: new Date().toISOString(),
                before: prior,
                after: item,
                ...(planChange?.taskId === item.id
                  ? {
                      planChange: {
                        id: planChange.id,
                        granularity: planChange.granularity,
                        policyVersion: planChange.policyVersion
                      }
                    }
                  : {})
              },
              ticket,
              data.revision
            );
        }
        if (!session.live(lease)) return false;
        if (message) setToast(message);
        return true;
      } catch (e) {
        if (session.sameScope(accountEpoch)) setError(e instanceof Error ? e.message : tr('保存失败'));
        return false;
      } finally {
        setBusy(false);
        lock.current = false;
      }
    },
    [loaded, revision, accountId, state, behavior, session, accountEpoch, date]
  );
  useEffect(() => {
    if (!loaded || state.days[date] || busy || snapshotAttempt.current === date) return;
    const id = setTimeout(() => {
      snapshotAttempt.current = date;
      const next = structuredClone(state);
      next.days[date] = {missions: next.items.filter(i => i.kind === 'mission' && i.enabled), claims: {}};
      void save(next, '');
    }, 0);
    return () => clearTimeout(id);
  }, [loaded, date, busy, state, save]);
  async function timerCommand(command: TimerCommand) {
    const lease = session.lease(accountId, accountEpoch);
    if (lock.current || !loaded || !lease) return false;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const data = await session.write('/api/timer', {...command, revision, accountId}, lease);
      if (!session.live(lease)) return false;
      setState(data.state);
      setRevision(data.revision);
      setToast(
        command.action === 'start' ? tr('计时已开始') : command.action === 'stop' ? tr('计时已保存') : tr('活动已保存')
      );
      return true;
    } catch (e) {
      if (session.sameScope(accountEpoch)) setError(e instanceof Error ? e.message : tr('计时保存失败'));
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function upsert(item: Item) {
    const next = structuredClone(state);
    const i = next.items.findIndex(x => x.id === item.id);
    if (i < 0) next.items.push(item);
    else next.items[i] = item;
    if (item.kind === 'mission' && next.days[date]) {
      const day = next.days[date];
      if (item.enabled && !day.missions.some(m => m.id === item.id)) day.missions.push(item);
      else if (!item.enabled) day.missions = day.missions.filter(m => m.id !== item.id);
      else day.missions = day.missions.map(m => (m.id === item.id ? item : m));
      if (!item.enabled) {
        delete day.claims[item.id];
        next.growth = next.growth.filter(g => g.id !== 'mission:' + date + ':' + item.id);
      }
    }
    const before = state.items.find(x => x.id === item.id);
    const completed = isComplete(item);
    let updated = next;
    if (
      ['todo', 'book', 'workout', 'goal', 'project'].includes(item.kind) &&
      completed !== !!(before && isComplete(before))
    ) {
      if (completed) {
        item.completedAt = date;
        const ix = updated.items.findIndex(x => x.id === item.id);
        updated.items[ix] = {...item, completedAt: date};
      }
      updated = creditAction(updated, item, 'item:' + item.id, date, completed);
    }
    return save(
      updated,
      completed && !isComplete(before ?? itemSchema.parse({id: 'new', kind: item.kind, title: 'new'}))
        ? completionMessage(state, updated, item) + (item.points ? ` · +${item.points} PT` : '')
        : tr('已保存')
    );
  }
  async function saveEditor(item: Item) {
    if (lock.current || !editor) return false;
    try {
      assertEditorSave(state, editor, item);
      const previous = state.items.find(t => t.id === item.id);
      if (previous && JSON.stringify(item.subtasks) !== JSON.stringify(previous.subtasks))
        item = reconcilePlan({...item, executionRevision: previous.executionRevision + 1});
      return await upsert(item);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('编辑未保存，草稿保留。'));
      return false;
    }
  }
  /** Navigation switches immediately; the new view's entrance is a CSS fade that never blocks input. */
  function go(next: View) {
    if (next === view) return;
    if (next === 'Settings') setSettingsDraft(state.settings);
    setView(next);
    setFilter('all');
    setQuery('');
    window.scrollTo({top: 0, behavior: 'instant'});
  }
  function add(kind: Item['kind'], extra: Partial<Item> = {}) {
    setEditor({kind, ...extra});
    setQuick(false);
  }
  const day = state.days[date],
    missions = day?.missions ?? state.items.filter(i => i.kind === 'mission' && i.enabled),
    summary = totals(state, date);
  const activeActivity = state.timeTracking.sessions.find(s => !s.end);
  const todos = state.items.filter(i => i.kind === 'todo');
  const events = state.items.filter(i => i.kind === 'event');
  const transactions = state.items.filter(i => i.kind === 'transaction');
  const todayTodos = todos
    .filter(t => !t.done && t.execution !== 'cancelled' && (!t.date || t.date <= date))
    .sort(
      (a, b) =>
        ['high', 'medium', 'low', 'none'].indexOf(a.priority) - ['high', 'medium', 'low', 'none'].indexOf(b.priority)
    );
  const todayEvents = events.filter(e => occurs(e, date)).sort((a, b) => a.time.localeCompare(b.time));
  const todayPoints =
    summary.points +
    state.items
      .filter(i => ['todo', 'goal', 'project'].includes(i.kind) && i.done && i.completedAt === date)
      .reduce((n, i) => n + i.points, 0);
  const totalPoints =
    Object.keys(state.days).reduce((n, d) => n + totals(state, d).points, 0) +
    state.items
      .filter(i => (i.kind === 'todo' || i.kind === 'goal' || i.kind === 'project') && i.done)
      .reduce((n, i) => n + i.points, 0);
  async function claim(m: Item, undo = false) {
    const next = structuredClone(state);
    if (!next.days[date]) next.days[date] = {missions: structuredClone(missions), claims: {}};
    const level = selection[m.id] ?? 2;
    const points = [0, m.partial, m.points, m.bonus][level];
    if (undo) delete next.days[date].claims[m.id];
    else next.days[date].claims[m.id] = {level, points};
    const updated = creditAction(next, m, 'mission:' + date + ':' + m.id, date, !undo && level >= 2);
    await save(
      updated,
      undo
        ? tr('已撤销领取与关联贡献')
        : level >= 2
          ? completionMessage(state, updated, m) + ` · +${points.toFixed(1)} PT`
          : tr('已记录 · +{0} PT', [points.toFixed(1)])
    );
  }
  async function readTaskInventory() {
    const lease = session.lease(accountId, accountEpoch),
      asOf = Date.now();
    if (!lease) throw Error('account_changed');
    const snapshot = await session.inspect(lease);
    if (!session.live(lease) || snapshot.accountId !== accountId) throw Error('account_changed');
    const todos = snapshot.state.items.filter(t => t.kind === 'todo');
    return {
      account: accountId,
      asOf,
      taskIds: todos.map(t => t.id),
      sources: todos.flatMap(t => (t.recoveryCheckpoint ? [{taskId: t.id, checkpointId: t.recoveryCheckpoint.id}] : []))
    };
  }
  async function remove() {
    if (!deleting) return;
    const next = structuredClone(state);
    next.items = next.items.filter(i => i.id !== deleting.id);
    if (deleting.kind === 'mission' && next.days[date]) {
      next.days[date].missions = next.days[date].missions.filter(m => m.id !== deleting.id);
      delete next.days[date].claims[deleting.id];
      next.growth = next.growth.filter(g => g.id !== 'mission:' + date + ':' + deleting.id);
    }
    if (await save(next, tr('已删除'))) {
      await behavior.forgetTask(deleting.id, accountId);
      setDeleting(null);
    }
  }
  async function startWorkout(plan: Item) {
    const session = itemSchema.parse({
      ...structuredClone(plan),
      kind: 'workout',
      id: crypto.randomUUID(),
      date,
      startedAt: new Date().toISOString(),
      done: false,
      exercises: plan.exercises.map(e => ({...e, checks: Array(e.sets).fill(false)}))
    });
    await upsert(session);
  }
  async function createTodayTask(task: Item) {
    try {
      const saved = quickTaskStatus(state, task) === 'existing' || (await upsert(task));
      if (saved) setRecentTaskId(task.id);
      return saved;
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('任务未保存'));
      return false;
    }
  }
  async function toggleTask(t: Item) {
    if (t.execution === 'cancelled') return false;
    const current = state.items.find(i => i.id === t.id);
    if (lock.current || !current || !sameDecompositionTask(current, t)) return false;
    const next = creditAction(completeTodo(state, t.id, date), t, 'item:' + t.id, date, !t.done);
    const exit = t.done ? null : captureCompletionExit(t);
    if (exit) setCompletionExit(exit);
    const saved = await save(
      next,
      t.done ? tr('已恢复待办与关联进度') : completionMessage(state, next, t) + (t.points ? ` · +${t.points} PT` : '')
    );
    if (exit) {
      // The exit row removes itself when its 600 ms animation ends (endCompletionExit). This timer is only a
      // fallback for when no animation event arrives (e.g. a hidden tab); it never cuts the visible animation short.
      if (saved) setTimeout(() => endCompletionExit(exit.key), 2000);
      else endCompletionExit(exit.key);
    }
    return saved;
  }
  async function executeTask(t: Item, action: 'start' | 'block' | 'resume') {
    const current = state.items.find(item => item.id === t.id);
    if (!current || !sameRecoveryRevision(current, t)) return false;
    const item = transitionTask(current, action);
    if (!item) return false;
    const next = structuredClone(state);
    next.items = next.items.map(old => (old.id === t.id ? item : old));
    return save(
      next,
      action === 'block' ? tr('已记录受阻；可以随时继续') : action === 'resume' ? tr('已继续任务') : tr('任务已开始')
    );
  }
  function actions(i: Item) {
    return <ItemActions item={i} busy={busy} setEditor={setEditor} setDeleting={setDeleting} />;
  }
  async function saveRecovery(opened: Item, updated: Item) {
    const current = state.items.find(t => t.id === opened.id);
    if (!current || !sameRecoveryRevision(current, opened)) {
      setError(tr('任务已变化，请重新打开恢复点。'));
      return false;
    }
    const next = structuredClone(state);
    next.items = next.items.map(t =>
      t.id === current.id ? {...t, recoveryCheckpoint: updated.recoveryCheckpoint} : t
    );
    const saved = await save(next, updated.recoveryCheckpoint ? tr('恢复点已保存') : tr('恢复点已删除'));
    if (saved && !updated.recoveryCheckpoint) await behavior.forgetRecovery(current.id, accountId);
    return saved;
  }
  async function restoreNavigation(hint: RestartHint) {
    const navigationLease = restart.lease(hint);
    if (lock.current || !loaded || !navigationLease) return null;
    lock.current = true;
    setBusy(true);
    try {
      const data = await load();
      if (!data || !session.canUse(data.accountId, accountEpoch)) return null;
      const taskLease = session.lease(data.accountId, accountEpoch);
      if (!taskLease) return null;
      const valid = await validateRestartHint(hint, data.accountId, data.state.items, Date.now());
      if (!valid || !session.live(taskLease) || !restart.leaseCurrent(navigationLease)) {
        restart.dismiss(hint);
        setError(tr('本机位置已失效，请核对最新任务并手动重选。'));
        return null;
      }
      const task = data.state.items.find(task => task.id === valid.taskId);
      return task ? {task, isCurrent: () => session.live(taskLease) && restart.leaseCurrent(navigationLease)} : null;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function saveDecomposition(
    opened: Item,
    updated: Item,
    planChange: {id: string; granularity: Granularity; policyVersion?: DecompositionTrace['version']}
  ) {
    const current = state.items.find(t => t.id === opened.id);
    if (
      !current ||
      !sameDecompositionTask(current, opened) ||
      current.done ||
      updated.executionRevision !== current.executionRevision + 1
    ) {
      setError(tr('任务已变化，拆解未覆盖新内容。'));
      return false;
    }
    const next = structuredClone(state);
    next.items = next.items.map(t =>
      t.id === current.id
        ? {
            ...t,
            subtasks: updated.subtasks,
            executionClock: updated.executionClock,
            executionRevision: updated.executionRevision
          }
        : t
    );
    return save(next, tr('步骤调整已保存'), {...planChange, taskId: current.id});
  }
  async function saveExecution(opened: Item, updated: Item, planChange?: PlanRevision) {
    const current = state.items.find(t => t.id === opened.id);
    if (!current || !sameDecompositionTask(current, opened) || !validExecutionUpdate(current, updated)) {
      setError(tr('任务已变化，执行操作没有覆盖新内容。'));
      return false;
    }
    const next = structuredClone(state);
    next.items = next.items.map(t => (t.id === current.id ? updated : t));
    return save(next, tr('行动已保存'), planChange ? {...planChange, taskId: current.id} : undefined);
  }
  function todoRow(t: Item) {
    return (
      <TodoRow
        key={t.id}
        task={t}
        date={date}
        busy={busy}
        toggleTask={toggleTask}
        state={state}
        accountId={accountId}
        accountEpoch={accountEpoch}
        restart={restart}
        restoreNavigation={restoreNavigation}
        saveExecution={saveExecution}
        saveRecovery={saveRecovery}
        executeTask={executeTask}
        saveDecomposition={saveDecomposition}
        go={go}
        actions={actions}
      />
    );
  }
  function schedule(d: string) {
    return <ScheduleList forDay={d} events={events} actions={actions} add={add} />;
  }
  useEffect(() => {
    const ctx = (document as unknown as {modelContext?: {registerTool: (t: unknown, o: unknown) => Promise<void>}})
      .modelContext;
    if (!ctx?.registerTool) return;
    const lifecycle = new AbortController();
    const register = (tool: unknown) => {
      try {
        Promise.resolve(ctx.registerTool(tool, {signal: lifecycle.signal})).catch(() => {});
      } catch {}
    };
    register({
      name: 'read_life_ops_today',
      description: 'Read AETIVA’s saved objectives, reward points, tasks and events.',
      inputSchema: {type: 'object', properties: {}, additionalProperties: false},
      annotations: {readOnlyHint: true, untrustedContentHint: true},
      execute: async () => {
        await session.verify();
        if (!loaded || !session.canUse(accountId, accountEpoch)) throw Error('Records are not loaded');
        return {
          date,
          summary,
          missions: missions.map(m => ({id: m.id, title: m.title, claim: day?.claims[m.id] ?? null})),
          todos: todayTodos.map(t => ({id: t.id, title: t.title, date: t.date, priority: t.priority})),
          events: todayEvents.map(e => ({id: e.id, title: e.title, time: e.time}))
        };
      }
    });
    register({
      name: 'start_life_ops_todo_creation',
      description: 'Open the visible new to-do editor with an optional title. This does not save a task.',
      inputSchema: {type: 'object', properties: {title: {type: 'string', maxLength: 200}}, additionalProperties: false},
      annotations: {readOnlyHint: false},
      execute: async (input: unknown) => {
        await session.verify();
        if (!loaded || !session.canUse(accountId, accountEpoch)) throw Error('Records are not loaded');
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected object');
        const title = (input as {title?: unknown}).title;
        if (title !== undefined && (typeof title !== 'string' || title.length > 200)) throw Error('Invalid title');
        add('todo', {title: typeof title === 'string' && title ? title : tr('新待办')});
        return {editor: 'todo', saved: false};
      }
    });
    return () => lifecycle.abort();
  }, [state, date, loaded, day?.claims, missions, summary, todayEvents, todayTodos, session, accountId, accountEpoch]);
  const current = nav.find(n => n[0] === view)!;
  const monthTransactions = transactions.filter(t => t.date.startsWith(month) && t.currency === currency),
    income = monthTransactions.filter(t => t.direction === 'income').reduce((s, t) => s + t.amount, 0),
    expense = monthTransactions.filter(t => t.direction === 'expense').reduce((s, t) => s + t.amount, 0),
    limit = state.settings.budgets[month + '-' + currency] ?? 0;
  function shiftMonth(delta: number) {
    const d = new Date(month + '-01T12:00');
    d.setMonth(d.getMonth() + delta);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const monthControl = (
    <MonthControl
      shiftMonth={shiftMonth}
      month={month}
      setMonth={setMonth}
      date={date}
      setSelectedDay={setSelectedDay}
    />
  );
  return (
    <SidebarProvider>
      {startupAnimation && <BootSequence ready={loaded} failed={auth || !!error} />}
      <AppSidebar view={view} go={go} setQuick={setQuick} loaded={loaded} setMottoOpen={setMottoOpen} state={state} />
      <main className="workspace" data-view={view}>
        <WorkspaceHeader
          busy={busy}
          loaded={loaded}
          totalPoints={totalPoints}
          view={view}
          date={date}
          current={current}
          setQuick={setQuick}
          add={add}
          selectedDay={selectedDay}
          currency={currency}
          go={go}
        />

        {error && (
          <div role="alert" className="error">
            {error}
            <Button variant="outline" onClick={load}>
              {tr('重新读取')}
            </Button>
          </div>
        )}
        {auth && (
          <div className="panel signin">
            <h2>{tr('登录你的个人工作台')}</h2>
            <p>{tr('使用 ChatGPT 账号，保存并访问你的生活记录。')}</p>
            <a className="primary" href="/signin-with-chatgpt?return_to=/" target="_top">
              {tr('登录并继续')}
            </a>
          </div>
        )}
        {!loaded && !auth && !error && <div className="panel">{tr('正在读取你的工作台…')}</div>}
        {loaded && (
          <PageReveal key={view} timeline={view === 'Timeline'}>
            {activeActivity && (
              <ActiveTimer
                session={activeActivity}
                busy={busy}
                onStop={() => timerCommand({action: 'stop', sessionId: activeActivity.id})}
                onOpen={() => go('Time')}
              />
            )}
            {view === 'Time' && <TimeTracker tracking={state.timeTracking} busy={busy} command={timerCommand} />}
            {view === 'Timeline' && <TimelineView go={go} state={state} date={date} setEditor={setEditor} add={add} />}
            {view === 'Life' && <LifeView state={state} date={date} go={go} add={add} />}
            {view === 'Today' && (
              <TodayView
                go={go}
                accountId={accountId}
                accountEpoch={accountEpoch}
                busy={busy}
                createTodayTask={createTodayTask}
                load={load}
                todayTodos={todayTodos}
                recentTaskId={recentTaskId}
                restart={restart}
                todoRow={todoRow}
                schedule={schedule}
                completionExit={completionExit}
                endCompletionExit={endCompletionExit}
                date={date}
                state={state}
                timerCommand={timerCommand}
                setSelectedDay={setSelectedDay}
                setMonth={setMonth}
                todayEvents={todayEvents}
                transactions={transactions}
                summary={summary}
                todayPoints={todayPoints}
                totalPoints={totalPoints}
                missions={missions}
                day={day}
                selection={selection}
                claim={claim}
                setSelection={setSelection}
                add={add}
              />
            )}

            {view === 'To-Do' && (
              <TodoListView
                filter={filter}
                setFilter={setFilter}
                query={query}
                setQuery={setQuery}
                todos={todos}
                date={date}
                todoRow={todoRow}
                add={add}
              />
            )}
            {view === 'Calendar' && (
              <CalendarView
                monthControl={monthControl}
                month={month}
                state={state}
                events={events}
                todos={todos}
                date={date}
                selectedDay={selectedDay}
                setSelectedDay={setSelectedDay}
                schedule={schedule}
                todoRow={todoRow}
              />
            )}
            {(view === 'Goals' || view === 'Projects') && (
              <GoalsView
                state={state}
                view={view}
                actions={actions}
                setEditor={setEditor}
                add={add}
                busy={busy}
                upsert={upsert}
                date={date}
              />
            )}
            {view === 'Reading' && (
              <ReadingView
                filter={filter}
                setFilter={setFilter}
                state={state}
                actions={actions}
                setEditor={setEditor}
                add={add}
              />
            )}
            {view === 'Workout' && (
              <WorkoutView
                state={state}
                actions={actions}
                busy={busy}
                startWorkout={startWorkout}
                add={add}
                setDeleting={setDeleting}
                upsert={upsert}
                date={date}
              />
            )}
            {view === 'Finance' && (
              <FinanceView
                monthControl={monthControl}
                currency={currency}
                setCurrency={setCurrency}
                income={income}
                expense={expense}
                limit={limit}
                budget={budget}
                save={save}
                state={state}
                month={month}
                setBudget={setBudget}
                busy={busy}
                monthTransactions={monthTransactions}
                actions={actions}
                add={add}
              />
            )}
            {view === 'Notes' && (
              <NotesView query={query} setQuery={setQuery} state={state} actions={actions} add={add} />
            )}
            {view === 'Settings' && (
              <SettingsView
                syncNotice={syncNotice}
                accountId={accountId}
                readTaskInventory={readTaskInventory}
                state={state}
                setMottoOpen={setMottoOpen}
                settingsDraft={settingsDraft}
                save={save}
                setSettingsDraft={setSettingsDraft}
                busy={busy}
                add={add}
                actions={actions}
                date={date}
                backupActions={backupActions}
              />
            )}
          </PageReveal>
        )}
      </main>
      <MobileNav view={view} go={go} setQuick={setQuick} loaded={loaded} />
      <QuickAddDialog quick={quick} setQuick={setQuick} add={add} go={go} />
      {mottoOpen && <MottoDialog state={state} busy={busy} save={save} onClose={() => setMottoOpen(false)} />}
      {editor && (
        <Editor
          key={editor.id ?? editor.kind}
          item={editor}
          state={state}
          busy={busy}
          onClose={() => setEditor(null)}
          onSave={saveEditor}
        />
      )}
      <DeleteDialog deleting={deleting} remove={remove} busy={busy} setDeleting={setDeleting} />
      {toast && <CompletionMotion key={toast} message={toast} />}
    </SidebarProvider>
  );
}
