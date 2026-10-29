import {z} from 'zod';
import type {Item} from './life';

/** Ordinary task notes only. No behavioral-store copy, private notes or inferred content. */
export const recoveryDraftSchema = z.object({
  doneSummary: z.string().max(1000).default(''),
  blockingReason: z.string().max(1000).default(''),
  nextPhysicalAction: z.string().max(1000).default(''),
}).strict();
export const recoveryCheckpointSchema = recoveryDraftSchema.extend({
  version: z.literal(1),
  id: z.string().uuid(),
  taskId: z.string().min(1).max(100),
  executionCycleId: z.string().min(1).max(100),
  taskRevision: z.number().int().nonnegative(),
  savedAt: z.string().datetime(),
  source: z.literal('user'),
});
export type RecoveryDraft = z.infer<typeof recoveryDraftSchema>;
export type RecoveryCheckpoint = z.infer<typeof recoveryCheckpointSchema>;

export function recoveryStatus(task: Item): 'none' | 'current' | 'stale' {
  const point = task.recoveryCheckpoint;
  if (!point) return 'none';
  return task.kind === 'todo' && !task.done && point.taskId === task.id &&
    point.executionCycleId === (task.executionCycle || task.id) &&
    point.taskRevision === task.executionRevision ? 'current' : 'stale';
}

/** Explicit manual save at a blocked task. Does not change execution, subtasks or rewards. */
export function saveRecoveryPoint(task: Item, draft: RecoveryDraft, id: string, savedAt: string): Item {
  if (task.kind !== 'todo' || task.done || task.execution !== 'blocked') {
    throw new Error('请先在进行中的任务旁选择「遇到阻碍」，再保存恢复点。');
  }
  const content = recoveryDraftSchema.parse(draft);
  const previous = task.recoveryCheckpoint;
  if (previous && recoveryStatus(task) === 'current' &&
    previous.doneSummary === content.doneSummary && previous.blockingReason === content.blockingReason &&
    previous.nextPhysicalAction === content.nextPhysicalAction) return task;
  return {...task, recoveryCheckpoint: recoveryCheckpointSchema.parse({
    ...content, version: 1, id: previous?.id ?? id, savedAt, source: 'user', taskId: task.id,
    executionCycleId: task.executionCycle || task.id, taskRevision: task.executionRevision,
  })};
}

/** Reject an editor whose execution or checkpoint has changed while it was open. */
export function sameRecoveryRevision(current: Item, opened: Item): boolean {
  return current.id === opened.id && current.done === opened.done && current.execution === opened.execution &&
    current.executionCycle === opened.executionCycle && current.executionRevision === opened.executionRevision &&
    JSON.stringify(current.recoveryCheckpoint) === JSON.stringify(opened.recoveryCheckpoint);
}
