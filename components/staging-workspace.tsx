"use client";
import {useEffect,useState} from 'react';
import Home from '@/app/page';
import {StagingConnection,type StagingView} from '@/lib/staging-connection';
import {clearRestartNavigation} from '@/lib/restart-navigation';
import {Button} from './ui/button';
import {BackupActions} from './backup-actions-context';
import {JsonImport} from './json-import';
import {WorkspaceLoading} from './workspace-loading';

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
  if(!originVerified)return <WorkspaceLoading detail={error||undefined}/>;
  return <>
    {opened&&<div hidden={view.status!=='ready'}><BackupActions.Provider key={view.epoch} value={<JsonImport connection={connection}/>}><Home transport={connection.fetch} signInHref="/" startupAnimation={false} syncNotice={<section className="panel"><h2>数据与隐私</h2><p className="muted">普通任务、历史和时间记录通过当前账号同步到 AETIVA 云端。加密 Vault 与行为授权单独保存在当前设备和网站中，不会随普通任务自动同步；JSON 备份也不包含 Vault。</p><p className="meta">当前为独立的 Personal Beta 环境，与旧版网站分开保存。</p></section>}/></BackupActions.Provider></div>}
    {view.status!=='ready'&&<WorkspaceLoading title={view.status==='initialization-required'?'创建空白测试工作台':undefined}
      detail={view.status==='initialization-required'?'这个已验证的测试账号还没有任务数据。只有你确认后才创建空白记录；不会导入正式版任务、Vault 或授权。':view.message||undefined}>
      {view.status==='initialization-required'?<Button disabled={busy} onClick={()=>void initialize()}>{busy?'正在确认…':'确认创建空白测试工作台'}</Button>:<Button disabled={busy} onClick={()=>{setError('');void connection.connect().catch(()=>{});}}>重新连接</Button>}
      {(view.status==='signed-out'||view.status==='unavailable')&&<a href="/" target="_top">通过 Access 重新登录（不会自动重试保存）</a>}
      {error&&<p role="alert">{error}</p>}
    </WorkspaceLoading>}
  </>;
}
