"use client";
import {useEffect,useRef,useState} from 'react';
import type {Item} from '@/lib/life';
import {transitionTask} from '@/lib/behavior/lifecycle';
import {recoveryStatus} from '@/lib/task-recovery';
import {sameDecompositionTask,type DecompositionScope} from '@/lib/task-decomposition';
import {nextStepIndex,stepCursor,cursorCurrent,executeStep,refinementAction,refinementTask,approveRefinement,undoRefinement,type StepCursor,type RefinementKind,type RefinementUndo} from '@/lib/adaptive-execution';
import {TaskDecomposition,type Revision} from './task-decomposition';
import {TaskRecovery} from './task-recovery';
import {Button} from './ui/button';

export function AdaptiveExecution({task,busy,accountId,accountEpoch,onWrite,onSaveRecovery,onResume}:{task:Item;busy:boolean;accountId:string;accountEpoch:number;
  onWrite:(opened:Item,updated:Item,revision?:Revision)=>Promise<boolean>;onSaveRecovery:(opened:Item,updated:Item)=>Promise<boolean>;onResume:(opened:Item)=>Promise<boolean>}){
  const scope:DecompositionScope={userId:accountId,accountEpoch},scopeKey=accountId+':'+accountEpoch+':'+task.id;
  const [cursor,setCursor]=useState<StepCursor|null>(null),[refining,setRefining]=useState<{cursor:StepCursor;kind:RefinementKind}|null>(null);
  const [undo,setUndo]=useState<RefinementUndo|null>(null),[reference,setReference]=useState<unknown>(null);
  const [resumedFrom,setResumedFrom]=useState<{id:string;savedAt:string;revision:number}|null>(null);
  const [working,setWorking]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[editRequest,setEditRequest]=useState(0);
  const pending=useRef(false),live=useRef({task,key:scopeKey}),generation=useRef(0);live.current={task,key:scopeKey};
  useEffect(()=>{generation.current++;pending.current=false;setWorking(false);setCursor(null);setRefining(null);setUndo(null);setReference(null);setResumedFrom(null);setError('');setNotice('');setEditRequest(0);return()=>{generation.current++;};},[scopeKey]);
  const selected=cursor&&cursorCurrent(task,scope,cursor)?cursor:null,index=selected?.index??nextStepIndex(task),active=!!selected?.started&&task.execution==='running';
  const blocked=busy||working;
  const restored=task.execution==='running'&&resumedFrom?.revision===task.executionRevision&&task.recoveryCheckpoint?.id===resumedFrom.id&&task.recoveryCheckpoint.savedAt===resumedFrom.savedAt?task.recoveryCheckpoint.nextPhysicalAction:null;
  const current=(at:number)=>generation.current===at&&live.current.key===scopeKey;
  async function write(updated:Item,after:()=>void,revision?:Revision){
    if(pending.current||busy)return false;
    pending.current=true;setWorking(true);setError('');const at=generation.current;
    try{if(!sameDecompositionTask(live.current.task,task)||!await onWrite(task,updated,revision))throw Error('保存未成功，原步骤和输入保留；请重试或重新载入。');
      if(!current(at))return false;after();return true;
    }catch(e){if(current(at))setError(e instanceof Error?e.message:'未保存，请重试');return false;}
    finally{if(current(at)){pending.current=false;setWorking(false);}}
  }
  async function action(kind:'start'|'complete'|'stuck'|'pause'){
    if(blocked||pending.current)return;
    try{
      const chosen=selected??stepCursor(task,scope,index);
      const updated=executeStep(task,scope,chosen,kind==='stuck'||kind==='pause'?'block':kind);
      await write(updated,()=>{
        setUndo(null);setReference(null);setResumedFrom(null);
        if(kind==='complete'){const next=nextStepIndex(updated,index);setCursor(next<0?null:stepCursor(updated,scope,next));setNotice(next<0?'所有步骤已标记完成。任务本身仍由你单独确认完成。':'这一步已完成。下一步可开始、跳过或调整；任务没有自动完成。');}
        else {const next=stepCursor(updated,scope,index,kind==='start');setCursor(next);setNotice(kind==='start'?'已开始这一步；开始不代表完成。':'已暂停，不会自动推断进度或扣分。');if(kind==='stuck')setRefining({cursor:next,kind:'step'});if(kind==='pause')setEditRequest(n=>n+1);}
      });
    }catch(e){setError(e instanceof Error?e.message:'请重新选择步骤');}
  }
  async function globalAction(action:'start'|'block'|'resume',edit=false){const updated=transitionTask(task,action);if(updated)await write(updated,()=>{setCursor(null);setNotice('任务状态已更新；没有改变步骤完成状态。');if(edit)setEditRequest(n=>n+1);});}
  function choose(index:number){if(blocked||refining)return;setCursor(stepCursor(task,scope,index));setRefining(null);setNotice('已选择另一行动；点击开始才进入当前步骤，不记录跳过为失败。');}
  const refineCurrent=refining&&cursorCurrent(task,scope,refining.cursor);
  let derived:Item|null=null,refinementError='',originalAction='';
  if(refining){
    try{originalAction=refinementAction(refining.cursor,refining.kind);derived=refinementTask(refining.cursor,refining.kind);}
    catch(error){refinementError=error instanceof Error?error.message:'无法生成，请手动调整原行动';}
  }
  return <section className="adaptive-execution" aria-label={'执行 · '+task.title}>
    {!task.done&&<>
      <p className="meta">{task.execution==='running'?'进行中':task.execution==='blocked'?'已暂停 / 受阻':'尚未开始'} · 无自动完成或催促</p>
      {restored&&<><h4>本轮恢复行动 · 你保存的下一步</h4><p className="execution-next">{restored}</p><p className="meta">已按你的选择继续。不会据此猜测或完成某个子步骤；下方可选择对应行动。</p></>}
      {index>=0?<>
        <h4>{active?'当前步骤':'建议下一步'} · {index+1}</h4><p className="execution-next">{task.subtasks[index].title}</p>
        {!selected&&task.execution==='running'&&<p className="meta">任务仍在进行中。页面未保留当前步骤选择，请选择本轮行动；不会根据标题或恢复备注猜测。</p>}
        <div className="toolbar">
          {active?<><Button variant="ghost" disabled={blocked} onClick={()=>void action('complete')}>完成并继续</Button><Button variant="ghost" disabled={blocked} onClick={()=>void action('stuck')}>我卡住了</Button><Button variant="ghost" disabled={blocked} onClick={()=>void action('pause')}>暂停 / 保存恢复点</Button></>:<>
            <Button variant="ghost" disabled={blocked} onClick={()=>void action('start')}>开始这一步</Button>
            <Button variant="ghost" disabled={blocked} onClick={()=>{setRefining({cursor:selected??stepCursor(task,scope,index),kind:'step'});setNotice('只预览这一步；不会打断任务或自动写入。');}}>把这一步变小</Button>
          </>}
          <Button variant="ghost" disabled={blocked||!!refining||nextStepIndex(task,index)===index} onClick={()=>choose(nextStepIndex(task,index))}>换一步 / 暂时跳过</Button>
        </div>
      </>:<><p className="meta">{task.subtasks.length?'已完成所有子步骤。任务完成仍需你单独确认。':'可以直接开始任务，也可以先拆解下一步。'}</p><Button variant="ghost" disabled={blocked} onClick={()=>void globalAction(task.execution==='ready'?'start':task.execution==='blocked'?'resume':'block')}>{task.execution==='ready'?'开始任务':task.execution==='blocked'?'继续任务':'暂停任务'}</Button></>}
      {task.execution==='running'&&!active&&<Button variant="ghost" disabled={blocked} onClick={()=>void globalAction('block',true)}>暂停 / 保存恢复点</Button>}
      {task.subtasks.length>0&&<details><summary>完整计划 · {task.subtasks.filter(s=>s.done).length}/{task.subtasks.length}</summary><ol className="execution-plan">{task.subtasks.map((step,i)=><li key={i}>
        <label><input type="checkbox" checked={step.done} disabled={blocked} aria-label={'步骤完成状态 '+(i+1)} onChange={e=>{const done=e.target.checked;void write({...task,subtasks:task.subtasks.map((s,j)=>j===i?{...s,done}:{...s}),executionRevision:task.executionRevision+1},()=>{setCursor(null);setUndo(null);setNotice('已按你的明确操作更新这一步；未改变任务或积分。');});}}/>{step.title}</label>
        {!step.done&&<Button variant="ghost" disabled={blocked||!!refining} onClick={()=>choose(i)}>选择第 {i+1} 步</Button>}
      </li>)}</ol></details>}
      {refining&&<div className="step-refinement" role="region" aria-label="当前行动细化">
        <h4>{refining.kind==='step'?'只细化选中的一步':'根据你保存的下一步 · 仅本地规则'}</h4>
        <p className="execution-next">{originalAction}</p>
        {refinementError&&<p role="alert">{refinementError}</p>}
        <p className="meta">{refining.kind==='step'?'确认后仅替换这一未完成步骤。':'确认后把新行动插入原步骤之前；原计划仍保留。恢复点正文不会发送给模型。'}已完成步骤、恢复点与积分保留。拒绝不记为失败。</p>
        {!refineCurrent&&<p role="status">任务或账号已变化，不能应用旧建议；请保留输入后重新预览。</p>}
        {derived&&<TaskDecomposition scopedAction={originalAction} key={refining.cursor.source.executionRevision+':'+refining.cursor.index+':'+refining.kind} task={derived} busy={blocked||!refineCurrent} accountId={accountId} accountEpoch={accountEpoch} autoPreview initialGranularity="micro" approvalHint={refining.kind==='step'?'只替换上方选中的未完成步骤；整个任务的已完成步骤保持原样。':'只在选中步骤之前插入行动；原步骤、已完成记录和恢复点均保留。'} onSave={async(_before,_after,revision,evidence)=>{
          if(!evidence||!cursorCurrent(live.current.task,scope,refining.cursor)||pending.current)return false;
          const at=generation.current;
          const result=await approveRefinement(task,scope,refining.cursor,refining.kind,evidence,true);
          if(!current(at)||!sameDecompositionTask(live.current.task,task))return false;
          return write(result.task,()=>{setUndo(result.undo);setReference(result.reference);setCursor(stepCursor(result.task,scope,refining.cursor.index));setRefining(null);setNotice('小行动已保存，只调整选中位置；你可以开始或撤销。');},revision);
        }}/>}
        <Button variant="ghost" disabled={blocked} onClick={()=>{setRefining(null);setNotice('已保留原计划；没有记录失败或扣分。');}}>拒绝建议，保留原计划</Button>
      </div>}
      {undo&&<Button variant="ghost" disabled={blocked||!!refining} onClick={()=>{try{const result=undoRefinement(task,scope,undo);void write(result,()=>{setUndo(null);setReference(null);setCursor(null);setNotice('已撤销局部细化。');});}catch(e){setError(e instanceof Error?e.message:'任务已变化');}}}>撤销局部细化</Button>}
      {reference&&<details><summary>局部调整的来源引用（仅内存）</summary><pre>{JSON.stringify(reference,null,2)}</pre></details>}
    </>}
    {task.done&&task.subtasks.length>0&&<details><summary>已保存的完整计划</summary><ol>{task.subtasks.map((s,i)=><li key={i}>{s.done?'✓ ':''}{s.title}</li>)}</ol></details>}
    <TaskRecovery task={task} busy={blocked} accountId={accountId} accountEpoch={accountEpoch} onSave={onSaveRecovery} onResume={async opened=>{const at=generation.current;const saved=await onResume(opened);if(saved&&current(at)&&recoveryStatus(opened)==='current'&&opened.recoveryCheckpoint?.nextPhysicalAction.trim())setResumedFrom({id:opened.recoveryCheckpoint.id,savedAt:opened.recoveryCheckpoint.savedAt,revision:opened.executionRevision+1});return saved;}} editRequest={editRequest}/>
    {!task.done&&task.execution==='blocked'&&index>=0&&recoveryStatus(task)==='current'&&task.recoveryCheckpoint?.nextPhysicalAction.trim()&&<Button variant="ghost" disabled={blocked} onClick={()=>setRefining({cursor:stepCursor(task,scope,index),kind:'recovery'})}>把保存的下一步变小（本地）</Button>}
    {notice&&<p role="status" className="meta">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}
