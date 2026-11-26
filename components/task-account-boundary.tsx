"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {createContext, useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {accountLoadingMessage} from '@/lib/account-bootstrap';
import {watchAccountRevalidation} from '@/lib/account-revalidation';
import {clearRestartNavigation} from '@/lib/restart-navigation';
import {TaskAccountSession, type AccountView} from '@/lib/task-session';
import {Button} from './ui/button';
import {WorkspaceLoading} from './workspace-loading';

export const TaskAccountVisible = createContext(true);
export const AccountLoadFeedback = createContext<(epoch:number,failed:boolean)=>void>(()=>{});

export function TaskAccountBoundary({children,transport,signInHref='/signin-with-chatgpt?return_to=/',startupManaged=false,onLoadStatusChange}: {children: (session: TaskAccountSession, epoch: number) => ReactNode;transport?:typeof fetch;signInHref?:string;startupManaged?:boolean;onLoadStatusChange?:(pending:boolean,failed:boolean)=>void}) {useLocale();
  const [session] = useState(() => new TaskAccountSession(transport));
  const [view, setView] = useState<AccountView>({epoch: 0, status: 'checking'});
  const [loadFailed,setLoadFailed]=useState(false);
  const reportLoad=useCallback((epoch:number,failed:boolean)=>{if(session.sameScope(epoch))setLoadFailed(failed);},[session]);
  const message=accountLoadingMessage(view.status,loadFailed);
  const observed=useRef({epoch:0,authenticated:false});
  useEffect(()=>{onLoadStatusChange?.(view.status!=='ready',loadFailed||view.status==='paused'||view.status==='signed-out');},[view.status,loadFailed,onLoadStatusChange]);
  useEffect(() => {
    const unsubscribe = session.subscribe(next=>{
      const previous=observed.current;
      if(next.status==='signed-out'||previous.authenticated&&next.epoch!==previous.epoch){
        try{clearRestartNavigation(window.localStorage);}catch{/* unavailable storage cannot block sign-in */}
      }
      observed.current={epoch:next.epoch,authenticated:previous.authenticated||next.status==='ready'};
      setView(next);
    });
    const stopRevalidation=watchAccountRevalidation(session);
    return () => {stopRevalidation(); unsubscribe(); session.dispose();};
  }, [session]);
  return <>
    <AccountLoadFeedback.Provider value={reportLoad}><TaskAccountVisible.Provider value={view.status === 'ready'}><div hidden={view.status !== 'ready'}>{children(session, view.epoch)}</div></TaskAccountVisible.Provider></AccountLoadFeedback.Provider>
    {view.status !== 'ready' && (!startupManaged||loadFailed||view.status!=='checking') && <WorkspaceLoading title={message.title} detail={message.detail}>
      {view.status === 'signed-out' ? <a className="primary" href={signInHref} target="_top">{tr("登录并继续")}</a> :
        <Button variant="ghost" onClick={() => session.retry()}>{tr("重新验证账号")}</Button>}
    </WorkspaceLoading>}
  </>;
}
