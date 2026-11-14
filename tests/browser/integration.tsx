// Test-only full Today UI, real TaskAccountSession/API implementation, simulated identity + repository.
// This module is never imported by the application or deployed as a route.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import Home from '../../app/page';
import {initialState,itemSchema,todayKey,stateSchema,TASK_WRITE_VERSION} from '../../lib/life';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {createTaskStateAPI} from '../../lib/task-state-api';
import {RESTART_KEY} from '../../lib/restart-navigation';
import {startSession,stopSession} from '../../lib/time';
import {behavioralAccountId,behavioralIdentityResponse} from '../../lib/behavior/account';
import '../../app/globals.css';

const emptyQA=new URLSearchParams(location.search).get('scenario')==='empty';
const contextQA=!emptyQA;
const key='aetiva.synthetic.sprint02.'+(emptyQA?'empty':'flow');
let subject:string|null='SYNTHETIC-account-A',failNext=false,loseNext=false,delayNextRead=false;
let releaseRead:(()=>void)|null=null;
function initial(account:string) {
  const state=initialState();state.items=[saveRecoveryPoint(itemSchema.parse({id:'SYNTHETIC-plan',kind:'todo',title:account==='SYNTHETIC-account-A'?'SYNTHETIC · 完成编程作业':'SYNTHETIC · B 的任务',execution:'blocked',points:9,
    subtasks:[{title:'SYNTHETIC 已完成的阅读',done:true},{title:'SYNTHETIC 原有未完成步骤',done:false}]}),
    {doneSummary:'SYNTHETIC 已读第一题',blockingReason:'SYNTHETIC 暂停',nextPhysicalAction:'SYNTHETIC 写下输入输出'},'00000000-0000-4000-8000-000000000901',new Date().toISOString())];
  if(contextQA&&account==='SYNTHETIC-account-A')state.items=['Python 编程作业','英文论文','考试复习','整理物品'].map((title,index)=>{
    const item={...structuredClone(state.items[0]),id:'SYNTHETIC-context-'+index,title:'SYNTHETIC · '+title};
    if(index===0)item.subtasks=[{title:'SYNTHETIC 同名',done:true},{title:'SYNTHETIC 同名',done:false},{title:'SYNTHETIC 尾步',done:false}];
    if(index===1)item.subtasks[1].title='SYNTHETIC '+ '核对材料'.repeat(60)+'；只查看，不修改代码；最多5分钟';
    return saveRecoveryPoint({...item,recoveryCheckpoint:null},{doneSummary:'SYNTHETIC 已读第一题',blockingReason:'SYNTHETIC 暂停',nextPhysicalAction:index===1?'SYNTHETIC '+ '保留原限制'.repeat(80)+'；不得修改代码':'SYNTHETIC 写下输入输出'},'00000000-0000-4000-8000-00000000090'+index,new Date().toISOString());
  });
  if(emptyQA)state.items=[];
  state.days={[todayKey()]:{missions:[],claims:{}}};return {data:JSON.stringify(state),revision:0};
}
const rows=new Map<string,{data:string;revision:number}>(JSON.parse(sessionStorage.getItem(key)??'[]'));
function persist(){sessionStorage.setItem(key,JSON.stringify([...rows]));}
const repository={initialize:async(account:string)=>{if(!rows.has(account)){rows.set(account,initial(account));persist();}},
  read:async(account:string)=>rows.has(account)?structuredClone(rows.get(account)!):null,
  compareAndSwap:async(account:string,revision:number,data:string)=>{
    if(failNext){failNext=false;throw Error('SYNTHETIC write failure');}
    if(rows.get(account)?.revision!==revision)return false;rows.set(account,{data,revision:revision+1});persist();return true;
  }};
const nativeFetch=window.fetch.bind(window);
window.fetch=async(input,init={})=>{
  const url=new URL(input instanceof Request?input.url:String(input),location.href);
  if(url.origin!==location.origin)throw Error('SYNTHETIC QA blocks external fetch');
  if(url.pathname==='/api/behavior-identity')return behavioralIdentityResponse(subject);
  if(url.pathname==='/api/state') {
    const identity=subject,api=createTaskStateAPI(async()=>identity,repository);
    const response=await (init.method==='PUT'?api.PUT(new Request(url,init)):api.GET());
    if(init.method!=='PUT'&&delayNextRead){delayNextRead=false;await new Promise<void>(resolve=>{releaseRead=resolve;});}
    if(init.method==='PUT'&&response.ok&&loseNext){loseNext=false;throw Error('SYNTHETIC committed / lost acknowledgement');}
    return response;
  }
  // Test-only timer transport. Reuses timestamp engine; not a real authenticated timer endpoint.
  if(url.pathname==='/api/timer'){
    try{
      const body=JSON.parse(String(init.body)),identity=subject;
      if(!identity)return Response.json({error:'SYNTHETIC signed out'},{status:401});
      const accountId=await behavioralAccountId(identity),row=rows.get(identity);
      if(body.accountId!==accountId||!row||row.revision!==body.revision)return Response.json({error:'SYNTHETIC timer conflict'},{status:409});
      const state=stateSchema.parse(JSON.parse(row.data));
      if(body.action==='start')state.timeTracking=startSession(state.timeTracking,body.activityId,Date.now(),crypto.randomUUID());
      else if(body.action==='stop')state.timeTracking=stopSession(state.timeTracking,body.sessionId,Date.now());
      else return Response.json({error:'SYNTHETIC command unavailable'},{status:400});
      const saved=await repository.compareAndSwap(identity,body.revision,JSON.stringify(state));
      return saved?Response.json({state,accountId,revision:body.revision+1,taskWriteVersion:TASK_WRITE_VERSION}):Response.json({error:'SYNTHETIC conflict'},{status:409});
    }catch{return Response.json({error:'SYNTHETIC timer unavailable'},{status:503});}
  }
  if(url.pathname.startsWith('/api/'))return Response.json({error:'SYNTHETIC QA endpoint unavailable'},{status:503});
  return nativeFetch(input,init);
};
function QA() {
  const [account,setAccount]=useState(subject),[failure,setFailure]=useState(false);
  return <><aside style={{position:'fixed',bottom:0,left:0,right:0,zIndex:9999,background:'#171b22',color:'#dbe4ff',padding:8,fontSize:12,maxHeight:82,overflow:'auto',display:'flex',gap:12,flexWrap:'wrap'}}>
    <span>SYNTHETIC QA · 模拟身份/同步 · Vault 锁定 · {account}</span>
    <button onClick={()=>{failNext=true;setFailure(true);}}>{failure?'已设置一次保存失败':'模拟下一次保存失败'}</button>
    <button onClick={()=>{subject=subject?.endsWith('-A')?'SYNTHETIC-account-B':'SYNTHETIC-account-A';setAccount(subject);window.dispatchEvent(new Event('focus'));}}>切换合成账号 A/B</button>
    {contextQA&&<button onClick={()=>{const row=subject?rows.get(subject):null;if(row){const state=JSON.parse(row.data);state.items[0].title+=' · 并发修改';rows.set(subject!,{data:JSON.stringify(state),revision:row.revision+1});persist();}}}>模拟并发更新</button>}
    <button onClick={()=>{delayNextRead=true;}}>延迟下一次读取</button>
    <button onClick={()=>{try{localStorage.removeItem(RESTART_KEY);window.dispatchEvent(new StorageEvent('storage',{key:RESTART_KEY}));}finally{releaseRead?.();releaseRead=null;}}}>撤回提示并释放读取</button>
    <button onClick={()=>{loseNext=true;}}>模拟写入成功但丢响应</button>
    <button onClick={()=>{subject=null;setAccount(null);window.dispatchEvent(new Event('focus'));}}>模拟退出登录</button>
    <button onClick={()=>{Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new DOMException('SYNTHETIC unavailable');}});}}>模拟存储不可用（刷新恢复）</button>
    <button onClick={()=>{const original=Date.now;Date.now=()=>original()+3*60*60*1000;window.dispatchEvent(new Event('focus'));}}>模拟显示时钟前跳（刷新恢复）</button>
    <button onClick={()=>{document.documentElement.style.setProperty('--qa-width',document.documentElement.style.getPropertyValue('--qa-width')?'':'390px');}}>切换窄屏容器</button>
  </aside><div style={{maxWidth:'var(--qa-width,100%)',margin:'0 auto',paddingBottom:52}}><Home/></div></>;
}
createRoot(document.getElementById('root')!).render(<QA/>);
