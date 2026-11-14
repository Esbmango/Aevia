import {z} from 'zod';
import {digest} from './audit';
import {type Item} from '../life';
import {type EventInput} from './schema';
import {DECOMPOSITION_VERSION} from '../task-decomposition-context';

/** Operational task state works without consent, an unlocked vault, or ML. */
export function transitionTask(task: Item, action: 'start' | 'block' | 'resume'): Item | null {
  if (task.kind !== 'todo' || task.done) return null;
  if (action === 'start' && task.execution !== 'ready' || action === 'block' && task.execution !== 'running' || action === 'resume' && task.execution !== 'blocked') return null;
  return {...task, execution: action === 'block' ? 'blocked' : 'running', executionRevision: task.executionRevision + 1};
}
export const actionLeaseSchema = z.object({userId:z.string().regex(/^u_[a-f0-9]{64}$/), consentRevision:z.number().int().nonnegative(), dataEpoch:z.number().int().nonnegative()}).strict();
export type ActionLease = z.infer<typeof actionLeaseSchema>;
export interface TaskReceipt {
  actionId: string; userId: string; timestamp: string; before?: Item; after: Item;
  // Optional explicit plan approval/undo; references only, never step prose.
  planChange?: {id:string;granularity:'micro'|'balanced'|'coarse';policyVersion?:'local-decomposition-v2'|'local-decomposition-v2.1'|'local-decomposition-v2.2'|'local-decomposition-v2.3'|'local-decomposition-v2.4'};
}
async function eventId(actionId: string, type: string) {
  const hex = await digest(['aetiva.task-action.v1', actionId, type]);
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}
/** Called only after the matching account's task save succeeds. Never infer elapsed work or failure. */
export async function taskActionEvents(receipt: TaskReceipt): Promise<EventInput[]> {
  const {before, after, actionId, timestamp} = receipt;
  if (after.kind !== 'todo') return [];
  const types: EventInput['type'][] = [];
  if (!before) types.push('task_created');
  if (!before?.done && after.done) types.push('task_completed');
  if (before?.done && !after.done) types.push('task_reopened');
  if (before && !before.done && !after.done) {
    if (before.execution === 'ready' && after.execution === 'running') types.push('task_started');
    if (before.execution === 'running' && after.execution === 'blocked') types.push('step_blocked');
    if (before.execution === 'blocked' && after.execution === 'running') types.push('step_resumed');
  }
  const planChanged=receipt.planChange&&before&&!before.done&&!after.done&&
    after.executionRevision===before.executionRevision+1&&
    JSON.stringify(before.subtasks)!==JSON.stringify(after.subtasks)&&
    JSON.stringify({...before,subtasks:[],executionRevision:0})===JSON.stringify({...after,subtasks:[],executionRevision:0});
  if(planChanged)types.push('task_breakdown_modified');
  const at = new Date(timestamp);
  return Promise.all(types.map(async type => ({eventId:await eventId(actionId,type), type, taskId:after.id,
    ...(type.startsWith('step_') ? {stepId:'execution'} : {}), timestamp, source:'user_action' as const,
    ...(type==='task_breakdown_modified'?{breakdownRevision:receipt.planChange!.id,policyVersion:receipt.planChange!.policyVersion??DECOMPOSITION_VERSION}:{}),
    context:{localHour:at.getHours(),utcOffsetMinutes:-at.getTimezoneOffset(),...(type==='task_breakdown_modified'?{granularity:receipt.planChange!.granularity}:{})},
    observation:{scope:'action_only' as const, actionId, cycleId:after.executionCycle || after.id, taskRevision:after.executionRevision},
  })));
}
