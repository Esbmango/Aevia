"use client";
import {useEffect,useRef,useState} from 'react';
import type {Item} from '@/lib/life';
import {useChoiceExposure} from './use-visible-decision';
import type {ChoiceScope} from '@/lib/behavior/choice-contract';
import {Button} from './ui/button';
import {Input} from './ui/input';
import {TASK_TYPES,TASK_TYPE_LABELS,taskContextSchema,type TaskContext} from '@/lib/task-decomposition-context';
import {GRANULARITIES,applyApprovedPlan,createDecompositionTrace,generateBreakdownPreview,sameDecompositionTask,undoApprovedPlan,hasPlanEdits,switchPreviewGranularity,
  type BreakdownPreview,type BreakdownCandidate,type DecompositionScope,type DecompositionTrace,type Granularity,type PlanUndo} from '@/lib/task-decomposition';

export type Revision = {id:string;granularity:Granularity;policyVersion?:DecompositionTrace['version']};
const labels={micro:'Micro · 微步骤',balanced:'Balanced · 均衡',coarse:'Coarse · 粗步骤'};
type ContextDraft={taskType:TaskContext['taskType'];minutes:string;detailKind:'outcome'|'blocker';detail:string};
const emptyContext:ContextDraft={taskType:'auto',minutes:'',detailKind:'outcome',detail:''};
const parseContext=(draft:ContextDraft,scopedAction?:string)=>taskContextSchema.safeParse({taskType:draft.taskType,scopedAction,...(draft.minutes.trim()?{availableMinutes:Number(draft.minutes)}:{}),
  expectedOutcome:draft.detailKind==='outcome'?draft.detail:'',blocker:draft.detailKind==='blocker'?draft.detail:''});
export function TaskDecomposition({task,busy,accountId,accountEpoch,onSave,autoPreview=false,approvalHint,initialGranularity,scopedAction}:{task:Item;busy:boolean;accountId:string;accountEpoch:number;autoPreview?:boolean;approvalHint?:string;initialGranularity?:Granularity;scopedAction?:string;
  onSave:(opened:Item,updated:Item,revision:Revision,evidence?:{preview:BreakdownPreview;candidate:BreakdownCandidate;trace:DecompositionTrace})=>Promise<boolean>}) {
  const scope:DecompositionScope={userId:accountId,accountEpoch};
  const [preview,setPreview]=useState<BreakdownPreview|null>(null),[plan,setPlan]=useState<BreakdownCandidate|null>(null);
  const [offer,setOffer]=useState<ChoiceScope|null>(null);
  const offeredPreview=useRef<BreakdownPreview|null>(null);
  const [traced,setTraced]=useState<{trace:DecompositionTrace;input:string}|null>(null);
  const [undo,setUndo]=useState<PlanUndo|null>(null),[working,setWorking]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [contextDraft,setContextDraft]=useState<ContextDraft>(emptyContext);
  const [replace,setReplace]=useState<Granularity|'context'|null>(null);
  const blocked=busy||working;
  const pending=useRef(false),generation=useRef(0),live=useRef({task,accountId,accountEpoch});
  live.current={task,accountId,accountEpoch};
  useEffect(()=>()=>{generation.current++;},[]);
  useEffect(()=>{generation.current++;setPreview(null);setPlan(null);setTraced(null);setUndo(null);setError('');setNotice('');setContextDraft(emptyContext);setReplace(null);},[accountId,accountEpoch,task.id]);
  const visible=preview?.scope.userId===accountId&&preview.scope.accountEpoch===accountEpoch&&preview.source.id===task.id;
  const stale=!!visible&&!!preview&&!sameDecompositionTask(task,preview.source);
  const input=JSON.stringify(plan);
  const contextValue=parseContext(contextDraft,scopedAction);
  const contextChanged=!!preview&&(!contextValue.success||JSON.stringify(contextValue.data)!==JSON.stringify(preview.context.input));
  const trace=visible&&!stale&&!contextChanged&&traced?.input===input?traced.trace:null;
  const eligibleOffer=visible&&!stale&&!contextChanged&&offer?.userId===accountId?offer:null;
  const exposure=useChoiceExposure(eligibleOffer,plan?.granularity===eligibleOffer?.offer.offered && !trace?.featureInputs.edited);
  const undoVisible=undo?.scope.userId===accountId&&undo.scope.accountEpoch===accountEpoch&&undo.applied.id===task.id;
  useEffect(()=>{
    let current=true;setTraced(null);
    if(!preview||!plan||!visible||stale)return;
    void createDecompositionTrace(preview,plan,task,{userId:accountId,accountEpoch},crypto.randomUUID(),new Date().toISOString())
      .then(trace=>{if(current){setTraced({trace,input});setError('');
        if(offeredPreview.current===preview && !scopedAction && !initialGranularity && !trace.featureInputs.edited && plan.granularity===preview.selected){
          offeredPreview.current=null;
          setOffer({decisionId:trace.decisionId,userId:trace.userId,taskId:task.id,cycleId:trace.scope.cycleId,
            taskRevision:task.executionRevision,policyVersion:trace.version,offer:{area:'granularity',offered:preview.selected,
              candidates:['micro','balanced','coarse'],decidedAt:trace.timestamp}});
        }}})
      .catch(()=>{if(current)setError('请使用 1–12 个不重复的纯文本步骤；已完成步骤无需再次加入。');});
    return()=>{current=false;};
  },[preview,plan,task,accountId,accountEpoch,visible,stale,input]);
  function active(at:number,opened:Item) {const latest=live.current;return generation.current===at&&latest.accountId===accountId&&latest.accountEpoch===accountEpoch&&sameDecompositionTask(latest.task,opened);}
  async function generate() {
    if(pending.current||busy||task.done)return;
    const parsed=parseContext(contextDraft,scopedAction);
    if(!parsed.success){setError('可用时间请填 1–480 的整数分钟；描述限 160 字单行纯文本，也可以全部跳过。');return;}
    pending.current=true;setWorking(true);setError('');const at=++generation.current;
    try {
      const result=await generateBreakdownPreview(task,scope,undefined,undefined,parsed.data);
      if(!active(at,task))return;
      const selected=plan?.granularity??initialGranularity??result.selected;
      offeredPreview.current=!plan?result:null;setOffer(null);
      setPreview(result);setPlan(structuredClone(result.candidates.find(c=>c.granularity===selected)!));setNotice('');setReplace(null);
    } catch {if(active(at,task))setError('暂时无法生成预览。原任务未修改，可以稍后重试。');}
    finally {pending.current=false;setWorking(false);}
  }
  function edit(steps:string[]) {if(plan){setReplace(null);setTraced(null);setPlan({...plan,steps});}}
  useEffect(()=>{if(autoPreview)void generate();},[autoPreview]);
  function select(granularity:Granularity,discardEdits=false) {
    if(!preview||!plan)return;
    if(granularity===plan.granularity){setReplace(null);return;}
    const change=switchPreviewGranularity(preview,plan,granularity,discardEdits);
    if(change.status==='confirmation_required'){setReplace(granularity);return;}
    setReplace(null);setTraced(null);setError('');setPlan(change.plan);
  }
  function updateContext(){if(preview&&plan&&hasPlanEdits(preview,plan)){setReplace('context');return;}void generate();}
  function changeContext(patch:Partial<ContextDraft>){setReplace(null);setContextDraft(draft=>({...draft,...patch}));}
  async function commit(revert=false) {
    if(pending.current||busy)return;
    const opened=task,at=generation.current;
    pending.current=true;setWorking(true);setError('');
    try {
      if(revert) {
        if(!undo||!undoVisible)throw Error('没有可撤销的方案');
        const updated=undoApprovedPlan(task,scope,undo);
        if(!active(at,opened))return;
        if(!await onSave(opened,updated,{id:undo.decisionId+':undo',granularity:undo.granularity,policyVersion:undo.policyVersion}))throw Error('撤销未保存，当前步骤和撤销入口仍保留，请重试。');
        if(generation.current!==at)return;setUndo(null);setNotice('已按原始快照撤销本次拆解。');
      } else {
        if(!preview||!plan||!trace||replace)throw Error('请先检查并预览有效方案');
        const result=await applyApprovedPlan(task,scope,preview,plan,trace,true);
        if(!active(at,opened))return;
        if(!await onSave(opened,result.task,{id:trace.decisionId,granularity:plan.granularity,policyVersion:trace.version},{preview,candidate:plan,trace}))throw Error('确认未保存，编辑内容仍保留，请检查连接后重试。');
        exposure.respond({kind:'applied',selected:plan.granularity,approvalId:trace.decisionId});
        if(generation.current!==at)return;setUndo(result.undo);setPreview(null);setTraced(null);setNotice('步骤已保存；任务状态、恢复点原文和积分均保留。');
      }
    } catch(e) {if(generation.current===at)setError(e instanceof Error?e.message:'未保存，原任务保留');}
    finally {pending.current=false;setWorking(false);}
  }
  if(task.kind!=='todo'||task.done)return null;
  return <section className="task-decomposition" aria-label={'任务拆解 · '+task.title}>
    {!visible&&<Button variant="ghost" disabled={blocked} onClick={()=>void generate()}>{working?'准备本地预览…':'把这件事变小'}</Button>}
    {visible&&preview&&plan&&<div className="decomposition-preview">
      <div className="decomposition-heading"><h4>拆解下一步</h4><span className="meta">本地规则 · 未保存</span></div>
      <p className="meta">{approvalHint??`只替换未完成步骤，保留 ${task.subtasks.filter(s=>s.done).length} 个已完成步骤。也可以保留原任务，不必拆分。`}</p>
      <p className="meta">预览只在本页；确认后步骤作为普通任务内容同步，不属于加密行为数据。没有调用模型，也不读取行为历史。</p>
      {!scopedAction&&<details className="decomposition-context"><summary>调整上下文（可选） · {TASK_TYPE_LABELS[preview.context.type]}</summary>
        <fieldset disabled={blocked||stale}>
          <label>任务类型<select aria-label="任务类型" value={contextDraft.taskType} onChange={e=>changeContext({taskType:e.target.value as ContextDraft['taskType']})}>
            <option value="auto">自动规则 · {TASK_TYPE_LABELS[preview.context.suggestedType]}</option>{TASK_TYPES.map(type=><option key={type} value={type}>{TASK_TYPE_LABELS[type]}</option>)}
          </select></label>
          <label>当前可用时间（分钟，可跳过）<Input aria-label="当前可用时间" type="number" min={1} max={480} step={1} placeholder="不限" value={contextDraft.minutes} onChange={e=>changeContext({minutes:e.target.value})}/></label>
          <label>补充一句（可跳过）<select aria-label="补充信息类型" value={contextDraft.detailKind} onChange={e=>changeContext({detailKind:e.target.value as ContextDraft['detailKind']})}><option value="outcome">预期成果</option><option value="blocker">当前阻碍</option></select>
            <Input aria-label="预期成果或阻碍" maxLength={160} placeholder="只填写你希望用于这次拆解的信息" value={contextDraft.detail} onChange={e=>changeContext({detail:e.target.value})}/></label>
          <p className="meta">这些设置仅保留在本页；如果描述出现在你确认的步骤中，该步骤会随普通任务同步。不会采集为行为特征。</p>
          <Button variant="ghost" onClick={updateContext} disabled={!contextChanged}>更新本地预览</Button>
        </fieldset>
      </details>}
      {contextChanged&&<p role="status">上下文已修改，请更新预览后再确认步骤。</p>}
      {replace&&<div role="group" aria-label="更换方案确认" className="decomposition-replace"><p>当前步骤有未保存编辑。{replace==='context'?'按新上下文生成':'切换粒度'}会替换这些编辑，原任务仍不变。</p><Button variant="ghost" disabled={blocked||stale} onClick={()=>{if(replace==='context')void generate();else select(replace,true);}}>放弃步骤编辑并{replace==='context'?'更新预览':'切换粒度'}</Button><Button variant="ghost" disabled={blocked} onClick={()=>setReplace(null)}>保留当前编辑</Button></div>}
      <fieldset disabled={blocked||stale}>
        <legend className="sr-only">选择步骤粒度</legend>
        {eligibleOffer&&<div ref={exposure.element} className="meta">本地规则建议 · {labels[preview.selected]}。可选其他粒度。</div>}
        <div className="decomposition-options" role="group" aria-label="步骤粒度">{GRANULARITIES.map(g=><Button key={g} variant="ghost" aria-pressed={g===plan.granularity} onClick={()=>select(g)}>{labels[g]}</Button>)}</div>
        <details className="inline-note"><summary>说明</summary><p className="meta">Micro 的首个动作旨在约 2 分钟内开始；不承诺完成时间，也不要求本轮完成全部步骤。</p></details>
        <ol className="decomposition-steps">{plan.steps.map((step,i)=><li key={i}>
          <Input aria-label={'步骤 '+(i+1)} maxLength={300} value={step} onChange={e=>edit(plan.steps.map((s,j)=>j===i?e.target.value:s))}/>
          <div className="decomposition-step-actions">
            <Button variant="ghost" aria-label={'上移步骤 '+(i+1)} disabled={i===0} onClick={()=>{const next=[...plan.steps];[next[i-1],next[i]]=[next[i],next[i-1]];edit(next);}}>↑</Button>
            <Button variant="ghost" aria-label={'下移步骤 '+(i+1)} disabled={i===plan.steps.length-1} onClick={()=>{const next=[...plan.steps];[next[i+1],next[i]]=[next[i],next[i+1]];edit(next);}}>↓</Button>
            <Button variant="ghost" aria-label={'删除步骤 '+(i+1)} onClick={()=>edit(plan.steps.filter((_,j)=>j!==i))}>移除</Button>
          </div>
        </li>)}</ol>
        <Button variant="ghost" disabled={plan.steps.length>=12} onClick={()=>edit([...plan.steps,''])}>＋ 添加步骤</Button>
      </fieldset>
      <details><summary>与原步骤比较</summary><p className="meta">已完成步骤保持原样。以下未完成步骤会在确认后替换：</p><ul>{preview.source.subtasks.filter(s=>!s.done).map((s,i)=><li key={i}>{s.title}</li>)}</ul>{!preview.source.subtasks.some(s=>!s.done)&&<p className="meta">原任务没有未完成的子步骤。</p>}</details>
      {trace&&<details><summary>为什么是这份方案？</summary><p>{trace.explanation.text}</p><p>使用当前任务、主动提供的上下文、粒度与编辑，不读取行为历史。本次审计只在页面内存，技术记录不含补充描述或步骤正文。</p><p>确认步骤会走普通任务同步；只有原有行为采集授权开启且 Vault 解锁时，才可能记录不含步骤正文或新增上下文的变更事件。</p><details><summary>技术审计（无任务正文）</summary><pre>{JSON.stringify(trace,null,2)}</pre></details></details>}
      {preview.generator==='rules_fallback'&&<p className="meta">生成器不可用，已使用本地保底模板。</p>}
      {stale&&<p role="status">任务已变化，这份预览不能直接覆盖新内容。输入仍在这里；请保留编辑内容后重新预览。</p>}
      <div className="toolbar"><Button variant="ghost" disabled={blocked||!trace||stale||!!replace} onClick={()=>void commit()}>{working?'正在保存…':'确认使用这些步骤'}</Button><Button variant="ghost" disabled={blocked} onClick={()=>{exposure.respond({kind:'dismissed'});generation.current++;setPreview(null);setPlan(null);setTraced(null);setError('');setReplace(null);setContextDraft(emptyContext);setNotice('已保留原任务，没有记录失败或扣分。');}}>保留原任务</Button></div>
    </div>}
    {undoVisible&&<div className="decomposition-undo"><Button variant="ghost" disabled={blocked||!!visible} onClick={()=>void commit(true)}>撤销本次拆解</Button><details className="inline-note"><summary>说明</summary><p className="meta">只在任务与版本完全未变化时撤销。后续执行或修改后不可撤销。撤销入口仅保留在当前页面；刷新或离开后可手动编辑步骤。</p></details></div>}
    {notice&&<p className="meta" role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}
