"use client";
import {createContext, useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {accountLoadingMessage} from '@/lib/account-bootstrap';
import {clearRestartNavigation} from '@/lib/restart-navigation';
import {TaskAccountSession, type AccountView} from '@/lib/task-session';
import {Button} from './ui/button';

export const TaskAccountVisible = createContext(true);
export const AccountLoadFeedback = createContext<(epoch:number,failed:boolean)=>void>(()=>{});

export function TaskAccountBoundary({children,transport,signInHref='/signin-with-chatgpt?return_to=/'}: {children: (session: TaskAccountSession, epoch: number) => ReactNode;transport?:typeof fetch;signInHref?:string}) {
  const [session] = useState(() => new TaskAccountSession(transport));
  const [view, setView] = useState<AccountView>({epoch: 0, status: 'checking'});
  const [loadFailed,setLoadFailed]=useState(false);
  const reportLoad=useCallback((epoch:number,failed:boolean)=>{if(session.sameScope(epoch))setLoadFailed(failed);},[session]);
  const message=accountLoadingMessage(view.status,loadFailed);
  const observed=useRef({epoch:0,authenticated:false});
  useEffect(() => {
    const unsubscribe = session.subscribe(next=>{
      const previous=observed.current;
      if(next.status==='signed-out'||previous.authenticated&&next.epoch!==previous.epoch){
        try{clearRestartNavigation(window.localStorage);}catch{/* unavailable storage cannot block sign-in */}
      }
      observed.current={epoch:next.epoch,authenticated:previous.authenticated||next.status==='ready'};
      setView(next);
    });
    const visibility = () => {session.suspend(); if (!document.hidden) session.retry();};
    const focus = () => {if (!document.hidden) {session.suspend(); session.retry();}};
    const hide = () => session.suspend();
    const timer = setInterval(() => {if (!document.hidden) void session.verify();}, 15000);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', focus); window.addEventListener('blur', hide); window.addEventListener('pagehide', hide);
    return () => {clearInterval(timer); unsubscribe(); session.dispose(); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('focus', focus); window.removeEventListener('blur', hide); window.removeEventListener('pagehide', hide);};
  }, [session]);
  return <>
    <AccountLoadFeedback.Provider value={reportLoad}><TaskAccountVisible.Provider value={view.status === 'ready'}><div hidden={view.status !== 'ready'}>{children(session, view.epoch)}</div></TaskAccountVisible.Provider></AccountLoadFeedback.Provider>
    {view.status !== 'ready' && <main className="panel signin" aria-live="polite">
      <h2>{message.title}</h2>
      <p role={loadFailed?'alert':undefined}>{message.detail}</p>
      {view.status === 'signed-out' ? <a className="primary" href={signInHref} target="_top">登录并继续</a> :
        <Button variant="ghost" onClick={() => session.retry()}>重新验证账号</Button>}
    </main>}
  </>;
}
