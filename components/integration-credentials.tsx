"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useEffect,useRef,useState} from 'react';
import {z} from 'zod';
import {StagingConnection,StagingError} from '@/lib/staging-connection';
import {INTEGRATION_CREDENTIALS,credentialView,type CredentialView} from '@/lib/integrations/contracts';
import {scopes,scopeList,type IntegrationScope} from '@/lib/integrations/assistant-contracts';
import {CREDENTIAL_UI_VERSION,credentialMutationResult} from '@/lib/integrations/credential-response';
import {Button} from './ui/button';
import {Input} from './ui/input';
import {Field} from './life-editor';

type Phase='idle'|'busy'|'secret'|'review';
type Diagnostic={method:'GET'|'POST';httpStatus?:number;code:string};
function message(code:string){
  if(code==='credential_client_upgrade_required')return tr("当前页面版本较旧。请更新页面，重新选择独立权限；本次没有创建新授权。");
  if(code==='auth_required')return tr("登录需要重新确认。请重新登录后只读核对授权列表，不要重复生成。");
  if(code==='credential_request_already_used')return tr("这次授权请求已经处理过，不会再次生成密钥。请核对列表；旧令牌无法重显，需要时由你明确撤销或轮换。");
  if(code==='authorization_context_changed'||code==='credential_quota_or_context_changed')return tr("账号版本或授权额度发生变化。请先刷新授权列表核对。");
  return tr("操作结果未确认，授权可能已经创建。请先刷新列表核对，不要重复生成；已有令牌无法重新取回。");
}

/** Explicit owner consent. Secret stays in this mounted, verified-account UI only. */
export function IntegrationCredentials({connection}:{connection:StagingConnection}){useLocale();
  const [rows,setRows]=useState<CredentialView[]>([]),[available,setAvailable]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState('');
  const [label,setLabel]=useState(''),[zone,setZone]=useState(''),[days,setDays]=useState('7'),[consent,setConsent]=useState(false);
  const [oneTime,setOneTime]=useState(''),[show,setShow]=useState(false),[confirm,setConfirm]=useState<string|null>(null);
  const [expandedScopes,setExpandedScopes]=useState(false),[selected,setSelected]=useState<IntegrationScope[]>(['tasks:create']);
  const [phase,setPhase]=useState<Phase>('idle'),[reading,setReading]=useState(false),[reviewRead,setReviewRead]=useState(false),[diagnostic,setDiagnostic]=useState<Diagnostic|null>(null);
  const phaseRef=useRef<Phase>('idle'),readingRef=useRef(false),lifecycle=useRef(0),issuanceRequest=useRef<string|null>(null);
  function transition(next:Phase){phaseRef.current=next;setPhase(next);}
  async function refresh(version=lifecycle.current){
    if(readingRef.current||phaseRef.current==='busy')return;
    readingRef.current=true;setReading(true);
    try{
      const result=await connection.manageIntegration(INTEGRATION_CREDENTIALS);if(version!==lifecycle.current)return;
      const entries=z.array(credentialView).parse(result.credentials);
      setRows(entries);setExpandedScopes(scopeList.safeParse(result.availableScopes).success);setAvailable(true);setReady(true);
      setDiagnostic({method:'GET',httpStatus:result.httpStatus,code:'credential_list_loaded'});
      if(phaseRef.current==='review')setReviewRead(true);else setError('');
    }catch(e){if(version!==lifecycle.current)return;
      if(!(e instanceof StagingError&&e.code==='not_found')){setAvailable(true);setReady(false);setReviewRead(false);setError(tr("无法读取授权列表。请重新连接后核对；暂不允许生成或轮换。"));}
    }finally{if(version===lifecycle.current){readingRef.current=false;setReading(false);}}
  }
  useEffect(()=>{
    const version=++lifecycle.current;readingRef.current=false;issuanceRequest.current=null;transition('idle');setRows([]);setOneTime('');setShow(false);setReady(false);setAvailable(false);setConsent(false);setSelected(['tasks:create']);setConfirm(null);setError('');setDiagnostic(null);setLabel('');setDays('7');
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);void refresh(version);
    return()=>{lifecycle.current++;};
  },[connection]);
  if(!available)return null;
  async function action(path:string,body:Record<string,unknown>){
    // Synchronous ref also blocks two clicks before React has rendered disabled.
    if(phaseRef.current!=='idle'||readingRef.current||!ready)return;
    const version=lifecycle.current;transition('busy');setError('');setDiagnostic(null);setReviewRead(false);
    try{
      const result=await connection.manageIntegration(path,body);if(version!==lifecycle.current)return;
      setDiagnostic({method:'POST',httpStatus:result.httpStatus,code:'credential_operation_succeeded'});
      const parsed=credentialMutationResult(result,!path.endsWith('/revoke'));
      setRows(current=>[...current.filter(row=>row.id!==parsed.credential.id),parsed.credential]);setConfirm(null);setConsent(false);
      if(parsed.token){setOneTime(parsed.token);setShow(false);transition('secret');}else transition('idle');
      // Do not make successful one-time delivery depend on a second list request.
    }catch(e){if(version!==lifecycle.current)return;
      const code=e instanceof StagingError?e.code:'credential_response_unconfirmed';
      setDiagnostic(current=>({method:'POST',httpStatus:e instanceof StagingError?e.httpStatus:current?.httpStatus,code}));
      setError(message(code));transition('review');setReviewRead(false);setConsent(false);
    }
  }
  const blocked=phase!=='idle'||reading||!ready;
  const sameLabel=rows.filter(row=>row.revokedAt===null&&row.label===label.trim()).length;
  const activeRows=rows.filter(row=>row.revokedAt===null),revokedRows=rows.filter(row=>row.revokedAt!==null);
  function renderCredential(row:CredentialView){return <div className="settings-mission" key={row.id}><div><b>{row.label}</b><p className="meta">{row.revokedAt!==null?tr("已撤销"):new Date(row.expiresAt).toLocaleString()} · {row.timeZone} · {(row.scopes??[row.scope]).join(' / ')}{tr(" · 授权 ")}{row.id.slice(-8)}</p></div>
    {row.revokedAt===null&&<div className="item-actions">{confirm===row.id?<><Button disabled={blocked} variant="destructive" onClick={()=>void action(`${INTEGRATION_CREDENTIALS}/${row.id}/revoke`,{confirmed:true})}>{tr("确认撤销")}</Button><Button disabled={blocked} variant="ghost" onClick={()=>setConfirm(null)}>{tr("取消")}</Button></>:<Button disabled={blocked} variant="ghost" onClick={()=>setConfirm(row.id)}>{tr("撤销授权")}</Button>}
    <Button disabled={blocked||confirm!==null} variant="ghost" onClick={()=>{if(!consent){setError(tr("轮换前，请先勾选当前账号的授权确认；旧令牌将立即失效。"));return;}void action(`${INTEGRATION_CREDENTIALS}/${row.id}/rotate`,{confirmed:true,expiresInDays:Number(days)});}}>{tr("轮换令牌")}</Button></div>}
  </div>;}
  return <section className="panel" aria-label={tr("外部工具接入")}><h2>{tr("外部工具接入")}</h2><p className="muted">{expandedScopes?tr("分别选择每个助手的权限；查询和修改不会默认授权。"):tr("授权仅允许创建新任务，不能读取历史、Vault 或修改已有任务。")}{tr("撤销后停止新的调用。Vault、财务及完整历史均不开放。")}</p>
    <form onSubmit={e=>{e.preventDefault();if(consent&&selected.length){if(expandedScopes&&!issuanceRequest.current)issuanceRequest.current=crypto.randomUUID();void action(INTEGRATION_CREDENTIALS,{label,timeZone:zone,expiresInDays:Number(days),confirmed:true,...(expandedScopes?{scopes:selected,requestId:issuanceRequest.current}:{})});}}}>
      <div className="form-grid"><Field label={tr("工具名称")}><Input maxLength={80} required value={label} disabled={phase==='busy'} onChange={e=>setLabel(e.target.value)} placeholder={tr("例如 Laurentina")}/></Field>
      <Field label={tr("日期使用的时区")}><Input required value={zone} disabled={phase==='busy'} onChange={e=>setZone(e.target.value)} placeholder="America/New_York"/></Field>
      <Field label={tr("有效天数（1–30）")}><Input required type="number" min={1} max={30} value={days} disabled={phase==='busy'} onChange={e=>setDays(e.target.value)}/></Field></div>
      {expandedScopes&&<fieldset><legend>{tr("独立授权范围")}</legend>{scopes.map(scope=><label className="checklabel" key={scope}><input type="checkbox" disabled={phase==='busy'} checked={selected.includes(scope)} onChange={e=>setSelected(v=>e.target.checked?[...v,scope]:v.filter(s=>s!==scope))}/>{scope} · {{'tasks:create':tr("创建新任务"),'tasks:read_today':tr("读取今天的待办标题和状态"),'tasks:update':tr("修改指定任务的文字和安排，不含完成或删除")}[scope]}</label>)}</fieldset>}
      {sameLabel>0&&<p className="muted">{tr("已有 ")}{sameLabel}{tr(" 条同名且未撤销的授权。新建不会恢复旧密钥；请先核对列表，需要替换时由你明确撤销或轮换。")}</p>}
      <label className="checklabel"><input type="checkbox" disabled={blocked} checked={consent} onChange={e=>setConsent(e.target.checked)}/>{tr("我确认将以上权限授予此工具，用于当前账号。新授权使用上述时区；轮换保留已有授权的权限和时区。")}</label>
      <Button disabled={blocked||!consent||!selected.length}>{phase==='busy'?tr("正在处理授权…"):tr("生成一次性接入令牌")}</Button>
    </form>
    <Button type="button" variant="ghost" disabled={reading||phase==='busy'} onClick={()=>void refresh()}>{tr("刷新授权列表（不会生成令牌）")}</Button>
    {phase==='review'&&<div><p className="muted">{tr("先核对下面是否已有新授权。刷新列表不会重显或重新生成密钥；需要清理时，请由你明确撤销对应记录。")}</p>
      <Button type="button" variant="ghost" disabled={!reviewRead||!ready||reading} onClick={()=>{issuanceRequest.current=null;transition('idle');setError('');setReviewRead(false);}}>{tr("已核对列表，继续管理授权")}</Button>
      {diagnostic?.code==='credential_client_upgrade_required'&&<Button type="button" variant="ghost" onClick={()=>location.reload()}>{tr("更新当前页面")}</Button>}
    </div>}
    {oneTime&&<div className="privacy-unlock"><p role="status">{tr("授权已创建。令牌仅在这里显示一次，请先保存到安全凭据存储。不要放入网址、共享快捷指令或聊天。")}</p>
      <Input aria-label={tr("一次性接入令牌")} autoComplete="off" spellCheck={false} readOnly type={show?'text':'password'} value={oneTime}/>
      <Button type="button" variant="ghost" onClick={()=>setShow(v=>!v)}>{show?tr("隐藏令牌"):tr("显示令牌")}</Button><Button type="button" variant="ghost" onClick={()=>{setOneTime('');setShow(false);issuanceRequest.current=null;transition('idle');}}>{tr("我已保存，关闭令牌显示")}</Button></div>}
    {error&&<p role="alert">{error}</p>}
    {activeRows.map(renderCredential)}
    {revokedRows.length>0&&<details aria-label={tr("已撤销授权")}><summary>{tr("查看已撤销授权（")}{revokedRows.length}{tr("）")}</summary><p className="muted">{tr("这些授权已失效，默认收起。保留记录供你核对，不会恢复令牌或重新启用权限。")}</p>{revokedRows.map(renderCredential)}</details>}
    <details><summary>{tr("接入诊断（不含密钥）")}</summary><p className="meta">{CREDENTIAL_UI_VERSION}</p>{diagnostic&&<p className="meta">{diagnostic.method} · HTTP {diagnostic.httpStatus??tr("未取得响应")} · {diagnostic.code}</p>}</details>
  </section>;
}
