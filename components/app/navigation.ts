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
