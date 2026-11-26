// SYNTHETIC visual-QA fixture. Deterministic, invented data only; never a real account or export.
import {initialState, itemSchema, stateSchema, type Item, type State} from '../../lib/life';

export const QA_TODAY = '2026-11-25';
/** Wednesday 25 Nov 2026, 14:00 in America/New_York. Tests fix the browser clock to this instant. */
export const QA_NOW = '2026-11-25T19:00:00.000Z';

export type FixtureOptions = {theme: 'light' | 'dark'; variant: 'rich' | 'empty'; timer: boolean};

const step = (id: string, title: string, done = false) => ({id, title, done});
const item = (value: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>) => itemSchema.parse(value);

export function buildFixture({theme, variant, timer}: FixtureOptions): State {
  const base = initialState();
  base.settings.theme = theme;
  if (variant === 'empty') return stateSchema.parse(base);

  const missions = base.items.filter(i => i.kind === 'mission');
  const items: Item[] = [
    ...missions,
    item({id: 'qa-todo-thesis', kind: 'todo', title: '写论文第二节初稿', date: QA_TODAY, priority: 'high', category: '学业', points: 3,
      executionCycle: 'qa-cycle-thesis',
      subtasks: [
        step('11111111-1111-4111-8111-000000000001', '列出三个小标题'),
        step('11111111-1111-4111-8111-000000000002', '给每个小标题写一句主旨'),
        step('11111111-1111-4111-8111-000000000003', '补充两处引用'),
      ]}),
    item({id: 'qa-todo-expenses', kind: 'todo', title: '整理本周开支', date: '2026-11-23', priority: 'medium', category: '财务', points: 1}),
    item({id: 'qa-todo-email', kind: 'todo', title: '回复导师邮件', date: QA_TODAY, time: '18:00', category: '学业', points: 1}),
    item({id: 'qa-todo-checkup', kind: 'todo', title: '预约下周体检', category: '健康'}),
    item({id: 'qa-todo-resume', kind: 'todo', title: '修改简历', date: '2026-11-24', priority: 'low', category: '求职', points: 2,
      execution: 'blocked', executionRevision: 3, executionCycle: 'qa-cycle-resume',
      subtasks: [
        step('22222222-2222-4222-8222-000000000001', '整理三段项目经历', true),
        step('22222222-2222-4222-8222-000000000002', '按岗位要求改写摘要'),
      ],
      executionClock: {pauseReason: 'stuck', currentStepId: '22222222-2222-4222-8222-000000000002', activeSessionId: null,
        accumulatedDuration: 900000, lastActivityAt: '2026-11-24T22:10:00.000Z'},
      recoveryCheckpoint: {version: 1, id: '33333333-3333-4333-8333-000000000001', taskId: 'qa-todo-resume',
        executionCycleId: 'qa-cycle-resume', taskRevision: 3, savedAt: '2026-11-24T22:10:00.000Z', source: 'user',
        doneSummary: '项目经历已整理完。', blockingReason: '不确定摘要该突出哪一段。', nextPhysicalAction: '先把岗位描述里的三个关键词抄下来。'}}),
    item({id: 'qa-todo-walk', kind: 'todo', title: '晨间散步', date: QA_TODAY, done: true, completedAt: QA_TODAY}),
    item({id: 'qa-event-meeting', kind: 'event', title: '课题组会', date: QA_TODAY, time: '10:00', endTime: '10:45', category: 'Class', color: '#344e9a', notes: '线上'}),
    item({id: 'qa-event-gym', kind: 'event', title: '健身房', date: '2026-11-02', time: '14:30', repeat: 'weekly', weekdays: [1, 3, 5], category: 'Personal', color: '#3d7656'}),
    item({id: 'qa-event-reading', kind: 'event', title: '阅读', date: '2026-11-01', time: '19:00', repeat: 'daily', category: 'Personal', color: '#8a6418'}),
    item({id: 'qa-event-exam', kind: 'event', title: '期末考试', date: '2026-12-10', time: '09:00', category: 'Exam', color: '#a8433c'}),
    item({id: 'qa-goal-thesis', kind: 'goal', title: 'Q4 完成论文初稿', date: '2026-12-31', progress: 35, points: 20, difficulty: 4}),
    item({id: 'qa-project-site', kind: 'project', title: '个人网站改版', date: '2027-01-15', progress: 60, points: 10, difficulty: 3}),
    item({id: 'qa-book-deep', kind: 'book', title: '深度工作', author: 'Cal Newport', page: 120, pages: 296, status: 'reading', category: '效率'}),
    item({id: 'qa-plan-strength', kind: 'plan', title: '力量训练 B', status: 'Strength', exercises: [
      {name: '深蹲', weight: 95, reps: 8, sets: 4, minutes: 0, distance: 0, checks: []},
      {name: '卧推', weight: 75, reps: 8, sets: 4, minutes: 0, distance: 0, checks: []},
      {name: '划船', weight: 65, reps: 10, sets: 3, minutes: 0, distance: 0, checks: []},
    ]}),
    item({id: 'qa-tx-lunch', kind: 'transaction', title: '午餐', date: QA_TODAY, amount: 12.5, currency: 'USD', direction: 'expense', category: 'Food'}),
    item({id: 'qa-tx-book', kind: 'transaction', title: '教材', date: '2026-11-20', amount: 280, currency: 'CNY', direction: 'expense', category: 'School'}),
    item({id: 'qa-tx-income', kind: 'transaction', title: '助教补贴', date: '2026-11-15', amount: 1500, currency: 'USD', direction: 'income', category: 'Income'}),
    item({id: 'qa-note-reading', kind: 'note', title: '读书笔记：深度工作', date: '2026-11-22', notes: '把最难的工作放在上午第一段。\n每天结束时写下明天的第一步。', tags: '阅读, 方法'}),
  ];
  const day = {missions: structuredClone(missions), claims: {
    [missions[0].id]: {level: 2, points: missions[0].points},
    [missions[5].id]: {level: 2, points: missions[5].points},
  }};
  const sessions = [
    {id: 'qa-session-1', activityId: 'study', name: '学习', color: '#94b9ff', start: '2026-11-24T14:00:00.000Z', end: '2026-11-24T15:30:00.000Z'},
    {id: 'qa-session-2', activityId: 'reading', name: '阅读', color: '#c5a3fa', start: '2026-11-25T01:00:00.000Z', end: '2026-11-25T01:40:00.000Z'},
    ...(timer ? [{id: 'qa-session-live', activityId: 'study', name: '学习', color: '#94b9ff', start: '2026-11-25T18:36:19.000Z', end: null}] : []),
  ];
  return stateSchema.parse({
    ...base,
    identity: {motto: '先开始，再变好。', since: '2026-11-01', history: []},
    items,
    days: {[QA_TODAY]: day},
    timeTracking: {...base.timeTracking, sessions},
  });
}
