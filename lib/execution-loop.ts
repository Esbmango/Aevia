import {z} from 'zod';
import type {Item, State} from './life';
import {recoveryStatus} from './task-recovery';

export const executionClockSchema = z.object({
  pauseReason: z.enum(['stuck','pause']).optional(),
  currentStepId: z.string().uuid().nullable(),
  activeSessionId: z.string().uuid().nullable(),
  accumulatedDuration: z.number().int().nonnegative().safe(), // milliseconds in closed intervals
  lastActivityAt: z.string().datetime(),
}).strict();

export const stepSchema = z.object({
  id: z.string().uuid().optional(), // absent only in legacy snapshots
  title: z.string().min(1).max(300),
  done: z.boolean(),
});
export type ExecutionStatus = 'not_started'|'in_progress'|'paused'|'completed'|'cancelled';
export function executionStatus(task: Item): ExecutionStatus {
  if (task.done) return 'completed';
  if (task.execution === 'cancelled') return 'cancelled';
  if (task.execution === 'running') return 'in_progress';
  return task.execution === 'blocked' ? 'paused' : 'not_started';
}
export function newStep(title: string) {
  return {id:crypto.randomUUID(), title, done:false};
}

/** Two clients reading the same untouched legacy row see the same IDs without writing on GET.
 * The original ordinal is used once. After materialization the ID travels with the step. */
export async function identifyLegacySteps(state: State, owner: string): Promise<State> {
  const items = await Promise.all(state.items.map(async task => {
    if (!task.subtasks.some(s => !s.id)) return task;
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(['aetiva.legacy-steps.v1',owner,task.id])));
    const hex = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
    const stem = hex.slice(0,8)+'-'+hex.slice(8,12)+'-8'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,30);
    return {...task,subtasks:task.subtasks.map((s,i) => s.id ? s : {...s,id:stem+i.toString(16).padStart(2,'0')})};
  }));
  const upgraded = {...state,items};
  if (!validExecutionState(upgraded)) throw Error('invalid_execution_checkpoint');
  return upgraded;
}

export function validExecutionData(task: Item): boolean {
  const ids = task.subtasks.flatMap(s => s.id ? [s.id] : []);
  if (new Set(ids).size !== ids.length) return false;
  const clock = task.executionClock;
  if (task.done && task.execution === 'cancelled') return false;
  if (!clock) return task.execution !== 'cancelled';
  if (task.kind !== 'todo' || ids.length !== task.subtasks.length) return false;
  const status = executionStatus(task);
  if (status === 'completed' && task.execution !== 'ready') return false;
  if (clock.pauseReason && status !== 'paused') return false;
  if ((status === 'in_progress') !== (clock.activeSessionId !== null)) return false;
  if (clock.currentStepId === null) return true;
  return (status === 'in_progress' || status === 'paused') &&
    task.subtasks.some(s => s.id === clock.currentStepId && !s.done);
}

export function validExecutionState(state: State): boolean {
  const ids = new Set<string>();
  for (const task of state.items) {
    if (!validExecutionData(task)) return false;
    for (const step of task.subtasks) {
      if (!step.id) continue; // raw legacy export
      if (ids.has(step.id)) return false;
      ids.add(step.id);
    }
  }
  // Historical mission snapshots may repeat across days.
  return Object.values(state.days).every(day => day.missions.every(validExecutionData));
}

export function getRecoveryCheckpoint(task: Item) {
  const status = executionStatus(task);
  const clock = task.executionClock;
  const current = task.subtasks.find(s => s.id && s.id === clock?.currentStepId && !s.done);
  const next = current ?? task.subtasks.find(s => !s.done);
  const manual = recoveryStatus(task) === 'current' && task.recoveryCheckpoint?.nextPhysicalAction.trim();
  const terminal = status === 'completed' || status === 'cancelled';
  const review = !next && task.subtasks.length > 0;
  return {
    taskId:task.id, status, currentStepId:current?.id ?? null,
    completedStepIds:task.subtasks.flatMap(s => s.done && s.id ? [s.id] : []),
    activeSessionId:clock?.activeSessionId ?? null, accumulatedDuration:clock?.accumulatedDuration ?? 0,
    lastActivityAt:clock?.lastActivityAt ?? null,
    suggestedNextAction:terminal ? null : manual || next?.title || (review ? '核对已完成的步骤，再决定是否完成任务。' : task.title),
    suggestionSource:terminal ? 'none' : manual ? 'user_checkpoint' : current ? 'current_step' : next ? 'first_unfinished' : review ? 'review_completion' : 'task_title',
    policyVersion:'execution-next-v1' as const,
  };
}

function requireOpen(task: Item) {
  if (task.kind !== 'todo' || task.done || task.execution === 'cancelled') throw Error('任务已结束或不是待办。');
}
function stamp(task: Item, execution: Item['execution'], stepId: string|null, sessionId: string|null, now: number): Item {
  const previous = task.executionClock;
  const last = previous ? Date.parse(previous.lastActivityAt) : now;
  // Do not double-count if a device clock moves backwards.
  const boundary = Math.max(now, last);
  const elapsed = previous?.activeSessionId ? boundary-last : 0;
  return {...task,execution,executionRevision:task.executionRevision+1,executionClock:{
    currentStepId:stepId,activeSessionId:sessionId,accumulatedDuration:(previous?.accumulatedDuration ?? 0)+elapsed,
    lastActivityAt:new Date(boundary).toISOString(),
  }};
}
function enter(task: Item, stepId: string|null, now: number) {
  if (stepId !== null && !task.subtasks.some(s=>s.id===stepId && !s.done)) throw Error('请选择有效的未完成步骤。');
  return stamp(task,'running',stepId,task.executionClock?.activeSessionId ?? crypto.randomUUID(),now);
}
export function startTask(task: Item, stepId: string|null=task.executionClock?.currentStepId ?? null, now=Date.now()) {
  requireOpen(task);
  if (task.execution === 'blocked') throw Error('请使用恢复操作。');
  if (task.execution === 'running' && task.executionClock && task.executionClock.currentStepId === stepId) return task;
  return enter(task,stepId,now);
}
export function pauseTask(task: Item, now=Date.now(), reason: 'stuck'|'pause'='pause') {
  requireOpen(task);
  if (task.execution !== 'running') throw Error('只有进行中的任务可以暂停。');
  const paused = stamp(task,'blocked',task.executionClock?.currentStepId ?? null,null,now);
  paused.executionClock!.pauseReason = reason;
  return paused;
}
export function resumeTask(task: Item, stepId: string|null=task.executionClock?.currentStepId ?? null, now=Date.now()) {
  requireOpen(task);
  if (task.execution !== 'blocked') throw Error('只有已暂停的任务可以恢复。');
  return enter(task,stepId,now);
}
export function completeStep(task: Item, stepId: string, now=Date.now()) {
  requireOpen(task);
  if (task.execution !== 'running' || task.executionClock?.currentStepId !== stepId ||
      !task.subtasks.some(s => s.id===stepId && !s.done)) throw Error('请先明确开始这一步。');
  return {...stamp(task,'running',null,task.executionClock.activeSessionId,now),
    subtasks:task.subtasks.map(s => s.id===stepId ? {...s,done:true} : s)};
}
/** Manual checklist edits are explicit progress without an implied start or parent completion. */
export function setStepDone(task:Item, id:string, done:boolean, now=Date.now()):Item {
  requireOpen(task);
  const target = task.subtasks.find(s=>s.id===id);
  if (!target) throw Error('步骤已变化，请重新读取。');
  if (target.done===done) return task;
  if (done && task.execution==='running' && task.executionClock?.currentStepId===id) return completeStep(task,id,now);
  const clock = task.executionClock;
  // A legacy running task has no observed session start. Keep its clock unknown until adoption.
  const updated = task.execution==='running' && !clock ? {...task,executionRevision:task.executionRevision+1}
    : stamp(task,task.execution,clock?.currentStepId??null,clock?.activeSessionId??null,now);
  if (clock?.pauseReason && updated.executionClock) updated.executionClock.pauseReason=clock.pauseReason;
  return reconcilePlan({...updated,subtasks:task.subtasks.map(s=>s.id===id?{...s,done}:s)});
}
export function cancelTask(task: Item, now=Date.now()) {
  requireOpen(task);
  return stamp(task,'cancelled',null,null,now);
}
export function completeTask(task: Item, date: string, now=Date.now()): Item {
  requireOpen(task);
  return {...stamp(task,'ready',null,null,now),done:true,completedAt:date};
}

/** Replacing or checking a step can clear its cursor, never transfer it to the new occupant. */
export function reconcilePlan(task: Item): Item {
  const clock = task.executionClock;
  if (!clock?.currentStepId || task.subtasks.some(s=>s.id===clock.currentStepId && !s.done)) return task;
  return {...task,executionClock:{...clock,currentStepId:null}};
}
