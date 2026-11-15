"use client";
import {useEffect,useState} from 'react';
import Home from '@/app/page';
import {StagingConnection,type StagingView} from '@/lib/staging-connection';
import {clearRestartNavigation} from '@/lib/restart-navigation';
import {Button} from './ui/button';
import {BackupActions} from './backup-actions-context';
import {JsonImport} from './json-import';

/** Explicit staging composition, not imported by the production page or selected by URL/localStorage. */
export function StagingWorkspace({connection}:{connection:StagingConnection}) {
  const [view,setView]=useState<StagingView>({epoch:0,status:'checking',message:''});
  const [originVerified,setOriginVerified]=useState(false);
  const [opened,setOpened]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    if(window.location.origin!==connection.origin){setError('测试 origin 不匹配，未连接。');return;}
    setOriginVerified(true);
    let prior=0;
    const unsubscribe=connection.subscribe(next=>{
      if(next.epoch!==prior){try{clearRestartNavigation(window.localStorage);}catch{/* optional storage */}setOpened(false);prior=next.epoch;}
      if(next.status==='ready')setOpened(true);
      setView(next);
    });
    void connection.connect().catch(()=>{});
    return ()=>{unsubscribe();};
  },[connection]);
  async function initialize(){if(busy)return;setBusy(true);setError('');try{await connection.initialize(true);}catch{setError('初始化未确认；请重新连接核对。没有自动重复创建。');}finally{setBusy(false);}}
  if(!originVerified)return <main className="panel" role="status">{error||'正在核对测试 origin…'}</main>;
  return <>
    <p className="meta" role="status">AETIVA Personal Beta · 独立测试环境 · 普通任务同步与设备本地 Vault 分开保存</p>
    {opened&&<div hidden={view.status!=='ready'}><BackupActions.Provider key={view.epoch} value={<JsonImport connection={connection}/>}><Home transport={connection.fetch} signInHref="/"/></BackupActions.Provider></div>}
    {view.status!=='ready'&&<main className="panel signin" aria-live="polite">
      <h2>{view.status==='initialization-required'?'创建空白测试工作台':'连接独立测试环境'}</h2>
      <p>{view.status==='initialization-required'?'这个已验证的测试账号还没有任务数据。只有你确认后才创建空白记录；不会导入正式版任务、Vault 或授权。':view.message||'账号确认前不显示任务。'}</p>
      {view.status==='initialization-required'?<Button disabled={busy} onClick={()=>void initialize()}>{busy?'正在确认…':'确认创建空白测试工作台'}</Button>:<Button disabled={busy} onClick={()=>{setError('');void connection.connect().catch(()=>{});}}>重新连接</Button>}
      {(view.status==='signed-out'||view.status==='unavailable')&&<a href="/" target="_top">通过 Access 重新登录（不会自动重试保存）</a>}
      {error&&<p role="alert">{error}</p>}
    </main>}
  </>;
}
