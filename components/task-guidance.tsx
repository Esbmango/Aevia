"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useEffect,useState} from 'react';
import {useChoiceExposure} from './use-visible-decision';
import {Button} from './ui/button';
import {useBehavior,unwrap} from './behavior-provider';
import {DecisionTransparency} from './behavior-privacy';
import {type Item} from '@/lib/life';
import {type DecisionTrace} from '@/lib/behavior/decision-schema';

/** Only validated store outputs reach this component. No provider text or asserted confidence. */
export function TaskGuidance({task,onPrivacy}:{task:Item;onPrivacy:()=>void}) {useLocale();
 const behavior=useBehavior();
 const [trace,setTrace]=useState<DecisionTrace|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const snapshot=behavior.snapshot;
 const allowed=!!snapshot?.preferences.collectionEnabled&&snapshot.preferences.personalizationEnabled&&snapshot.preferences.interventionsEnabled;
 const scope={taskId:task.id,cycleId:task.executionCycle||task.id};
 useEffect(()=>{setTrace(null);setMessage('')},[snapshot?.userId,snapshot?.consentRevision,snapshot?.dataEpoch,task.id,task.executionRevision]);
 // Locking/removal of the live session removes private text immediately, even before effect cleanup.
 const visible=allowed&&trace?.userId===snapshot?.userId&&trace?.provenance.dataEpoch===snapshot?.dataEpoch&&trace?.provenance.consentRevision===snapshot?.consentRevision;
 const exposure=useChoiceExposure(visible&&trace&&!trace.userOverride&&task.execution==='blocked'&&trace.audit.status==='passed'&&trace.output.action==='smaller_step'&&trace.scope?.taskId===task.id&&trace.scope.cycleId===scope.cycleId
   ?{...scope,userId:trace.userId,taskRevision:task.executionRevision,stepId:task.executionClock?.currentStepId??undefined,decisionId:trace.decisionId,
     policyVersion:trace.version,offer:{area:'recovery',offered:'smaller_step',candidates:['smaller_step'],decidedAt:trace.timestamp}}:null);
 async function request(correction?:NonNullable<DecisionTrace['userOverride']>['correction']) {
  const session=behavior.active.current;if(!session||!allowed||busy)return;
  setBusy(true);setMessage('');
  try {
   const result=unwrap(await session.run(store=>correction&&trace ? store.overrideDecision(trace.decisionId,{action:'none',correction,timestamp:new Date().toISOString()}) : store.decideForTask(scope)));
   // Re-read recomputes provenance and policy before rendering, regardless of audit-detail visibility.
   const latest=unwrap(await session.run(store=>store.read()));
   if(behavior.active.current!==session)return;
   behavior.setSnapshot(latest);
   const validated=result&&latest.decisions.find(d=>d.decisionId===result.decisionId);
   if(correction && validated?.userOverride)exposure.respond({kind:correction==='not_relevant'?'dismissed':'overridden'});
   if(validated && (validated.audit.status==='fallback'||validated.scope?.taskId===task.id&&validated.scope?.cycleId===scope.cycleId))setTrace(validated);
   else {setTrace(null);setMessage(tr("建议不可用。你可以照常选择下一步。"))}
  } catch {behavior.lock();setTrace(null);setMessage(tr("本地数据已锁定；任务仍可照常操作。"))}
  finally {setBusy(false)}
 }
 if(task.done)return null;
 return <div className="task-guidance">
  <div className="toolbar"><Button variant="ghost" disabled={busy} onClick={()=>allowed?void request():onPrivacy()}>{busy?tr("正在检查…"):allowed?tr("查看这项任务的规则建议"):tr("本地建议 · 默认关闭")}</Button></div>
  {visible&&trace&&<div ref={exposure.element}><DecisionTransparency trace={trace} busy={busy} onOverride={correction=>void request(correction)} onPrivacy={onPrivacy}/></div>}
  {message&&<p className="meta" role="status">{message}</p>}
 </div>;
}
