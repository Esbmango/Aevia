"use client";
import {useEffect,useState} from 'react';
import {z} from 'zod';
import {StagingConnection,StagingError} from '@/lib/staging-connection';
import {INTEGRATION_CREDENTIALS,credentialView,type CredentialView} from '@/lib/integrations/contracts';
import {Button} from './ui/button';
import {Input} from './ui/input';
import {Field} from './life-editor';

/** Explicit owner consent; the one-time credential exists in React memory only. */
export function IntegrationCredentials({connection}:{connection:StagingConnection}){
  const [rows,setRows]=useState<CredentialView[]>([]),[available,setAvailable]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [label,setLabel]=useState(''),[zone,setZone]=useState(''),[days,setDays]=useState('7'),[consent,setConsent]=useState(false);
  const [oneTime,setOneTime]=useState(''),[show,setShow]=useState(false),[confirm,setConfirm]=useState<string|null>(null);
  useEffect(()=>{
    let alive=true;
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    void connection.manageIntegration(INTEGRATION_CREDENTIALS).then(result=>{
      if(alive){setRows(z.array(credentialView).parse(result.credentials));setAvailable(true);}
    }).catch(e=>{if(alive&&!(e instanceof StagingError&&e.code==='not_found')){setAvailable(true);setError('无法读取接入授权，请重新连接后核对。');}});
    return ()=>{alive=false;};
  },[connection]);
  if(!available)return null; // Feature remains closed until separately approved backend/schema deployment.
  async function action(path:string,body:Record<string,unknown>){
    if(busy)return;setBusy(true);setError('');setOneTime('');setShow(false);
    try{
      const result=await connection.manageIntegration(path,body);
      if(result.token!==undefined){const token=z.string().regex(/^aetiva_ct1\.[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/).parse(result.token);setOneTime(token);}
      const list=await connection.manageIntegration(INTEGRATION_CREDENTIALS);setRows(z.array(credentialView).parse(list.credentials));setConfirm(null);setConsent(false);
    }catch(e){setError(e instanceof StagingError?`操作未确认（${e.code}）。请刷新授权列表核对；不要重复生成令牌。`:'操作未确认。请重新连接并核对授权列表。');}
    finally{setBusy(false);}
  }
  return <section className="panel"><h2>外部工具接入</h2><p className="muted">授权仅允许创建新任务，不能读取历史、Vault 或修改已有任务。撤销后立即停止新的调用。</p>
    <form onSubmit={e=>{e.preventDefault();if(consent)void action(INTEGRATION_CREDENTIALS,{label,timeZone:zone,expiresInDays:Number(days),confirmed:true});}}>
      <div className="form-grid"><Field label="工具名称"><Input maxLength={80} required value={label} onChange={e=>setLabel(e.target.value)} placeholder="例如 Laurentina"/></Field>
      <Field label="日期使用的时区"><Input required value={zone} onChange={e=>setZone(e.target.value)} placeholder="America/New_York"/></Field>
      <Field label="有效天数（1–30）"><Input required type="number" min={1} max={30} value={days} onChange={e=>setDays(e.target.value)}/></Field></div>
      <label className="checklabel"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>我确认授权此工具向当前账号创建任务。新授权使用上述时区；轮换保留已有授权的时区。</label>
      <Button disabled={busy||!consent}>生成一次性接入令牌</Button>
    </form>
    {oneTime&&<div className="privacy-unlock"><p>令牌仅在这里显示一次。请保存到工具的安全凭据存储，不要放入网址、共享快捷指令或聊天。</p>
      <Input aria-label="一次性接入令牌" autoComplete="off" spellCheck={false} readOnly type={show?'text':'password'} value={oneTime}/>
      <Button variant="ghost" onClick={()=>setShow(v=>!v)}>{show?'隐藏令牌':'显示令牌'}</Button><Button variant="ghost" onClick={()=>{setOneTime('');setShow(false);}}>关闭令牌显示</Button></div>}
    {error&&<p role="alert">{error}</p>}
    {rows.map(row=><div className="settings-mission" key={row.id}><div><b>{row.label}</b><p className="meta">{row.revokedAt?'已撤销':new Date(row.expiresAt).toLocaleString()} · {row.timeZone} · 仅创建任务</p></div>
      {row.revokedAt===null&&<div className="item-actions">{confirm===row.id?<><Button disabled={busy} variant="destructive" onClick={()=>void action(`${INTEGRATION_CREDENTIALS}/${row.id}/revoke`,{confirmed:true})}>确认撤销</Button><Button disabled={busy} variant="ghost" onClick={()=>setConfirm(null)}>取消</Button></>:<Button disabled={busy} variant="ghost" onClick={()=>setConfirm(row.id)}>撤销授权</Button>}
      <Button disabled={busy||confirm!==null} variant="ghost" onClick={()=>{if(!consent){setError('轮换前，请先勾选当前账号的授权确认；旧令牌将立即失效。');return;}void action(`${INTEGRATION_CREDENTIALS}/${row.id}/rotate`,{confirmed:true,expiresInDays:Number(days)});}}>轮换令牌</Button></div>}
    </div>)}
  </section>;
}
