// SYNTHETIC transport fixture only. No real Access login, D1, or production API.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {StagingWorkspace} from '../../components/staging-workspace';
import {StagingConnection,STAGING_PROTOCOL} from '../../lib/staging-connection';
import {initialState,stateSchema,TASK_WRITE_VERSION} from '../../lib/life';
import {createTaskStateAPI} from '../../lib/task-state-api';
import {behavioralAccountId} from '../../lib/behavior/account';
import {startSession,stopSession} from '../../lib/time';
import {startupTheme} from '../../lib/startup-presentation';
import '../../app/globals.css';
import '../../app/design-system.css';
import '../../app/styles/tokens.css';
import '../../app/styles/typography.css';
import '../../app/styles/interface.css';
if(!['localhost','127.0.0.1'].includes(location.hostname))throw Error('SYNTHETIC QA is loopback-only');
try{document.documentElement.dataset.theme=startupTheme(localStorage.getItem('aevia-appearance'));}catch{document.documentElement.dataset.theme='dark';}
const key='aetiva.synthetic.staging04c.rows';
type Row={data:string;revision:number;generation:string};
const rows=new Map<string,Row>(JSON.parse(sessionStorage.getItem(key)??'[]'));
let account='SYNTHETIC-A',fail=false,lose=false;
// Explicit loopback-only startup controls, never imported by the app bundle.
const startupOptions=new URLSearchParams(location.search);
let holdStartup=startupOptions.get('startup')==='slow';
let startupFailure=startupOptions.get('startup')==='error';
let expired=false,releaseStartup=()=>{};
const startupGate=new Promise<void>(resolve=>{releaseStartup=()=>{holdStartup=false;resolve();};});
const namespace='30000000-0000-4000-8000-000000000001';
const guards=new Map<string,string>(['SYNTHETIC-A','SYNTHETIC-B'].map(s=>[s,rows.get(s)?.generation??crypto.randomUUID()]));
const persist=()=>sessionStorage.setItem(key,JSON.stringify([...rows]));
const network:typeof fetch=async(input,init={})=>{
  const url=new URL(String(input));if(url.origin!==location.origin)throw Error('No external QA requests');
  const subject=account,id=await behavioralAccountId(subject),generation=guards.get(subject)!,row=rows.get(subject);
  const meta=()=>({accountId:id,generation,revision:rows.get(subject)?.revision??null,initialized:rows.has(subject),namespace:'STAGING-'+namespace,stagingProtocol:STAGING_PROTOCOL,taskWriteVersion:TASK_WRITE_VERSION});
  if(url.pathname==='/api/session'){
    if(holdStartup)await startupGate;
    if(expired)return Response.json({code:'auth_required'},{status:401});
    if(startupFailure)return Response.json({code:'SYNTHETIC_unavailable'},{status:503});
    return Response.json(meta());
  }
  const headers=new Headers(init.headers);
  if(headers.get('X-Aetiva-Account')!==id||headers.get('X-Aetiva-Generation')!==generation||headers.get('X-Aetiva-Staging-Protocol')!==STAGING_PROTOCOL)return Response.json({code:'account_changed'},{status:409});
  const body=init.body?JSON.parse(String(init.body)):null;
  if(url.pathname==='/api/state/initialize'){
    if(row||!body.confirmed||body.revision!==null)return Response.json({code:'already_initialized'},{status:409});
    rows.set(subject,{data:JSON.stringify(initialState()),revision:0,generation});persist();
    return Response.json({...meta(),state:initialState()}, {status:201});
  }
  if(!row)return Response.json({code:'state_not_initialized'},{status:409});
  const repository={initialize:async()=>{},read:async()=>structuredClone(rows.get(subject)!),compareAndSwap:async(_s:string,revision:number,data:string)=>{
    if(fail){fail=false;throw Error('SYNTHETIC write failure');}
    const current=rows.get(subject)!;if(current.revision!==revision||current.generation!==generation)return false;
    rows.set(subject,{data,revision:revision+1,generation});persist();return true;
  }};
  if(url.pathname==='/api/state'){
    const api=createTaskStateAPI(async()=>subject,repository);
    const response=init.method==='PUT'?await api.PUT(new Request(url,{...init,headers:{origin:location.origin}})):await api.GET();
    if(response.ok&&init.method==='PUT'&&lose){lose=false;throw Error('SYNTHETIC lost acknowledgement');}
    return Response.json({...await response.json() as Record<string,unknown>,generation,stagingProtocol:STAGING_PROTOCOL},{status:response.status});
  }
  if(url.pathname==='/api/timer'){
    if(body.accountId!==id||body.revision!==row.revision||body.taskWriteVersion!==1)return Response.json({code:'revision_conflict'},{status:409});
    const state=stateSchema.parse(JSON.parse(row.data));
    if(body.action==='start')state.timeTracking=startSession(state.timeTracking,body.activityId,Date.now(),crypto.randomUUID());
    else if(body.action==='stop')state.timeTracking=stopSession(state.timeTracking,body.sessionId,Date.now());
    else return Response.json({code:'invalid_timer_transition'},{status:409});
    if(!await repository.compareAndSwap(subject,row.revision,JSON.stringify(state)))return Response.json({code:'revision_conflict'},{status:409});
    return Response.json({...meta(),state});
  }
  return Response.json({code:'unsupported_synthetic_route'},{status:404});
};
const connection=new StagingConnection({origin:location.origin,namespace,development:true},network);
function QA(){const [,render]=useState(0);return <><aside style={{padding:12,background:'#172033',color:'white',display:'flex',gap:12,flexWrap:'wrap'}}>
  <strong>SYNTHETIC · 模拟 staging 身份/存储 · {account}</strong>
  <button onClick={()=>releaseStartup()}>释放启动请求</button>
  <button onClick={()=>{startupFailure=false;expired=false;void connection.connect().catch(()=>{});}}>恢复合成连接</button>
  <button onClick={()=>{expired=true;void connection.connect().catch(()=>{});}}>模拟账号过期</button>
  <button onClick={()=>{account=account==='SYNTHETIC-A'?'SYNTHETIC-B':'SYNTHETIC-A';render(n=>n+1);void connection.connect().catch(()=>{});}}>切换合成 A/B</button>
  <button onClick={()=>{fail=true;}}>下一次保存失败</button><button onClick={()=>{lose=true;}}>下一次丢响应</button>
  <button onClick={()=>{const r=rows.get(account);if(r){r.revision++;persist();}}}>模拟并发版本变化</button>
  <button onClick={()=>{const g=crypto.randomUUID();guards.set(account,g);const row=rows.get(account);if(row){row.generation=g;row.revision++;persist();}void connection.connect().catch(()=>{});}}>模拟恢复代次变化</button>
  <span>仅合成数据；Vault 默认锁定。不能据此认定真实 A/B 或远端 D1 通过。</span>
  </aside><StagingWorkspace connection={connection}/></>;}
createRoot(document.getElementById('root')!).render(<QA/>);
