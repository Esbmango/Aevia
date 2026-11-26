// Navigation model for the Home screen (moved verbatim from app/page.tsx).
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
  Timer,
  GitBranch,
  Layers,
  FolderKanban
} from 'lucide-react';
import type {Item} from '@/lib/life';
export const nav = [
  ['Today', '今日行动#section', Crosshair],
  ['Timeline', '时间线#section', GitBranch],
  ['Life', '长期成长#section', Layers],
  ['Calendar', '日历#section', CalendarDays],
  ['To-Do', '待办#section', ListTodo],
  ['Time', '时间记录#section', Timer],
  ['Goals', '季度目标#section', Target],
  ['Projects', '项目#section', FolderKanban],
  ['Reading', '阅读#section', BookOpen],
  ['Workout', '训练#section', Dumbbell],
  ['Finance', '收支#section', Wallet],
  ['Notes', '笔记#section', NotebookPen],
  ['Settings', '设置#section', Settings]
] as const;
export type View = (typeof nav)[number][0];
export const kindFor: Partial<Record<View, Item['kind']>> = {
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
export const primaryNav = nav.filter(n => ['Today', 'Timeline', 'Life'].includes(n[0]));
export const lifeViews = ['Life', 'Goals', 'Projects', 'Reading', 'Workout', 'Finance', 'Notes', 'Settings'];
export type NavEntry = (typeof nav)[number];
