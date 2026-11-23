import {itemSchema,type Item} from './life';
import {startTask,resumeTask,pauseTask,completeStep,reconcilePlan,validExecutionData} from './execution-loop';
import {digest} from './behavior/audit';
import {recoveryStatus} from './task-recovery';
import {sameDecompositionTask,applyApprovedPlan,type BreakdownPreview,type BreakdownCandidate,type DecompositionTrace,type DecompositionScope} from './task-decomposition';

export interface StepCursor {scope:DecompositionScope;source:Item;index:number;started:boolean}
export type RefinementKind='step'|'recovery';
export interface PlanEvidence {preview:BreakdownPreview;candidate:BreakdownCandidate;trace:DecompositionTrace}
const scopeMatches=(a:DecompositionScope,b:DecompositionScope)=>a.userId===b.userId&&a.accountEpoch===b.accountEpoch;
export function validExecutionUpdate(before:Item,after:Item):boolean {
  const unchanged=(t:Item)=>({...t,subtasks:[],executionClock:undefined,execution:'ready' as const,executionRevision:0});
  return before.kind==='todo'&&!before.done&&before.execution!=='cancelled'&&after.executionRevision===before.executionRevision+1&&
    validExecutionData(after)&&itemSchema.safeParse(after).success&&sameDecompositionTask(unchanged(before),unchanged(after));
}
export function nextStepIndex(task:Item,after=-1):number {
  if(task.kind!=='todo'||task.done||task.execution==='cancelled')return -1;
  const indices=task.subtasks.flatMap((step,index)=>step.done?[]:[index]);return indices.find(i=>i>after)??indices[0]??-1;
}
export function stepCursor(task:Item,scope:DecompositionScope,index=nextStepIndex(task),started=false):StepCursor {
  if(!/^u_[a-f0-9]{64}$/.test(scope.userId)||!Number.isSafeInteger(scope.accountEpoch)||scope.accountEpoch<0||task.kind!=='todo'||task.done||task.execution==='cancelled'||!Number.isInteger(index)||index<0||!task.subtasks[index]||task.subtasks[index].done)throw Error('请选择一个尚未完成的步骤');
  return {source:structuredClone(task),scope:{...scope},index,started};
}
export function cursorCurrent(task:Item,scope:DecompositionScope,cursor:StepCursor):boolean {
  return scopeMatches(scope,cursor.scope)&&sameDecompositionTask(task,cursor.source)&&!task.done&&!!task.subtasks[cursor.index]&&!task.subtasks[cursor.index].done;
}
/** View derivation only; never persists or guesses a restored execution position. */
export function flowPresentation(task:Item,scope:DecompositionScope,cursor:StepCursor|null) {
  const saved = task.executionClock?.currentStepId;
  const savedIndex = saved ? task.subtasks.findIndex(s=>s.id===saved && !s.done) : -1;
  const local=cursor&&cursorCurrent(task,scope,cursor)?cursor:null;
  const selected=local ? {...local,started:task.executionClock ? task.execution==='running'&&local.index===savedIndex : local.started} :
    savedIndex>=0 ? stepCursor(task,scope,savedIndex,task.execution==='running') : null;
  const index=selected?.index??nextStepIndex(task);
  return {selected,index,active:!!selected?.started&&task.execution==='running',
    needsSelection:task.execution==='running'&&!selected&&index>=0};
}
export function executeStep(task:Item,scope:DecompositionScope,cursor:StepCursor,action:'start'|'complete'|'block'|'stuck'):Item {
  if(!cursorCurrent(task,scope,cursor))throw Error('任务或账号已变化，请重新选择步骤');
  const id=task.subtasks[cursor.index].id;
  if(!id)throw Error('请重新加载以核对步骤标识。');
  if(action==='start')return task.execution==='blocked'?resumeTask(task,id):startTask(task,id);
  if(!cursor.started||task.execution!=='running'||task.executionClock?.currentStepId!==id)throw Error('请先明确开始这一步');
  if(action==='block'||action==='stuck')return pauseTask(task,Date.now(),action==='stuck'?'stuck':'pause');
  return completeStep(task,id);
}
/** Exact action remains visible and is passed only to the local scoped rules. */
export function refinementAction(cursor:StepCursor,kind:RefinementKind):string {
  const task=cursor.source;
  if(!cursorCurrent(task,cursor.scope,cursor))throw Error('Invalid step');
  if(kind==='recovery'&&(recoveryStatus(task)!=='current'||!task.recoveryCheckpoint?.nextPhysicalAction.trim()))throw Error('请先核对并保存当前恢复点');
  return kind==='recovery'?task.recoveryCheckpoint!.nextPhysicalAction:task.subtasks[cursor.index].title;
}
export function refinementTask(cursor:StepCursor,kind:RefinementKind):Item {
  const action=refinementAction(cursor,kind),task=cursor.source;
  if(action.length>300||!action.trim()||/[<>\u0000-\u001f\u007f]/.test(action))throw Error('完整原行动超出 300 字或不是单行纯文本；未截断、未生成方案。请保留原文，手动编辑步骤或恢复点后重试。');
  return itemSchema.parse({id:task.id,kind:'todo',title:'当前行动（仅本地细化）',execution:'blocked',executionRevision:task.executionRevision,executionCycle:task.executionCycle});
}
export interface RefinementUndo {scope:DecompositionScope;before:Item;after:Item}
export async function approveRefinement(task:Item,scope:DecompositionScope,cursor:StepCursor,kind:RefinementKind,evidence:PlanEvidence,approved:boolean){
  if(!approved||!cursorCurrent(task,scope,cursor))throw Error('任务或账号已变化；未覆盖新内容');
  const derived=refinementTask(cursor,kind);
  if(evidence.preview.context.input.scopedAction!==refinementAction(cursor,kind))throw Error('细化来源不匹配，原行动和限制必须完整保留');
  // Validate the local rule trace, scope and explicit user approval again.
  const plan=await applyApprovedPlan(derived,scope,evidence.preview,evidence.candidate,evidence.trace,true);
  const subtasks=task.subtasks.map(s=>({...s}));
  subtasks.splice(cursor.index,kind==='step'?1:0,...plan.task.subtasks.map(s=>({...s,done:false})));
  if(subtasks.length>100)throw Error('步骤超过上限；原计划保留');
  const updated=reconcilePlan({...task,subtasks,executionRevision:task.executionRevision+1});
  // Privacy-safe source binding complements the derived-goal decomposition trace; ephemeral only.
  const reference={taskDigest:await digest(task),taskId:task.id,taskRevision:task.executionRevision,stepIndex:cursor.index,source:kind==='step'?'current_step':'user_saved_next_action',decisionId:evidence.trace.decisionId};
  return {task:updated,reference,undo:{scope:{...scope},before:structuredClone(task),after:structuredClone(updated)} satisfies RefinementUndo};
}
export function undoRefinement(task:Item,scope:DecompositionScope,undo:RefinementUndo):Item {
  if(!scopeMatches(scope,undo.scope)||!sameDecompositionTask(task,undo.after))throw Error('任务已变化，不能撤销覆盖新的进度；请手动调整');
  return {...undo.before,executionRevision:task.executionRevision+1};
}
