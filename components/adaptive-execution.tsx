"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useEffect,useRef,useState} from 'react';
import type {Item} from '@/lib/life';
import {cancelTask,setStepDone,getRecoveryCheckpoint} from '@/lib/execution-loop';
import {transitionTask} from '@/lib/behavior/lifecycle';
import type {RestartHint} from '@/lib/restart-navigation';
import {recoveryStatus} from '@/lib/task-recovery';
import {sameDecompositionTask,type DecompositionScope} from '@/lib/task-decomposition';
import {nextStepIndex,stepCursor,cursorCurrent,flowPresentation,executeStep,refinementAction,refinementTask,approveRefinement,undoRefinement,type StepCursor,type RefinementKind,type RefinementUndo} from '@/lib/adaptive-execution';
import {TaskDecomposition,type Revision} from './task-decomposition';
import {TaskRecovery} from './task-recovery';
import {Button} from './ui/button';

export function AdaptiveExecution({task,busy,accountId,accountEpoch,onWrite,onSaveRecovery,onResume,onComplete,restartHint=null,restartUnavailable=false,restartSaving=false,onNavigation,onRestoreNavigation,onDismissNavigation}:{task:Item;busy:boolean;accountId:string;accountEpoch:number;
  onWrite:(opened:Item,updated:Item,revision?:Revision)=>Promise<boolean>;onSaveRecovery:(opened:Item,updated:Item)=>Promise<boolean>;onResume:(opened:Item)=>Promise<boolean>;onComplete:(opened:Item)=>Promise<boolean>;restartHint?:RestartHint|null;restartUnavailable?:boolean;restartSaving?:boolean;onNavigation?:(task:Item,index:number)=>void;onRestoreNavigation?:(hint:RestartHint)=>Promise<{task:Item;isCurrent:()=>boolean}|null>;onDismissNavigation?:(hint:RestartHint)=>void}){useLocale();
  const scope:DecompositionScope={userId:accountId,accountEpoch},scopeKey=accountId+':'+accountEpoch+':'+task.id;
  const [cursor,setCursor]=useState<StepCursor|null>(null),[refining,setRefining]=useState<{cursor:StepCursor;kind:RefinementKind}|null>(null);
  const [undo,setUndo]=useState<RefinementUndo|null>(null),[reference,setReference]=useState<unknown>(null);
  const [resumedFrom,setResumedFrom]=useState<{id:string;savedAt:string;revision:number}|null>(null);
  const [recoveryOpen,setRecoveryOpen]=useState(false);
  const [working,setWorking]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[editRequest,setEditRequest]=useState(0);
  const pending=useRef(false),live=useRef({task,key:scopeKey}),generation=useRef(0);live.current={task,key:scopeKey};
  useEffect(()=>{generation.current++;pending.current=false;setWorking(false);setCursor(null);setRefining(null);setUndo(null);setReference(null);setResumedFrom(null);setError('');setNotice('');setEditRequest(0);setRecoveryOpen(false);return()=>{generation.current++;};},[scopeKey]);
  const {selected,index,active,needsSelection}=flowPresentation(task,scope,cursor);
  const blocked=busy||working;
  const checkpoint=getRecoveryCheckpoint(task);
  const restored=task.execution==='running'&&resumedFrom?.revision===task.executionRevision&&task.recoveryCheckpoint?.id===resumedFrom.id&&task.recoveryCheckpoint.savedAt===resumedFrom.savedAt?task.recoveryCheckpoint.nextPhysicalAction:null;
  const current=(at:number)=>generation.current===at&&live.current.key===scopeKey;
  async function write(updated:Item,after:()=>void,revision?:Revision){
    if(pending.current||busy)return false;
    pending.current=true;setWorking(true);setError('');const at=generation.current;
    try{if(!sameDecompositionTask(live.current.task,task)||!await onWrite(task,updated,revision))throw Error(tr("保存未成功，原步骤和输入保留；请重试或重新载入。"));
      if(!current(at))return false;after();return true;
    }catch(e){if(current(at))setError(e instanceof Error?e.message:tr("未保存，请重试"));return false;}
    finally{if(current(at)){pending.current=false;setWorking(false);}}
  }
  async function action(kind:'start'|'complete'|'stuck'|'pause'){
    if(blocked||pending.current)return;
    try{
      const chosen=selected??stepCursor(task,scope,index);
      const updated=executeStep(task,scope,chosen,kind==='pause'?'block':kind);
      await write(updated,()=>{
        setUndo(null);setReference(null);setResumedFrom(null);
        if(kind==='complete'){const next=nextStepIndex(updated,index);setCursor(next<0?null:stepCursor(updated,scope,next));setNotice(next<0?tr("所有步骤已标记完成。任务本身仍由你单独确认完成。"):tr("这一步已完成。下一步可开始、跳过或调整；任务没有自动完成。"));}
        else {const next=stepCursor(updated,scope,index,kind==='start');setCursor(next);onNavigation?.(updated,index);setNotice(kind==='start'?tr("已开始这一步；开始不代表完成。"):tr("任务已暂停；活动计时未改变，请在独立计时栏中单独结束。"));if(kind==='stuck')setRefining({cursor:next,kind:'step'});if(kind==='pause'){setRecoveryOpen(true);setEditRequest(n=>n+1);}}
      });
    }catch(e){setError(e instanceof Error?e.message:tr("请重新选择步骤"));}
  }
  async function globalAction(action:'start'|'block'|'resume',edit=false){const updated=transitionTask(task,action);if(updated)await write(updated,()=>{setCursor(null);setNotice(action==='block'?tr("仅暂停任务；活动计时未改变，请在独立计时栏单独结束。"):tr("任务状态已更新；没有改变步骤完成状态或活动计时。"));if(edit){setRecoveryOpen(true);setEditRequest(n=>n+1);}});}
  async function finishTask(){
    if(blocked||pending.current)return;
    pending.current=true;setWorking(true);setError('');const at=generation.current;
    try{if(!sameDecompositionTask(live.current.task,task)||!await onComplete(task))throw Error(tr("任务未确认完成，请核对状态后重试。"));}
    catch(e){if(current(at))setError(e instanceof Error?e.message:tr("任务未保存"));}
    finally{if(current(at)){pending.current=false;setWorking(false);}}
  }
  function choose(index:number){if(blocked||refining)return;setCursor(stepCursor(task,scope,index));onNavigation?.(task,index);setRefining(null);setNotice(tr("已选择另一行动；点击开始才进入当前步骤，不记录跳过为失败。"));}
  const localHint=restartHint?.accountId===accountId&&restartHint.taskId===task.id&&task.subtasks[restartHint.stepIndex]&&!task.subtasks[restartHint.stepIndex].done?restartHint:null;
  const handwritten=recoveryStatus(task)==='current'&&!!task.recoveryCheckpoint?.nextPhysicalAction.trim();
  async function selectPrevious(){
    if(!localHint||!onRestoreNavigation||blocked||pending.current)return;
    const at=generation.current;pending.current=true;setWorking(true);setError('');
    try{
      const fresh=await onRestoreNavigation(localHint);
      if(!current(at))return;
      if(!fresh||fresh.task.id!==task.id||!fresh.isCurrent())throw Error(tr("本机位置未通过最新任务核对，请手动选择。"));
      setCursor(stepCursor(fresh.task,scope,localHint.stepIndex));
      setNotice(tr("已选回上次行动，尚未开始。请明确点击开始；任务、积分和计时未改变。"));
    }catch(e){if(current(at))setError(e instanceof Error?e.message:tr("请手动选择"));}
    finally{if(current(at)){pending.current=false;setWorking(false);}}
  }
  const refineCurrent=refining&&cursorCurrent(task,scope,refining.cursor);
  let derived:Item|null=null,refinementError='',originalAction='';
  if(refining){
    try{originalAction=refinementAction(refining.cursor,refining.kind);derived=refinementTask(refining.cursor,refining.kind);}
    catch(error){refinementError=error instanceof Error?error.message:tr("无法生成，请手动调整原行动");}
  }
  return <section className="adaptive-execution" aria-label={tr("执行 · ")+task.title} aria-busy={working}>
    {checkpoint.status==='cancelled'&&<p>{tr("任务已取消，已有步骤进度已保留。")}</p>}
    {!task.done&&checkpoint.status!=='cancelled'&&<>
      <p className="meta execution-status" key={'status-'+task.execution}>{task.execution==='running'?tr("进行中"):task.execution==='blocked'?tr("已暂停 / 受阻"):tr("尚未开始")}</p>
      {handwritten&&<p className="meta">{tr("你记录的下一步：")}{checkpoint.suggestedNextAction}</p>}
      {localHint&&!selected&&<div className="restart-navigation" role="region" aria-label={tr("本机上次选择")}>
        {handwritten&&<p className="meta">{tr("你手写的恢复点优先。")}<Button variant="ghost" disabled={blocked} onClick={()=>setRecoveryOpen(true)}>{tr("先查看手写下一步")}</Button></p>}
        <details open={!handwritten}><summary>{tr("上次选择的步骤 · ")}{localHint.stepIndex+1}</summary>
          <p className="execution-next">{task.subtasks[localHint.stepIndex].title}</p>
          <p className="meta">{tr("仅本机导航提示，最多保留 24 小时；不含任务或恢复点正文；属于未加密的浏览器导航信息，不是 Vault 或执行进度。继续前会重新读取并核对任务，不会自动开始。")}</p>
          <Button variant="ghost" disabled={blocked} onClick={()=>void selectPrevious()}>{tr("核对并选择这一步")}</Button>
          <Button variant="ghost" disabled={blocked} onClick={()=>onDismissNavigation?.(localHint)}>{tr("清除本机提示")}</Button>
        </details>
      </div>}
      {restartSaving&&<p className="meta" role="status">{tr("本机位置提示正在校验，尚未保存；此时刷新可能需要手动重选。任务状态与此独立。")}</p>}
      {localHint&&selected&&localHint.stepIndex===selected.index&&!restartSaving&&<details><summary>{tr("本机位置提示 · 已保存（24 小时）")}</summary><p className="meta">{tr("只保存位置引用和摘要，不含正文；本机存储未加密，不进入 Vault 或训练，也不会跨设备同步。")}</p><Button variant="ghost" onClick={()=>onDismissNavigation?.(localHint)}>{tr("清除本机提示")}</Button></details>}
      {restartUnavailable&&!task.executionClock?.currentStepId&&<p className="meta">{tr("本机位置提示不可用，任务功能照常；刷新后请手动重选。")}</p>}
      {restored&&<><h4>{tr("本轮恢复行动 · 你保存的下一步")}</h4><p className="execution-next">{restored}</p><p className="meta">{tr("已按你的选择继续。不会据此猜测或完成某个子步骤；下方可选择对应行动。")}</p></>}
      {index>=0?<>
        <h4>{needsSelection?tr("请选择本轮行动"):active?tr("当前步骤"):tr("下一步")} · {index+1}</h4><p className="execution-next execution-step" key={'step-'+task.subtasks[index].id}>{task.subtasks[index].title}</p>
        {needsSelection&&<p className="meta" role="status">{tr("任务仍在进行中，但本页无法确定上次执行到哪一步。请选择下方行动或从完整计划重选；不会自动恢复位置。")}</p>}
        <div className="flow-actions">
          {needsSelection?<Button id={'task-start-'+task.id} className="flow-primary" disabled={blocked||!!refining} onClick={()=>choose(index)}>{tr("选择这一步继续")}</Button>:
            active?<Button className="flow-primary" disabled={blocked||!!refining} onClick={()=>void action('complete')}>{tr("完成当前步骤并继续")}</Button>:
              <Button id={'task-start-'+task.id} className="flow-primary" disabled={blocked||!!refining} onClick={()=>void action('start')}>{task.execution==='blocked'&&task.subtasks[index].id===checkpoint.currentStepId?tr("继续这一步"):tr("开始这一步")}</Button>}
          <div className="flow-secondary">
            {active?<><Button variant="ghost" disabled={blocked||!!refining} onClick={()=>void action('stuck')}>{tr("我卡住了")}</Button><Button variant="ghost" disabled={blocked||!!refining} onClick={()=>void action('pause')}>{tr("暂停 / 保存恢复点")}</Button></>:<>
              <Button variant="ghost" disabled={blocked||!!refining} onClick={()=>{setRefining({cursor:selected??stepCursor(task,scope,index),kind:'step'});setNotice(tr("只预览这一步；不会打断任务或自动写入。"));}}>{tr("把这一步变小")}</Button>
              {task.execution==='running'&&<Button variant="ghost" disabled={blocked||!!refining} onClick={()=>void globalAction('block',true)}>{tr("暂停任务")}</Button>}
            </>}
            <Button variant="ghost" disabled={blocked||!!refining||nextStepIndex(task,index)===index} onClick={()=>choose(nextStepIndex(task,index))}>{tr("换一步 / 暂时跳过")}</Button>
          </div>
        </div>
      </>:<>
        <h4>{task.subtasks.length?tr("步骤已完成"):tr("当前行动")}</h4>
        {!task.subtasks.length&&<p className="execution-next">{task.title}</p>}
        <p className="meta">{task.subtasks.length?tr("所有子步骤已完成。只有你明确确认，才会完成整个任务。"):task.execution==='running'?tr("正在进行。完成时明确确认；也可以随时暂停，记下下次行动。"):tr("直接做这件事即可；不必先拆解。开始不会标记完成。")}</p>
        <div className="flow-actions">
          {task.execution==='running'||task.subtasks.length?<Button id={'task-start-'+task.id} className="flow-primary" disabled={blocked} onClick={()=>void finishTask()}>{task.subtasks.length?tr("确认整个任务完成"):tr("完成任务")}</Button>:
            <Button id={'task-start-'+task.id} className="flow-primary" disabled={blocked} onClick={()=>void globalAction(task.execution==='blocked'?'resume':'start')}>{task.execution==='blocked'?tr("继续任务"):tr("开始任务")}</Button>}
          {task.execution==='running'&&<Button variant="ghost" disabled={blocked} onClick={()=>void globalAction('block',true)}>{tr("暂停 / 保存恢复点")}</Button>}
        </div>
      </>}
      {task.subtasks.length>0&&<details><summary>{tr("完整计划 · ")}{task.subtasks.filter(s=>s.done).length}/{task.subtasks.length}</summary><ol className="execution-plan">{task.subtasks.map((step,i)=><li key={step.id}>
        <label><input type="checkbox" checked={step.done} disabled={blocked||!step.id} aria-label={tr("步骤完成状态 ")+(i+1)} onChange={e=>{const done=e.target.checked;void write(setStepDone(task,step.id!,done),()=>{setCursor(null);setUndo(null);setNotice(tr("已按你的明确操作更新这一步；未改变任务或积分。"));});}}/>{step.title}</label>
        {!step.done&&<Button variant="ghost" disabled={blocked||!!refining} onClick={()=>choose(i)}>{tr("选择第 ")}{i+1}{tr(" 步")}</Button>}
      </li>)}</ol></details>}
      {refining&&<div className="step-refinement" role="region" aria-label={tr("当前行动细化")}>
        <h4>{refining.kind==='step'?tr("只细化选中的一步"):tr("根据你保存的下一步 · 仅本地规则")}</h4>
        <p className="execution-next">{originalAction}</p>
        {refinementError&&<p role="alert">{refinementError}</p>}
        <p className="meta">{refining.kind==='step'?tr("确认后仅替换这一未完成步骤。"):tr("确认后把新行动插入原步骤之前；原计划仍保留。恢复点正文不会发送给模型。")}{tr("已完成步骤、恢复点与积分保留。拒绝不记为失败。")}</p>
        {!refineCurrent&&<p role="status">{tr("任务或账号已变化，不能应用旧建议；请保留输入后重新预览。")}</p>}
        {derived&&<TaskDecomposition scopedAction={originalAction} key={refining.cursor.source.executionRevision+':'+refining.cursor.index+':'+refining.kind} task={derived} busy={blocked||!refineCurrent} accountId={accountId} accountEpoch={accountEpoch} autoPreview initialGranularity="micro" approvalHint={refining.kind==='step'?tr("只替换上方选中的未完成步骤；整个任务的已完成步骤保持原样。"):tr("只在选中步骤之前插入行动；原步骤、已完成记录和恢复点均保留。")} onSave={async(_before,_after,revision,evidence)=>{
          if(!evidence||!cursorCurrent(live.current.task,scope,refining.cursor)||pending.current)return false;
          const at=generation.current;
          const result=await approveRefinement(task,scope,refining.cursor,refining.kind,evidence,true);
          if(!current(at)||!sameDecompositionTask(live.current.task,task))return false;
          return write(result.task,()=>{setUndo(result.undo);setReference(result.reference);setCursor(stepCursor(result.task,scope,refining.cursor.index));setRefining(null);setNotice(tr("小行动已保存，只调整选中位置；你可以开始或撤销。"));},revision);
        }}/>}
        <Button variant="ghost" disabled={blocked} onClick={()=>{setRefining(null);setNotice(tr("已保留原计划；没有记录失败或扣分。"));}}>{tr("拒绝建议，保留原计划")}</Button>
      </div>}
      {undo&&<Button variant="ghost" disabled={blocked||!!refining} onClick={()=>{try{const result=undoRefinement(task,scope,undo);void write(result,()=>{setUndo(null);setReference(null);setCursor(null);setNotice(tr("已撤销局部细化。"));});}catch(e){setError(e instanceof Error?e.message:tr("任务已变化"));}}}>{tr("撤销局部细化")}</Button>}
      {reference&&<details><summary>{tr("局部调整的来源引用（仅内存）")}</summary><pre>{JSON.stringify(reference,null,2)}</pre></details>}
      <details><summary>{tr("任务状态")}</summary>{task.executionClock&&<p className="meta">{tr("已结束的执行区间合计 ")}{Math.floor(checkpoint.accumulatedDuration/60000)}{tr(" 分钟。离开页面的时间可能也在区间内；专注时长请查看独立活动计时。")}</p>}<Button variant="ghost" disabled={blocked} onClick={()=>{
        if(window.confirm(tr("取消这项任务？已有步骤与恢复点会保留。")))void write(cancelTask(task),()=>setCursor(null));
      }}>{tr("取消任务")}</Button></details>
    </>}
    {task.done&&task.subtasks.length>0&&<details><summary>{tr("已保存的完整计划")}</summary><ol>{task.subtasks.map((s,i)=><li key={i}>{s.done?'✓ ':''}{s.title}</li>)}</ol></details>}
    <details className="flow-recovery" open={recoveryOpen} onToggle={event=>setRecoveryOpen(event.currentTarget.open)}>
      <summary>{task.recoveryCheckpoint?tr("返回上次进度 / 查看恢复点"):tr("中断与恢复点")}</summary>
    <TaskRecovery task={task} busy={blocked} accountId={accountId} accountEpoch={accountEpoch} onSave={onSaveRecovery} onResume={async opened=>{const at=generation.current;const saved=await onResume(opened);if(saved&&current(at)&&recoveryStatus(opened)==='current'&&opened.recoveryCheckpoint?.nextPhysicalAction.trim())setResumedFrom({id:opened.recoveryCheckpoint.id,savedAt:opened.recoveryCheckpoint.savedAt,revision:opened.executionRevision+1});return saved;}} editRequest={editRequest}/>
    {!task.done&&task.execution==='blocked'&&index>=0&&recoveryStatus(task)==='current'&&task.recoveryCheckpoint?.nextPhysicalAction.trim()&&<Button variant="ghost" disabled={blocked} onClick={()=>setRefining({cursor:stepCursor(task,scope,index),kind:'recovery'})}>{tr("把保存的下一步变小（本地）")}</Button>}
    </details>
    {working&&<p className="meta" role="status">{tr("正在核对或保存行动…")}</p>}
    {notice&&<p role="status" className="meta">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}
