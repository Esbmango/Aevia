"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useCallback,useEffect,useState} from 'react';
import Home from '@/app/page';
import {StagingConnection,type StagingView} from '@/lib/staging-connection';
import {clearRestartNavigation} from '@/lib/restart-navigation';
import {Button} from './ui/button';
import {BackupActions} from './backup-actions-context';
import {JsonImport} from './json-import';
import {WorkspaceLoading} from './workspace-loading';
import {BootSequence} from './boot-sequence';
import {startupPhase} from '@/lib/startup-presentation';
import {IntegrationCredentials} from './integration-credentials';

/** Explicit staging composition, not imported by the production page or selected by URL/localStorage. */
export function StagingWorkspace({connection}:{connection:StagingConnection}) {useLocale();
  const [view,setView]=useState<StagingView>({epoch:0,status:'checking',message:''});
  const [originVerified,setOriginVerified]=useState(false);
  const [opened,setOpened]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [started,setStarted]=useState(false),[accountLoad,setAccountLoad]=useState({pending:true,failed:false});
  const reportAccountLoad=useCallback((pending:boolean,failed:boolean)=>{
    setAccountLoad(previous=>previous.pending===pending&&previous.failed===failed?previous:{pending,failed});
    if(!pending&&!failed)setStarted(true);
  },[]);
  useEffect(()=>{
    if(window.location.origin!==connection.origin){setError(tr("测试 origin 不匹配，未连接。"));return;}
    setOriginVerified(true);
    let prior=0;
    const unsubscribe=connection.subscribe(next=>{
      if(next.epoch!==prior){try{clearRestartNavigation(window.localStorage);}catch{/* optional storage */}setOpened(false);setAccountLoad({pending:true,failed:false});prior=next.epoch;}
      if(next.status==='ready')setOpened(true);
      setView(next);
    });
    void connection.connect().catch(()=>{});
    return ()=>{unsubscribe();};
  },[connection]);
  async function initialize(){if(busy)return;setBusy(true);setError('');try{await connection.initialize(true);}catch{setError(tr("初始化未确认；请重新连接核对。没有自动重复创建。"));}finally{setBusy(false);}}
  const phase=startupPhase({originVerified,originError:!originVerified&&!!error,connection:view.status,accountPending:accountLoad.pending,accountFailed:accountLoad.failed});
  return <>
    <BootSequence ready={phase==='ready'} failed={phase==='blocked'}/>
    {!originVerified&&error&&<WorkspaceLoading title={tr("无法连接工作台")} detail={error}/>}
    {originVerified&&opened&&<div hidden={view.status!=='ready'}><BackupActions.Provider key={view.epoch} value={<JsonImport connection={connection}/>}><Home transport={connection.fetch} signInHref="/" startupAnimation={false} startupManaged={!started} onLoadStatusChange={reportAccountLoad} syncNotice={<><section className="panel"><h2>{tr("数据与隐私")}</h2><p className="muted">{tr("普通任务、历史和时间记录通过当前账号同步到 AETIVA 云端。加密 Vault 与行为授权单独保存在当前设备和网站中，不会随普通任务自动同步；JSON 备份也不包含 Vault。")}</p><p className="meta">{tr("当前为独立的 Personal Beta 环境，与旧版网站分开保存。")}</p></section><IntegrationCredentials connection={connection}/></>}/></BackupActions.Provider></div>}
    {originVerified&&view.status!=='ready'&&view.status!=='checking'&&<WorkspaceLoading title={view.status==='initialization-required'?tr("创建空白测试工作台"):view.status==='signed-out'?tr("请重新登录"):tr("暂时无法连接工作台")}
      detail={view.status==='initialization-required'?tr("这个已验证的测试账号还没有任务数据。只有你确认后才创建空白记录；不会导入正式版任务、Vault 或授权。"):view.message||undefined}>
      {view.status==='initialization-required'?<Button disabled={busy} onClick={()=>void initialize()}>{busy?tr("正在确认…"):tr("确认创建空白测试工作台")}</Button>:<Button disabled={busy} onClick={()=>{setError('');void connection.connect().catch(()=>{});}}>{tr("重新连接")}</Button>}
      {(view.status==='signed-out'||view.status==='unavailable')&&<a href="/" target="_top">{tr("通过 Access 重新登录（不会自动重试保存）")}</a>}
      {error&&<p role="alert">{error}</p>}
    </WorkspaceLoading>}
  </>;
}
