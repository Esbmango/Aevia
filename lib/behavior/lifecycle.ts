import {z} from 'zod';
import {pauseTask,resumeTask,startTask} from '../execution-loop';
import {digest} from './audit';
import {type Item} from '../life';
import {type EventInput} from './schema';
import {DECOMPOSITION_VERSION} from '../task-decomposition-context';

/** Operational task state works without consent, an unlocked vault, or ML. */
export function transitionTask(task: Item, action: 'start' | 'block' | 'resume'): Item | null {
  if (task.kind !== 'todo' || task.done) return null;
  if (action === 'start' && task.execution !== 'ready' || action === 'block' && task.execution !== 'running' || action === 'resume' && task.execution !== 'blocked') return null;
  if (task.execution === 'cancelled') return null;
  if (action === 'block') return pauseTask(task);
  return action === 'resume' ? resumeTask(task) : startTask(task);
}
export const actionLeaseSchema = z.object({userId:z.string().regex(/^u_[a-f0-9]{64}$/), consentRevision:z.number().int().nonnegative(), dataEpoch:z.number().int().nonnegative()}).strict();
export type ActionLease = z.infer<typeof actionLeaseSchema>;
export interface TaskReceipt {
  actionId: string; userId: string; timestamp: string; before?: Item; after: Item;
  // Optional explicit plan approval/undo; references only, never step prose.
  planChange?: {id:string;granularity:'micro'|'balanced'|'coarse';policyVersion?:'local-decomposition-v2'|'local-decomposition-v2.1'|'local-decomposition-v2.2'|'local-decomposition-v2.3'|'local-decomposition-v2.4'};
}
export async function committedActionId(accountId:string, revision:number, taskId:string) {
  return receiptId(['aetiva.commit.v1',accountId,revision,taskId]);
}
async function receiptId(parts:unknown[]) {
  const hex = await digest(parts);
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}
/** Called only after the matching account's task save succeeds. Never infer elapsed work or failure. */
export async function taskActionEvents(receipt: TaskReceipt): Promise<EventInput[]> {
  const {before, after, actionId, timestamp} = receipt;
  if (after.kind !== 'todo') return [];
  const types: EventInput['type'][] = [];
  const stepIds = new Map<EventInput['type'],string>();
  if (!before) types.push('task_created');
  if (!before?.done && after.done) types.push('task_completed');
  if (before?.done && !after.done) types.push('task_reopened');
  if (before && !before.done && !after.done) {
    if (before.execution === 'ready' && after.execution === 'running') types.push('task_started');
    if (before.execution === 'running' && after.execution === 'blocked') {
      types.push('task_paused');
      const step = after.executionClock?.currentStepId;
      if (step && after.executionClock?.pauseReason === 'stuck') {
        types.push('step_blocked'); stepIds.set('step_blocked',step);
      }
    }
    if (before.execution === 'blocked' && after.execution === 'running') {
      types.push('task_resumed');
      const step = after.executionClock?.currentStepId;
      if(step)stepIds.set('task_resumed',step);
      if (step && before.executionClock?.pauseReason === 'stuck' && step === before.executionClock.currentStepId) {
        types.push('step_resumed'); stepIds.set('step_resumed',step);
      }
    }
    const pointer = after.executionClock?.currentStepId;
    if (!receipt.planChange && before.id===after.id && before.executionCycle===after.executionCycle &&
        after.executionRevision===before.executionRevision+1 && after.execution==='running' &&
        pointer && pointer!==before.executionClock?.currentStepId && after.executionClock?.activeSessionId &&
        before.subtasks.some(s=>s.id===pointer&&!s.done) && after.subtasks.some(s=>s.id===pointer&&!s.done)) {
      types.push('step_started'); stepIds.set('step_started',pointer);
    }
    const completed = after.subtasks.filter(s => s.id && s.done && before.subtasks.some(old=>old.id===s.id && !old.done));
    // A single explicit completion. Bulk restoration/import is not an observed work action.
    if (completed.length===1 && !receipt.planChange) {
      types.push('step_completed'); stepIds.set('step_completed',completed[0].id!);
    }
  }
  // A confirmed refinement may clear (or undo may restore) only the selected pointer.
  const unchangedPlanFields=(item:Item)=>({...item,subtasks:[],executionRevision:0,executionClock:item.executionClock?{...item.executionClock,currentStepId:null}:undefined});
  const planChanged=receipt.planChange&&before&&!before.done&&!after.done&&
    after.executionRevision===before.executionRevision+1&&
    JSON.stringify(before.subtasks)!==JSON.stringify(after.subtasks)&&
    JSON.stringify(unchangedPlanFields(before))===JSON.stringify(unchangedPlanFields(after));
  if(planChanged) {
    types.push('task_breakdown_modified');
    const first = after.subtasks.find(s=>s.id&&!s.done&&!before!.subtasks.some(old=>old.id===s.id));
    if(first?.id && !receipt.planChange!.id.endsWith(':undo'))stepIds.set('task_breakdown_modified',first.id);
  }
  const at = new Date(timestamp);
  return Promise.all(types.map(async type => ({eventId:await receiptId(['aetiva.task-action.v1',actionId,type]), type, taskId:after.id,
    ...(stepIds.has(type) ? {stepId:stepIds.get(type)} : {}), timestamp, source:'user_action' as const,
    ...(type==='task_breakdown_modified'?{breakdownRevision:receipt.planChange!.id,decisionTraceId:receipt.planChange!.id.split(':')[0],policyVersion:receipt.planChange!.policyVersion??DECOMPOSITION_VERSION}:{}),
    context:{localHour:at.getHours(),utcOffsetMinutes:-at.getTimezoneOffset(),...(type==='task_breakdown_modified'?{granularity:receipt.planChange!.granularity}:{})},
    observation:{scope:'action_only' as const, actionId, cycleId:after.executionCycle || after.id, taskRevision:after.executionRevision},
  })));
}
