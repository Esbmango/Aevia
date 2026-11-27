// Types for values owned by HomeContent (app/page.tsx) and passed down to the presentational modules in components/app.
// HomeContent keeps every piece of state, every effect and every handler; these modules only render.
import type React from 'react';
import type {State, Item, totals} from '@/lib/life';
import type {TimerCommand} from '@/components/time-tracker';
import type {useRestartNavigation} from '@/components/use-restart-navigation';
import type {RestartHint} from '@/lib/restart-navigation';
import type {Granularity, DecompositionTrace} from '@/lib/task-decomposition';
import type {Revision as PlanRevision} from '@/components/task-decomposition';
import type {BehaviorPrivacy} from '@/components/behavior-privacy';
import type {BackupActions} from '@/components/backup-actions-context';
import type {View, NavEntry} from './navigation';

type Setter<T> = React.Dispatch<React.SetStateAction<T>>;
export type PlanChange = {id: string; granularity: Granularity; policyVersion?: DecompositionTrace['version']};

export interface HomeScope {
  // state
  state: State;
  accountId: string;
  accountEpoch: number;
  loaded: boolean;
  busy: boolean;
  view: View;
  date: string;
  month: string;
  selectedDay: string;
  filter: string;
  query: string;
  currency: string;
  selection: Record<string, number>;
  budget: string;
  settingsDraft: State['settings'] | null;
  recentTaskId: string | null;
  restart: ReturnType<typeof useRestartNavigation>;
  syncNotice?: React.ReactNode;
  backupActions: React.ContextType<typeof BackupActions>;
  // setters
  setQuick: Setter<boolean>;
  setMottoOpen: Setter<boolean>;
  setEditor: Setter<Partial<Item> | null>;
  setDeleting: Setter<Item | null>;
  setFilter: Setter<string>;
  setQuery: Setter<string>;
  setCurrency: Setter<string>;
  setSelection: Setter<Record<string, number>>;
  setBudget: Setter<string>;
  setSettingsDraft: Setter<State['settings'] | null>;
  setSelectedDay: Setter<string>;
  setMonth: Setter<string>;
  // derived values
  current: NavEntry;
  day: State['days'][string] | undefined;
  missions: Item[];
  summary: ReturnType<typeof totals>;
  todos: Item[];
  events: Item[];
  transactions: Item[];
  todayTodos: Item[];
  todayEvents: Item[];
  todayPoints: number;
  totalPoints: number;
  monthTransactions: Item[];
  income: number;
  expense: number;
  limit: number;
  // handlers
  load: () => Promise<unknown>;
  save: (next: State, message?: string, planChange?: PlanChange & {taskId: string}) => Promise<boolean>;
  upsert: (item: Item) => Promise<boolean>;
  go: (next: View) => void;
  add: (kind: Item['kind'], extra?: Partial<Item>) => void;
  claim: (m: Item, undo?: boolean) => Promise<void>;
  createTodayTask: (task: Item) => Promise<boolean>;
  timerCommand: (command: TimerCommand) => Promise<boolean>;
  startWorkout: (plan: Item) => Promise<void>;
  readTaskInventory: React.ComponentProps<typeof BehaviorPrivacy>['readInventory'];
  toggleTask: (t: Item) => Promise<boolean>;
  executeTask: (t: Item, action: 'start' | 'block' | 'resume') => Promise<boolean>;
  saveRecovery: (opened: Item, updated: Item) => Promise<boolean>;
  saveExecution: (opened: Item, updated: Item, planChange?: PlanRevision) => Promise<boolean>;
  saveDecomposition: (opened: Item, updated: Item, planChange: PlanChange) => Promise<boolean>;
  restoreNavigation: (hint: RestartHint) => Promise<{task: Item; isCurrent: () => boolean} | null>;
  shiftMonth: (delta: number) => void;
  // render helpers (each returns markup owned by a component in this folder)
  todoRow: (t: Item) => React.ReactNode;
  schedule: (d: string) => React.ReactNode;
  actions: (i: Item) => React.ReactNode;
  monthControl: React.ReactNode;
  // presentational motion state
  completionExit: {key: string; id: string; title: string; index: number; height: number} | null;
  endCompletionExit: (key: string) => void;
}
