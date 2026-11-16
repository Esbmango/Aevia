import type {TaskAccountSession} from './task-session';

export const ACCOUNT_RECHECK_MS = 60_000;

/** Scheduling only: identity, request fencing and all writers remain in TaskAccountSession.
 * Ordinary blur/hide does not revoke an authenticated in-memory view or abort a save.
 * A real identity error/change still conceals/resets it through the existing session.
 */
export function watchAccountRevalidation(
  session: Pick<TaskAccountSession, 'verify'>,
  doc: EventTarget & {readonly hidden:boolean} = document,
  win: EventTarget = window,
  now:()=>number = Date.now,
) {
  let checkedAt=now(), pending=false, disposed=false;
  const check=async(force=false)=>{
    const time=now();
    if(disposed||doc.hidden||pending||!force&&time>=checkedAt&&time-checkedAt<ACCOUNT_RECHECK_MS)return;
    checkedAt=time;pending=true;
    try{await session.verify();}finally{pending=false;}
  };
  const foreground=()=>{void check();};
  const restored=(event:Event)=>{void check((event as PageTransitionEvent).persisted===true);};
  const timer=setInterval(foreground,ACCOUNT_RECHECK_MS);
  doc.addEventListener('visibilitychange',foreground);
  win.addEventListener('focus',foreground);
  win.addEventListener('pageshow',restored);
  return ()=>{
    disposed=true;clearInterval(timer);
    doc.removeEventListener('visibilitychange',foreground);
    win.removeEventListener('focus',foreground);
    win.removeEventListener('pageshow',restored);
  };
}
