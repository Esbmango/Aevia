'use client';
import {completeTask, reconcilePlan} from '@/lib/execution-loop';
import {BackupActions} from '@/components/backup-actions-context';
import {accentForTheme} from '@/lib/appearance';
import {Brand} from '@/components/brand';
import {PageReveal, CompletionMotion, AnimatedNumber, ProgressMotion as Progress} from '@/components/motion';
import {InstallAETIVA} from '@/components/pwa';
import {useRestartNavigation} from '@/components/use-restart-navigation';
import {validateRestartHint, type RestartHint} from '@/lib/restart-navigation';
import {QuickTask} from '@/components/quick-task';
import {AssistantHandoff} from '@/components/assistant-handoff';
import {assertEditorSave} from '@/lib/task-editor';
import {quickTaskStatus} from '@/lib/quick-task';
import {TaskGuidance} from '@/components/task-guidance';
import {AdaptiveExecution} from '@/components/adaptive-execution';
import {validExecutionUpdate} from '@/lib/adaptive-execution';
import type {Revision as PlanRevision} from '@/components/task-decomposition';
import {TaskDecomposition} from '@/components/task-decomposition';
import {sameDecompositionTask, type Granularity, type DecompositionTrace} from '@/lib/task-decomposition';
import {TaskAccountBoundary, AccountLoadFeedback} from '@/components/task-account-boundary';
import {type TaskAccountSession} from '@/lib/task-session';
import {sameRecoveryRevision} from '@/lib/task-recovery';
import {BehaviorProvider, useBehavior} from '@/components/behavior-provider';
import {transitionTask} from '@/lib/behavior/lifecycle';
import {BehaviorPrivacy} from '@/components/behavior-privacy';
import {BootSequence, MottoDialog, Timeline, Momentum, LifeOverview} from '@/components/aevia-system';
import {creditAction, completionMessage, isComplete, progressOf} from '@/lib/life-os';
import {TimeTracker, ActiveTimer, TimerCommand} from '@/components/time-tracker';
import {useCallback, useContext, useEffect, useRef, useState} from 'react';
import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar
} from '@/components/ui/sidebar';
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction
} from '@/components/ui/alert-dialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Checkbox} from '@/components/ui/checkbox';
import {
  Crosshair,
  CalendarDays,
  ListTodo,
  Target,
  BookOpen,
  Dumbbell,
  Wallet,
  NotebookPen,
  Settings,
  Plus,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Trash2,
  Check,
  Undo2,
  Download,
  Play,
  Timer,
  GitBranch,
  Layers,
  FolderKanban
} from 'lucide-react';
import {State, Item, initialState, itemSchema, todayKey, totals, occurs, completeTodo} from '@/lib/life';
import {Editor, Field, Select} from '@/components/life-editor';
const nav = [
  ['Today', '今日行动', Crosshair],
  ['Timeline', '时间线', GitBranch],
  ['Life', '长期成长', Layers],
  ['Calendar', '日历', CalendarDays],
  ['To-Do', '待办', ListTodo],
  ['Time', '时间记录', Timer],
  ['Goals', '季度目标', Target],
  ['Projects', '项目', FolderKanban],
  ['Reading', '阅读', BookOpen],
  ['Workout', '训练', Dumbbell],
  ['Finance', '收支', Wallet],
  ['Notes', '笔记', NotebookPen],
  ['Settings', '设置', Settings]
] as const;
type View = (typeof nav)[number][0];
const kindFor: Partial<Record<View, Item['kind']>> = {
  'To-Do': 'todo',
  Calendar: 'event',
  Timeline: 'event',
  Goals: 'goal',
  Projects: 'project',
  Reading: 'book',
  Workout: 'plan',
  Finance: 'transaction',
  Notes: 'note',
  Settings: 'mission'
};
const primaryNav = nav.filter(n => ['Today', 'Timeline', 'Life'].includes(n[0]));
const lifeViews = ['Life', 'Goals', 'Projects', 'Reading', 'Workout', 'Finance', 'Notes', 'Settings'];
const statusLabels: Record<string, string> = {
  'not-started': '未开始',
  reading: '阅读中',
  finished: '已读完',
  paused: '暂停',
  'in-progress': '进行中',
  completed: '已完成',
  failed: '未达成'
};
function Empty({text, action}: {text: string; action?: () => void}) {
  return (
    <div className="empty">
      <p>{text}</p>
      {action && (
        <Button variant="outline" onClick={action}>
          <Plus size={16} />
          新增第一条记录
        </Button>
      )}
    </div>
  );
}
function NavButton({active, onClick, children}: {active: boolean; onClick: () => void; children: React.ReactNode}) {
  const {setOpenMobile} = useSidebar();
  return (
    <SidebarMenuButton
      isActive={active}
      onClick={() => {
        onClick();
        setOpenMobile(false);
      }}
    >
      {children}
    </SidebarMenuButton>
  );
}

function money(value: number, currency: string) {
  return new Intl.NumberFormat('zh-CN', {style: 'currency', currency}).format(value);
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
  useEffect(() => {
    if (!recentTaskId) return;
    const frame = requestAnimationFrame(() => document.getElementById('task-start-' + recentTaskId)?.focus());
    return () => cancelAnimationFrame(frame);
  }, [recentTaskId]);
  const [mottoOpen, setMottoOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const navigationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (navigationTimer.current) clearTimeout(navigationTimer.current);
    },
    []
  );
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
        setError(e instanceof Error ? e.message : '读取失败');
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
      .forEach(meta => meta.setAttribute('content', theme.theme === 'light' ? '#F3F0E9' : '#1D1C1A'));
    document.documentElement.style.setProperty('--primary', accentForTheme(theme.theme));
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
      message = '已保存',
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
          if (before.execution === 'cancelled') throw Error('已取消的任务不能标记为完成。');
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
        if (session.sameScope(accountEpoch)) setError(e instanceof Error ? e.message : '保存失败');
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
      setToast(command.action === 'start' ? '计时已开始' : command.action === 'stop' ? '计时已保存' : '活动已保存');
      return true;
    } catch (e) {
      if (session.sameScope(accountEpoch)) setError(e instanceof Error ? e.message : '计时保存失败');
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
        : '已保存'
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
      setError(e instanceof Error ? e.message : '编辑未保存，草稿保留。');
      return false;
    }
  }
  function go(next: View) {
    if (navigationTimer.current) clearTimeout(navigationTimer.current);
    if (next === view) {
      setLeaving(false);
      return;
    }
    if (next === 'Settings') setSettingsDraft(state.settings);
    const finish = () => {
      setView(next);
      setFilter('all');
      setQuery('');
      setLeaving(false);
      window.scrollTo({top: 0, behavior: 'instant'});
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    setLeaving(true);
    navigationTimer.current = setTimeout(finish, 180);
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
        ? '已撤销领取与关联贡献'
        : level >= 2
          ? completionMessage(state, updated, m) + ` · +${points.toFixed(1)} PT`
          : `已记录 · +${points.toFixed(1)} PT`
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
    if (await save(next, '已删除')) {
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
      setError(e instanceof Error ? e.message : '任务未保存');
      return false;
    }
  }
  async function toggleTask(t: Item) {
    if (t.execution === 'cancelled') return false;
    const current = state.items.find(i => i.id === t.id);
    if (lock.current || !current || !sameDecompositionTask(current, t)) return false;
    const next = creditAction(completeTodo(state, t.id, date), t, 'item:' + t.id, date, !t.done);
    return save(
      next,
      t.done ? '已恢复待办与关联进度' : completionMessage(state, next, t) + (t.points ? ` · +${t.points} PT` : '')
    );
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
      action === 'block' ? '已记录受阻；可以随时继续' : action === 'resume' ? '已继续任务' : '任务已开始'
    );
  }
  function actions(i: Item) {
    return (
      <div className="item-actions">
        <Button size="icon" variant="ghost" aria-label={'编辑 ' + i.title} disabled={busy} onClick={() => setEditor(i)}>
          <Pencil size={15} />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={'删除 ' + i.title}
          disabled={busy}
          onClick={() => setDeleting(i)}
        >
          <Trash2 size={15} />
        </Button>
      </div>
    );
  }
  async function saveRecovery(opened: Item, updated: Item) {
    const current = state.items.find(t => t.id === opened.id);
    if (!current || !sameRecoveryRevision(current, opened)) {
      setError('任务已变化，请重新打开恢复点。');
      return false;
    }
    const next = structuredClone(state);
    next.items = next.items.map(t =>
      t.id === current.id ? {...t, recoveryCheckpoint: updated.recoveryCheckpoint} : t
    );
    const saved = await save(next, updated.recoveryCheckpoint ? '恢复点已保存' : '恢复点已删除');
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
        setError('本机位置已失效，请核对最新任务并手动重选。');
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
      setError('任务已变化，拆解未覆盖新内容。');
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
    return save(next, '步骤调整已保存', {...planChange, taskId: current.id});
  }
  async function saveExecution(opened: Item, updated: Item, planChange?: PlanRevision) {
    const current = state.items.find(t => t.id === opened.id);
    if (!current || !sameDecompositionTask(current, opened) || !validExecutionUpdate(current, updated)) {
      setError('任务已变化，执行操作没有覆盖新内容。');
      return false;
    }
    const next = structuredClone(state);
    next.items = next.items.map(t => (t.id === current.id ? updated : t));
    return save(next, '行动已保存', planChange ? {...planChange, taskId: current.id} : undefined);
  }
  function todoRow(t: Item) {
    const overdue =
      !t.done &&
      t.execution !== 'cancelled' &&
      !!t.date &&
      (t.date < date || (t.date === date && !!t.time && t.time < new Date().toTimeString().slice(0, 5)));
    return (
      <div key={t.id} className={'todo-row ' + (t.done ? 'done' : '')}>
        <label className="task-complete-target">
          <Checkbox
            aria-label={'完成 ' + t.title}
            checked={t.done}
            disabled={busy || t.execution === 'cancelled'}
            onCheckedChange={() => toggleTask(t)}
          />
        </label>
        <div>
          <h3>{t.title}</h3>
          <p className="meta">
            <span className={overdue ? 'danger' : ''}>
              {overdue ? '已逾期 · ' : ''}
              {t.date || '无截止日期'} {t.time}
            </span>
            {t.priority !== 'none' && (
              <span className={'priority ' + t.priority}>
                {({high: '高', medium: '中', low: '低'} as Record<string, string>)[t.priority]}优先级
              </span>
            )}
            {t.category && <span>{t.category}</span>}
            {t.link && <span>→ {state.items.find(i => i.id === t.link)?.title ?? '关联已删除'}</span>}
            {t.repeat !== 'none' && <span>重复</span>}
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
                  <summary>调整拆解方案</summary>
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
                <summary>更多本地建议</summary>
                <TaskGuidance key={t.id + ':' + t.executionRevision} task={t} onPrivacy={() => go('Settings')} />
              </details>
            </>
          )}
        </div>
        {actions(t)}
      </div>
    );
  }
  function schedule(d: string) {
    const list = events.filter(e => occurs(e, d)).sort((a, b) => a.time.localeCompare(b.time));
    return list.length ? (
      list.map(e => (
        <div className="event-row" style={{borderLeftColor: e.color}} key={e.id}>
          <span>
            {e.time || '全天'}
            {e.endTime && ' – ' + e.endTime}
          </span>
          <div>
            <b>{e.title}</b>
            <p>
              {e.category}
              {e.notes && ' · ' + e.notes}
            </p>
          </div>
          {actions(e)}
        </div>
      ))
    ) : (
      <Empty text="这一天没有安排。" action={() => add('event', {date: d})} />
    );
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
        add('todo', {title: typeof title === 'string' && title ? title : '新待办'});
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
  return (
    <SidebarProvider>
      {startupAnimation && <BootSequence ready={loaded} failed={auth || !!error} />}
      <Sidebar>
        <SidebarHeader>
          <div className="brand">
            <Brand />
          </div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarMenu>
            {primaryNav.map(([name, , Icon], index) => (
              <SidebarMenuItem key={name}>
                <NavButton
                  active={
                    name === view ||
                    (name === 'Timeline' && ['Calendar', 'Time'].includes(view)) ||
                    (name === 'Life' && lifeViews.includes(view)) ||
                    (name === 'Today' && view === 'To-Do')
                  }
                  onClick={() => go(name)}
                >
                  <span className="nav-index" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <Icon />
                  <span>{name}</span>
                </NavButton>
              </SidebarMenuItem>
            ))}
            <SidebarMenuItem>
              <NavButton active={false} onClick={() => setQuick(true)}>
                <span className="nav-index">＋</span>
                <Plus />
                <span>快速新增</span>
              </NavButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <div className="sidebar-life-line" aria-hidden="true">
            <i />
            <span>PAST</span>
            <b />
            <span>YOU ARE HERE</span>
            <i />
            <span>AHEAD</span>
          </div>
          <div className="side-note">
            <p className="eyebrow">个人标语</p>
            <button disabled={!loaded} onClick={() => setMottoOpen(true)} aria-label="编辑个人标语及历史">
              <span>{state.identity.motto || '写下此刻相信的话。'}</span>
              <Pencil size={13} />
            </button>
            <Button variant="ghost" onClick={() => go('Settings')}>
              <Settings size={14} />
              偏好设置
            </Button>
          </div>
        </SidebarContent>
      </Sidebar>
      <main className="workspace" data-view={view} data-leaving={leaving}>
        <header className="topline">
          <span className="topline-brand">
            <Brand />
          </span>
          <span>
            {busy ? '正在处理…' : loaded ? '已同步' : '正在连接'} · {totalPoints.toFixed(1)} PT
          </span>
        </header>
        <div className="page-heading" key={`heading-${view}`}>
          <div>
            <p className="eyebrow">
              <span className="now-dot" />
              {loaded
                ? new Date(date + 'T12:00')
                    .toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})
                    .toUpperCase()
                : 'LOCAL TIME'}
            </p>
            <h1>{['Today', 'Timeline', 'Life'].includes(view) ? view : current[1]}</h1>
          </div>
          {view !== 'Time' && view !== 'Today' && (
            <Button
              onClick={() =>
                ['Today', 'Life'].includes(view)
                  ? setQuick(true)
                  : add(
                      kindFor[view] ?? 'todo',
                      view === 'Calendar'
                        ? {date: selectedDay}
                        : view === 'Finance'
                          ? {currency: currency as 'USD' | 'CNY'}
                          : {}
                    )
              }
              disabled={!loaded}
            >
              <Plus size={16} />
              {['Today', 'Life'].includes(view) ? '快速新增' : view === 'Settings' ? '新增每日任务' : '新增'}
            </Button>
          )}
        </div>
        {lifeViews.includes(view) && (
          <nav className="life-module-nav" aria-label="Life 模块">
            {nav
              .filter(n => lifeViews.includes(n[0]))
              .map(([name, label, Icon]) => (
                <Button
                  variant={view === name ? 'secondary' : 'ghost'}
                  aria-current={view === name ? 'page' : undefined}
                  key={name}
                  onClick={() => go(name)}
                >
                  <Icon size={16} />
                  {name === 'Life' ? 'Life' : label}
                </Button>
              ))}
          </nav>
        )}
        {['Calendar', 'Time', 'To-Do'].includes(view) && (
          <div className="toolbar">
            <Button variant="ghost" onClick={() => go(view === 'To-Do' ? 'Today' : 'Timeline')}>
              <ChevronLeft size={15} />
              返回{view === 'To-Do' ? ' Today' : ' Timeline'}
            </Button>
            <Button variant="outline" onClick={() => go('Time')}>
              Focus & 时间周报
            </Button>
            <Button variant="outline" onClick={() => go('Calendar')}>
              月历
            </Button>
            <Button variant="outline" onClick={() => go('To-Do')}>
              全部任务
            </Button>
          </div>
        )}

        {error && (
          <div role="alert" className="error">
            {error}
            <Button variant="outline" onClick={load}>
              重新读取
            </Button>
          </div>
        )}
        {auth && (
          <div className="panel signin">
            <h2>登录你的个人工作台</h2>
            <p>使用 ChatGPT 账号，保存并访问你的生活记录。</p>
            <a className="primary" href="/signin-with-chatgpt?return_to=/" target="_top">
              登录并继续
            </a>
          </div>
        )}
        {!loaded && !auth && !error && <div className="panel">正在读取你的工作台…</div>}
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
            {view === 'Timeline' && (
              <>
                <div className="timeline-intro">
                  <p>过去的记录，今天的位置，下一步的方向。</p>
                  <Button variant="ghost" onClick={() => go('Time')}>
                    Focus & 时间周报 <ArrowUpRight size={16} />
                  </Button>
                </div>
                <Timeline
                  state={state}
                  today={date}
                  onEdit={setEditor}
                  onAdd={d => add('event', {date: d})}
                  onCalendar={() => go('Calendar')}
                />
              </>
            )}
            {view === 'Life' && (
              <>
                <LifeOverview state={state} today={date} onNavigate={v => go(v as View)} onAdd={add} />
                <Momentum state={state} today={date} />
              </>
            )}
            {view === 'Today' && (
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
                          <p className="linked-objective">
                            → {state.items.find(t => t.id === m.link)?.title ?? '关联已删除'}
                          </p>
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
                                <Check size={14} /> {['未完成', 'PARTIAL', 'COMPLETED', 'BONUS'][c.level]} +
                                {c.points.toFixed(1)}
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
            )}

            {view === 'To-Do' && (
              <>
                <div className="toolbar">
                  <Select
                    value={filter}
                    onChange={setFilter}
                    options={[
                      ['all', '全部待办'],
                      ['open', '未完成'],
                      ['today', '今天'],
                      ['overdue', '逾期'],
                      ['done', '已完成']
                    ]}
                  />
                  <Input
                    placeholder="搜索标题、分类或标签"
                    aria-label="搜索待办"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                  />
                </div>
                <div className="panel">
                  {(() => {
                    const list = todos
                      .filter(
                        t =>
                          (t.title + t.tags + t.category).toLowerCase().includes(query.toLowerCase()) &&
                          (filter === 'all' ||
                            (filter === 'open' && !t.done && t.execution !== 'cancelled') ||
                            (filter === 'done' && t.done) ||
                            (filter === 'today' && t.date === date) ||
                            (filter === 'overdue' &&
                              !t.done &&
                              t.execution !== 'cancelled' &&
                              !!t.date &&
                              (t.date < date ||
                                (t.date === date && !!t.time && t.time < new Date().toTimeString().slice(0, 5)))))
                      )
                      .sort(
                        (a, b) => Number(a.done) - Number(b.done) || (a.date || '9999').localeCompare(b.date || '9999')
                      );
                    return list.length ? (
                      list.map(todoRow)
                    ) : (
                      <Empty text="这里还没有待办。" action={() => add('todo')} />
                    );
                  })()}
                </div>
              </>
            )}
            {view === 'Calendar' && (
              <>
                {monthControl}
                <div className="calendar">
                  <div className="calendar-grid week-header">
                    {['周日', '周一', '周二', '周三', '周四', '周五', '周六'].map(d => (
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
                                className={
                                  'day-cell ' + (d === date ? 'is-today ' : '') + (d === selectedDay ? 'selected' : '')
                                }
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
                      <summary>查看每日任务记录</summary>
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
            )}
            {(view === 'Goals' || view === 'Projects') && (
              <>
                <div className="toolbar">
                  <p className="muted">
                    {state.items.filter(i => i.kind === (view === 'Projects' ? 'project' : 'goal') && i.done).length}{' '}
                    个已完成 ·{' '}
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
                              <AnimatedNumber value={progressOf(state, g)} digits={1} />% ·{' '}
                              {statusLabels[g.status] || '进行中'}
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
                  <Empty
                    text="把想完成的事，写成一个目标或项目。"
                    action={() => add(view === 'Projects' ? 'project' : 'goal')}
                  />
                )}
              </>
            )}
            {view === 'Reading' && (
              <>
                <div className="toolbar">
                  <Select
                    value={filter}
                    onChange={setFilter}
                    options={[
                      ['all', '全部书籍'],
                      ['not-started', '未开始'],
                      ['reading', '阅读中'],
                      ['finished', '已读完'],
                      ['paused', '暂停']
                    ]}
                  />
                </div>
                <div className="cards">
                  {state.items
                    .filter(i => i.kind === 'book' && (filter === 'all' || (i.status || 'not-started') === filter))
                    .map(b => (
                      <article className="panel book-card" key={b.id}>
                        <div className="card-top">
                          <BookOpen size={28} />
                          {actions(b)}
                        </div>
                        <p className="eyebrow">{b.category || 'MY LIBRARY'}</p>
                        <h2>{b.title}</h2>
                        <p className="muted">{b.author || '未填写作者'}</p>
                        <Progress value={b.status === 'finished' ? 100 : b.pages ? (b.page / b.pages) * 100 : 0} />
                        <p className="meta">
                          {b.page} / {b.pages || '—'} 页 · {statusLabels[b.status] || '未开始'}
                        </p>
                        <p className="meta">目标日期 {b.endDate || '未设置'}</p>
                        <p className="note-text">{b.notes}</p>
                        <Button variant="outline" onClick={() => setEditor(b)}>
                          更新阅读进度
                        </Button>
                      </article>
                    ))}
                </div>
                {!state.items.some(i => i.kind === 'book') && (
                  <Empty text="下一本想读什么？" action={() => add('book')} />
                )}
              </>
            )}
            {view === 'Workout' && (
              <>
                <div className="section-heading">
                  <h2>训练计划</h2>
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
                                : `${e.weight} lb × ${e.reps} 次 × ${e.sets} 组`}
                            </span>
                          </p>
                        ))}
                        <p className="note-text">{p.notes}</p>
                        <Button disabled={busy || !p.exercises.length} onClick={() => startWorkout(p)}>
                          <Play size={16} />
                          开始训练
                        </Button>
                      </article>
                    ))}
                </div>
                {!state.items.some(i => i.kind === 'plan') && (
                  <Empty text="创建你的训练计划，开始逐组记录。" action={() => add('plan')} />
                )}
                <div className="section-heading">
                  <h2>训练记录</h2>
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
                            {w.date} · {w.done ? `已完成 · ${w.duration} 分钟` : '训练中'}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={'删除 ' + w.title}
                          onClick={() => setDeleting(w)}
                        >
                          <Trash2 size={16} />
                        </Button>
                      </div>
                      {w.exercises.map((e, i) => (
                        <div className="exercise-line" key={i}>
                          <div>
                            <b>{e.name}</b>
                            <p className="meta">
                              {e.weight} lb · {e.reps} 次 · {e.minutes} min · {e.distance} km
                            </p>
                          </div>
                          <div className="set-checks">
                            {Array.from({length: e.sets}, (_, j) => (
                              <label key={j}>
                                <Checkbox
                                  aria-label={`${e.name} 第 ${j + 1} 组`}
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
                          disabled={
                            busy || !w.exercises.every(e => e.checks.length === e.sets && e.checks.every(Boolean))
                          }
                          onClick={() =>
                            upsert({
                              ...w,
                              done: true,
                              completedAt: date,
                              duration: Math.max(1, Math.round((Date.now() - new Date(w.startedAt).getTime()) / 60000))
                            })
                          }
                        >
                          完成本次训练
                        </Button>
                      )}
                    </article>
                  ))}
              </>
            )}
            {view === 'Finance' && (
              <>
                <div className="toolbar">
                  {monthControl}
                  <Select value={currency} onChange={setCurrency} options={['USD', 'CNY']} />
                </div>
                <div className="finance-summary">
                  <div className="panel">
                    <p className="eyebrow">收入</p>
                    <strong>{money(income, currency)}</strong>
                  </div>
                  <div className="panel">
                    <p className="eyebrow">支出</p>
                    <strong>{money(expense, currency)}</strong>
                  </div>
                  <div className="panel">
                    <p className="eyebrow">结余</p>
                    <strong className={income - expense < 0 ? 'danger' : 'positive'}>
                      {money(income - expense, currency)}
                    </strong>
                  </div>
                </div>
                <div className="two-columns">
                  <section className="panel">
                    <h2>本月预算</h2>
                    <p className="meta">
                      {limit
                        ? `${money(expense, currency)} / ${money(limit, currency)} · 剩余 ${money(limit - expense, currency)}`
                        : '本月尚未设置预算'}
                    </p>
                    <Progress value={limit ? Math.min(100, (expense / limit) * 100) : 0} />
                    <form
                      className="toolbar"
                      onSubmit={e => {
                        e.preventDefault();
                        const n = Number(budget);
                        if (Number.isFinite(n) && n >= 0)
                          save({
                            ...state,
                            settings: {
                              ...state.settings,
                              budgets: {...state.settings.budgets, [month + '-' + currency]: n}
                            }
                          });
                      }}
                    >
                      <Input
                        type="number"
                        step=".01"
                        min="0"
                        max="1000000000"
                        required
                        aria-label="月度预算"
                        placeholder="设置本月预算"
                        value={budget}
                        onChange={e => setBudget(e.target.value)}
                      />
                      <Button disabled={busy}>保存预算</Button>
                    </form>
                  </section>
                  <section className="panel">
                    <h2>支出分类</h2>
                    {Object.entries(
                      monthTransactions
                        .filter(t => t.direction === 'expense')
                        .reduce(
                          (a, t) => ({...a, [t.category || 'Other']: (a[t.category || 'Other'] || 0) + t.amount}),
                          {} as Record<string, number>
                        )
                    )
                      .sort((a, b) => b[1] - a[1])
                      .map(([category, n]) => (
                        <div className="category-row" key={category}>
                          <p>
                            {category}
                            <b>{money(n, currency)}</b>
                          </p>
                          <Progress value={expense ? (n / expense) * 100 : 0} />
                        </div>
                      ))}
                    {!expense && <p className="muted">这个月还没有支出。</p>}
                  </section>
                </div>
                <section className="panel">
                  <h2>收支明细</h2>
                  {monthTransactions
                    .slice()
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map(t => (
                      <div className="transaction" key={t.id}>
                        <div>
                          <b>{t.title}</b>
                          <p className="meta">
                            {t.date} · {t.category || 'Other'}
                          </p>
                        </div>
                        <strong className={t.direction === 'income' ? 'positive' : ''}>
                          {t.direction === 'income' ? '+' : '−'}
                          {money(t.amount, currency)}
                        </strong>
                        {actions(t)}
                      </div>
                    ))}
                  {!monthTransactions.length && (
                    <Empty
                      text="记录这个月的第一笔收支。"
                      action={() => add('transaction', {currency: currency as 'USD' | 'CNY'})}
                    />
                  )}
                </section>
              </>
            )}
            {view === 'Notes' && (
              <>
                <div className="toolbar">
                  <Input
                    placeholder="搜索笔记、正文或标签"
                    aria-label="搜索笔记"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                  />
                </div>
                <div className="cards">
                  {state.items
                    .filter(
                      i => i.kind === 'note' && (i.title + i.notes + i.tags).toLowerCase().includes(query.toLowerCase())
                    )
                    .slice()
                    .reverse()
                    .map(n => (
                      <article className="panel note-card" key={n.id}>
                        <div className="card-top">
                          <p className="eyebrow">{n.date}</p>
                          {actions(n)}
                        </div>
                        <h2>{n.title}</h2>
                        <p className="note-text">{n.notes || '暂时没有正文。'}</p>
                        <p className="meta">{n.tags}</p>
                        {n.link && (
                          <p className="meta">关联：{state.items.find(i => i.id === n.link)?.title || '对象已删除'}</p>
                        )}
                      </article>
                    ))}
                </div>
                {!state.items.some(i => i.kind === 'note') && (
                  <Empty text="给想法、总结和灵感留一个位置。" action={() => add('note')} />
                )}
              </>
            )}
            {view === 'Settings' && (
              <>
                {syncNotice}
                <InstallAETIVA />
                <BehaviorPrivacy accountId={accountId} readInventory={readTaskInventory} />
                <section className="panel">
                  <h2>个人标语</h2>
                  <p className="note-text">{state.identity.motto || '尚未设置标语'}</p>
                  <Button variant="outline" onClick={() => setMottoOpen(true)}>
                    编辑标语 / 查看历史
                  </Button>
                </section>
                <section className="panel">
                  <h2>偏好设置</h2>
                  {settingsDraft && (
                    <form
                      onSubmit={async e => {
                        e.preventDefault();
                        await save({...state, settings: settingsDraft});
                      }}
                    >
                      <div className="form-grid">
                        <Field label="主题">
                          <Select
                            value={settingsDraft.theme}
                            onChange={v => setSettingsDraft({...settingsDraft, theme: v as 'dark' | 'light'})}
                            options={[
                              ['dark', '深色'],
                              ['light', '浅色']
                            ]}
                          />
                        </Field>
                        <Field label="模块标记色">
                          <Input
                            type="color"
                            value={settingsDraft.accent}
                            onChange={e => setSettingsDraft({...settingsDraft, accent: e.target.value})}
                          />
                        </Field>
                        <Field label="收支分类（英文逗号分隔）">
                          <Textarea
                            value={settingsDraft.financeCategories}
                            onChange={e => setSettingsDraft({...settingsDraft, financeCategories: e.target.value})}
                          />
                        </Field>
                        <Field label="日程分类（英文逗号分隔）">
                          <Textarea
                            value={settingsDraft.eventCategories}
                            onChange={e => setSettingsDraft({...settingsDraft, eventCategories: e.target.value})}
                          />
                        </Field>
                      </div>
                      <Button disabled={busy}>保存设置</Button>
                    </form>
                  )}
                </section>
                <section className="panel">
                  <div className="section-heading">
                    <h2>每日任务管理</h2>
                    <Button variant="outline" onClick={() => add('mission')}>
                      ＋ 新增
                    </Button>
                  </div>
                  <p className="muted">修改影响今天和之后的任务；过去日期的记录保留。</p>
                  {state.items
                    .filter(i => i.kind === 'mission')
                    .map(m => (
                      <div className="settings-mission" key={m.id}>
                        <div>
                          <b>{m.title}</b>
                          <p className="meta">
                            {m.enabled ? '已启用' : '已停用'} · {'★'.repeat(m.difficulty)} · {m.partial} / {m.points} /{' '}
                            {m.bonus} PT
                          </p>
                        </div>
                        {actions(m)}
                      </div>
                    ))}
                </section>
                <section className="panel">
                  <h2>数据备份</h2>
                  <p className="muted">导出你的全部任务、历史与记录。</p>
                  <Button
                    variant="outline"
                    onClick={() => {
                      const url = URL.createObjectURL(
                        new Blob([JSON.stringify(state, null, 2)], {type: 'application/json'})
                      );
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `aetiva-${date}.json`;
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }}
                  >
                    <Download size={16} />
                    导出 JSON
                  </Button>
                  {backupActions}
                </section>
              </>
            )}
          </PageReveal>
        )}
      </main>
      <nav className="mobile-nav" aria-label="主导航">
        {primaryNav.map(([name, , Icon]) => (
          <button
            className={
              view === name ||
              (name === 'Life' && lifeViews.includes(view)) ||
              (name === 'Timeline' && ['Calendar', 'Time'].includes(view)) ||
              (name === 'Today' && view === 'To-Do')
                ? 'active'
                : ''
            }
            key={name}
            onClick={() => go(name)}
          >
            <Icon size={19} />
            {name}
          </button>
        ))}
        <button aria-label="全局快速新增" onClick={() => setQuick(true)} disabled={!loaded}>
          <Plus size={21} />
          新增
        </button>
      </nav>
      <Dialog open={quick} onOpenChange={setQuick}>
        <DialogContent placement="command" className="quick-add-dialog">
          <DialogHeader>
            <DialogTitle>快速新增</DialogTitle>
            <DialogDescription>把新的计划和记录放进你的工作台。</DialogDescription>
          </DialogHeader>
          <div className="quick-grid">
            {(
              [
                ['todo', '任务'],
                ['event', '事件'],
                ['mission', '每日行动'],
                ['goal', '季度目标'],
                ['project', '项目'],
                ['book', '阅读'],
                ['plan', '训练计划'],
                ['transaction', '收支'],
                ['note', '笔记']
              ] as [Item['kind'], string][]
            ).map(([kind, label]) => (
              <Button variant="outline" key={kind} onClick={() => add(kind)}>
                <Plus size={16} />
                {label}
              </Button>
            ))}
            <Button
              variant="outline"
              onClick={() => {
                setQuick(false);
                go('Time');
              }}
            >
              <Timer size={16} />
              Focus 计时
            </Button>
          </div>
        </DialogContent>
      </Dialog>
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
      <AlertDialog
        open={!!deleting}
        onOpenChange={v => {
          if (!v && !busy) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除「{deleting?.title}」？</AlertDialogTitle>
            <AlertDialogDescription>这条记录将被移除。过去日期的每日任务历史仍会保留。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={e => {
                e.preventDefault();
                remove();
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {toast && <CompletionMotion key={toast} message={toast} />}
    </SidebarProvider>
  );
}
