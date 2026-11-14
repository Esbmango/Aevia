"use client";
import {createContext, useEffect, useRef, useState, type ReactNode} from 'react';
import {clearRestartNavigation} from '@/lib/restart-navigation';
import {TaskAccountSession, type AccountView} from '@/lib/task-session';
import {Button} from './ui/button';

export const TaskAccountVisible = createContext(true);

export function TaskAccountBoundary({children,transport,signInHref='/signin-with-chatgpt?return_to=/'}: {children: (session: TaskAccountSession, epoch: number) => ReactNode;transport?:typeof fetch;signInHref?:string}) {
  const [session] = useState(() => new TaskAccountSession(transport));
  const [view, setView] = useState<AccountView>({epoch: 0, status: 'checking'});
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
    <TaskAccountVisible.Provider value={view.status === 'ready'}><div hidden={view.status !== 'ready'}>{children(session, view.epoch)}</div></TaskAccountVisible.Provider>
    {view.status !== 'ready' && <main className="panel signin" aria-live="polite">
      <h2>{view.status === 'signed-out' ? '请登录你的工作台' : '正在确认你的账号'}</h2>
      <p>确认前隐藏任务和恢复点。切换账号会清除旧账号的页面与未保存草稿；不会修改已保存的记录。</p>
      {view.status === 'signed-out' ? <a className="primary" href={signInHref} target="_top">登录并继续</a> :
        <Button variant="ghost" onClick={() => session.retry()}>重新验证账号</Button>}
    </main>}
  </>;
}
