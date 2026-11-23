import {newStep,reconcilePlan} from './execution-loop';
import {z} from 'zod';
import {itemSchema,type Item} from './life';
import {digest} from './behavior/audit';
import {decisionTraceSchema, AUDIT_CODES} from './behavior/decision-schema';
import {DECOMPOSITION_VERSION,TASK_TYPES,resolveTaskContext,contextSteps,contextExplanation,type ResolvedTaskContext,type TaskContextInput,type TaskType} from './task-decomposition-context';
export {DECOMPOSITION_VERSION} from './task-decomposition-context';

export const GRANULARITIES = ['micro','balanced','coarse'] as const;
export type Granularity = typeof GRANULARITIES[number];
const text = z.string().trim().min(1).max(300).refine(v=>!/[<>\u0000-\u001f\u007f]/.test(v),'请使用单行纯文本步骤');
const normalized = (value:string) => value.normalize('NFKC').trim().toLocaleLowerCase('en-US');
export const stepsSchema = z.array(text).min(1).max(12).refine(steps=>new Set(steps.map(normalized)).size===steps.length,'步骤不能重复');
export const candidateSchema = z.object({granularity:z.enum(GRANULARITIES),steps:stepsSchema}).strict();
export type BreakdownCandidate = z.infer<typeof candidateSchema>;
export type DecompositionScope = {userId:string;accountEpoch:number};
const scopeSchema = z.object({userId:z.string().regex(/^u_[a-f0-9]{64}$/),accountEpoch:z.number().int().nonnegative()}).strict();
export interface CandidateGenerator {
  kind: 'local_rules'|'llm';
  generate(goal:string, context:{template:TaskType;taskContext:ResolvedTaskContext;signal:AbortSignal}):Promise<unknown>;
}
/** Replaceable selection contract; no behavioral records or trained probabilities in v1. */
export interface DecompositionSelector {select(candidates:BreakdownCandidate[]):Granularity}
export const localSelector:DecompositionSelector = {select:()=> 'balanced'};
export const DECOMPOSITION_CAPABILITIES = Object.freeze({externalLLM:false,personalizedML:false});
export class LocalRulesGenerator implements CandidateGenerator {
  readonly kind='local_rules' as const;
  async generate(_goal:string, context:{template:TaskType;taskContext:ResolvedTaskContext;signal:AbortSignal}) {
    return GRANULARITIES.map(granularity=>({granularity,steps:contextSteps(context.taskContext,granularity)}));
  }
}
const protectedSteps=(task:Item)=>task.subtasks.filter(step=>step.done || (step.id && step.id===task.executionClock?.currentStepId));
const sameScope=(a:DecompositionScope,b:DecompositionScope)=>a.userId===b.userId&&a.accountEpoch===b.accountEpoch;
export const sameDecompositionTask=(a:Item,b:Item)=>JSON.stringify(itemSchema.parse(a))===JSON.stringify(itemSchema.parse(b));
const eligible=(task:Item)=>task.kind==='todo'&&!task.done&&task.execution!=='cancelled'&&!!task.title.trim();
export interface BreakdownPreview {
  source:Item;scope:DecompositionScope;sourceDigest:string;template:TaskType;
  context:ResolvedTaskContext;contextDigest:string;
  candidates:BreakdownCandidate[];selected:Granularity;generator:'local_rules'|'rules_fallback';
}
export const hasPlanEdits=(preview:BreakdownPreview,plan:BreakdownCandidate)=>JSON.stringify(plan)!==JSON.stringify(preview.candidates.find(c=>c.granularity===plan.granularity));
export function switchPreviewGranularity(preview:BreakdownPreview,plan:BreakdownCandidate,granularity:Granularity,discardEdits=false) {
  if(plan.granularity===granularity)return {status:'ready' as const,plan};
  if(hasPlanEdits(preview,plan)&&!discardEdits)return {status:'confirmation_required' as const,plan};
  return {status:'ready' as const,plan:structuredClone(preview.candidates.find(c=>c.granularity===granularity)!)};
}
export function validateCandidates(raw:unknown):BreakdownCandidate[] {
  const value=z.array(candidateSchema).length(3).parse(raw);
  if (new Set(value.map(c=>c.granularity)).size!==3) throw Error('候选粒度无效');
  return value;
}
export async function generateBreakdownPreview(task:Item,scope:DecompositionScope,generator:CandidateGenerator=new LocalRulesGenerator(),timeoutMs=2000,contextInput:TaskContextInput={}):Promise<BreakdownPreview> {
  scopeSchema.parse(scope);
  if(!eligible(task))throw Error('只拆解尚未完成的任务');
  const source=structuredClone(itemSchema.parse(task)),context=resolveTaskContext(source.title,contextInput),template=context.type,controller=new AbortController();
  const generatorContext={template,taskContext:context,signal:controller.signal};
  const expected=validateCandidates(await new LocalRulesGenerator().generate(source.title,generatorContext));
  let timer:ReturnType<typeof setTimeout>|undefined, candidates:BreakdownCandidate[],used:'local_rules'|'rules_fallback'='local_rules';
  try {
    // An external adapter is never invoked, even if optional transfer consent is enabled elsewhere.
    if(generator.kind!=='local_rules')throw Error('External generation disabled');
    candidates=validateCandidates(await Promise.race([generator.generate(source.title,{...generatorContext,taskContext:structuredClone(context)}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Generator timeout')),timeoutMs);})]));
    // v2 explanations attest only to these reproducible strategies, not arbitrary adapter output.
    if(JSON.stringify(candidates)!==JSON.stringify(expected))throw Error('Unverified local strategy');
  } catch {
    used='rules_fallback';candidates=expected;
  } finally {clearTimeout(timer);controller.abort();}
  const completed=new Set(protectedSteps(source).map(s=>normalized(s.title)));
  // Replanning offers only remaining template steps; never ask users to redo a saved completion.
  candidates=validateCandidates(candidates.map(c=>({...c,steps:c.steps.filter(s=>!completed.has(normalized(s)))})));
  return {source,scope:{...scope},sourceDigest:await digest(source),template,context,contextDigest:await digest(context),candidates,selected:localSelector.select(candidates),generator:used};
}

/** An ephemeral extension of DecisionTrace; never accepted by the encrypted history schema. */
export const decompositionTraceSchema=decisionTraceSchema.pick({schemaVersion:true,decisionId:true,timestamp:true,userId:true}).extend({
  type:z.literal('task_decomposition'),mechanism:z.literal('rule'),version:z.literal(DECOMPOSITION_VERSION),
  featureSchemaVersion:z.literal('decomposition-features-v2'),
  scope:scopeSchema.extend({taskId:z.string().min(1).max(100),cycleId:z.string().min(1).max(100),taskRevision:z.number().int().nonnegative()}).strict(),
  authorization:z.object({mode:z.literal('explicit_task_request'),behaviorHistoryUsed:z.literal(false),persisted:z.literal(false)}).strict(),
  provenance:z.object({source:z.literal('ordinary_task'),digest:z.string().regex(/^[a-f0-9]{64}$/),contextDigest:z.string().regex(/^[a-f0-9]{64}$/),windowStart:z.string().datetime(),windowEnd:z.string().datetime(),generator:z.enum(['local_rules','rules_fallback'])}).strict(),
  featureInputs:z.object({template:z.enum(TASK_TYPES),suggestedType:z.enum(TASK_TYPES),classification:z.enum(['title_keyword','user_override','uncertain']),timeScope:z.enum(['unspecified','short','session','open']),strategy:z.enum(['context-v1','legacy-v1','inspect-v1','bounded-v1','scoped-v1']),outcomeProvided:z.boolean(),blockerProvided:z.boolean(),completedSteps:z.number().int().min(0).max(100),edited:z.boolean(),selection:z.enum(GRANULARITIES)}).strict(),
  missingFeatures:z.tuple([z.literal('validated_personalized_model')]),
  excludedFeatures:z.tuple([z.literal('behavioral_history'),z.literal('checkpoint_prose'),z.literal('raw_task_text_in_audit')]),
  output:z.object({granularity:z.enum(GRANULARITIES),stepCount:z.number().int().min(1).max(12),planDigest:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),
  reliability:z.object({status:z.literal('not_applicable'),calibration:z.literal('not_applicable')}).strict(),
  explanation:z.object({code:z.enum(['local_template','edited_by_user']),text:z.string().min(1).max(800)}).strict(),
  transfer:z.literal('none'),userOverride:z.literal(null),
  audit:z.object({status:z.literal('passed'),validatorVersion:z.literal('decomposition-audit-v2'),codes:z.array(z.enum(AUDIT_CODES)).length(0)}).strict(),
}).strict();
export type DecompositionTrace=z.infer<typeof decompositionTraceSchema>;
function assertPreview(preview:BreakdownPreview,task:Item,scope:DecompositionScope) {
  scopeSchema.parse(scope);
  if(!eligible(task)||!sameScope(preview.scope,scope)||!sameDecompositionTask(task,preview.source))throw Error('任务或账号已变化，请保留输入并重新预览');
}
export async function createDecompositionTrace(preview:BreakdownPreview,candidate:BreakdownCandidate,task:Item,scope:DecompositionScope,decisionId:string,timestamp:string):Promise<DecompositionTrace> {
  assertPreview(preview,task,scope);const plan=candidateSchema.parse(candidate);
  const context=resolveTaskContext(task.title,preview.context.input);
  if(preview.sourceDigest!==await digest(itemSchema.parse(task))||preview.template!==context.type||preview.contextDigest!==await digest(context)||JSON.stringify(context)!==JSON.stringify(preview.context))throw Error('来源校验失败');
  const completed=protectedSteps(task);
  if(completed.length+plan.steps.length>100||plan.steps.some(s=>completed.some(done=>normalized(done.title)===normalized(s))))throw Error('请保留已完成步骤，避免重复或超过 100 个子任务');
  const original=contextSteps(context,plan.granularity).filter(s=>!completed.some(done=>normalized(done.title)===normalized(s)));
  const edited=JSON.stringify(plan.steps)!==JSON.stringify(original);
  return decompositionTraceSchema.parse({schemaVersion:1,decisionId,timestamp,userId:scope.userId,type:'task_decomposition',mechanism:'rule',version:DECOMPOSITION_VERSION,
    featureSchemaVersion:'decomposition-features-v2',scope:{...scope,taskId:task.id,cycleId:task.executionCycle||task.id,taskRevision:task.executionRevision},
    authorization:{mode:'explicit_task_request',behaviorHistoryUsed:false,persisted:false},
    provenance:{source:'ordinary_task',digest:preview.sourceDigest,contextDigest:preview.contextDigest,windowStart:timestamp,windowEnd:timestamp,generator:preview.generator},
    featureInputs:{template:context.type,suggestedType:context.suggestedType,classification:context.classification,timeScope:context.timeScope,strategy:context.strategy,outcomeProvided:!!context.input.expectedOutcome,blockerProvided:!!context.input.blocker,completedSteps:task.subtasks.filter(step=>step.done).length,edited,selection:plan.granularity},
    missingFeatures:['validated_personalized_model'],excludedFeatures:['behavioral_history','checkpoint_prose','raw_task_text_in_audit'],
    output:{granularity:plan.granularity,stepCount:plan.steps.length,planDigest:await digest(plan)},reliability:{status:'not_applicable',calibration:'not_applicable'},
    explanation:{code:edited?'edited_by_user':'local_template',text:contextExplanation(context,edited)},
    transfer:'none',userOverride:null,audit:{status:'passed',validatorVersion:'decomposition-audit-v2',codes:[]}});
}
export async function validateDecompositionTrace(raw:unknown,preview:BreakdownPreview,candidate:BreakdownCandidate,task:Item,scope:DecompositionScope,now=Date.now()):Promise<DecompositionTrace|null> {
  try {
    const trace=decompositionTraceSchema.parse(raw),age=now-Date.parse(trace.timestamp);
    if(age<0||age>15*60_000)return null;
    const actual=await createDecompositionTrace(preview,candidate,task,scope,trace.decisionId,trace.timestamp);
    return JSON.stringify(trace)===JSON.stringify(actual)?actual:null;
  } catch {return null;}
}
export interface PlanUndo {scope:DecompositionScope;before:Item;applied:Item;decisionId:string;granularity:Granularity;policyVersion:DecompositionTrace['version']}
export async function applyApprovedPlan(task:Item,scope:DecompositionScope,preview:BreakdownPreview,candidate:BreakdownCandidate,trace:unknown,approved:boolean,now=Date.now()):Promise<{task:Item;undo:PlanUndo}> {
  if(!approved)throw Error('需要先预览并明确确认');
  const valid=await validateDecompositionTrace(trace,preview,candidate,task,scope,now);
  if(!valid)throw Error('方案依据已失效，原任务未修改，请重新预览');
  const plan=candidateSchema.parse(candidate);
  const updated=reconcilePlan({...task,subtasks:[...protectedSteps(task).map(s=>({...s})),...plan.steps.map(newStep)],executionRevision:task.executionRevision+1});
  return {task:updated,undo:{scope:{...scope},before:structuredClone(task),applied:structuredClone(updated),decisionId:valid.decisionId,granularity:valid.output.granularity,policyVersion:valid.version}};
}
/** Session-only undo. Any subsequent mutation invalidates the exact applied snapshot. */
export function undoApprovedPlan(task:Item,scope:DecompositionScope,receipt:PlanUndo):Item {
  const {before,applied}=receipt;
  if(!eligible(task)||!sameScope(scope,receipt.scope)||before.id!==task.id||
    !sameDecompositionTask(task,applied))throw Error('任务、版本或执行进度已变化，不能撤销；请手动调整步骤');
  return {...before,executionRevision:task.executionRevision+1};
}
