import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {watchAccountRevalidation,ACCOUNT_RECHECK_MS} from '../../lib/account-revalidation';
import {TaskAccountSession,type AccountView} from '../../lib/task-session';
import {initialState,TASK_WRITE_VERSION} from '../../lib/life';
import {homeSource,hasCode} from './source';

class Visibility extends EventTarget {hidden=false;}
const A='u_'+'a'.repeat(64),B='u_'+'b'.repeat(64);
function deferred(){let resolve!:()=>void;return {promise:new Promise<void>(r=>resolve=r),resolve:()=>resolve()};}
async function setup(){
  const state=initialState(),doc=new Visibility(),win=new EventTarget();
  let time=1000,identityCalls=0,account=A,denied=false,hold:ReturnType<typeof deferred>|null=null;
  let view:AccountView={epoch:0,status:'checking'};
  const session=new TaskAccountSession(async(input)=>{
    if(input==='/api/behavior-identity'){
      identityCalls++;if(hold)await hold.promise;
      return denied?Response.json({}, {status:401}):Response.json({userId:account});
    }
    return Response.json({accountId:account,state,revision:0,taskWriteVersion:TASK_WRITE_VERSION});
  });
  session.subscribe(next=>view=next);
  assert.equal(session.lease(A,0),null); // No locally invented initial identity.
  await session.read(0);
  const stop=watchAccountRevalidation(session,doc,win,()=>time);
  const foreground=()=>{win.dispatchEvent(new Event('focus'));doc.dispatchEvent(new Event('visibilitychange'));};
  return {session,doc,win,foreground,stop,state,view:()=>view,calls:()=>identityCalls,
    advance:(ms=ACCOUNT_RECHECK_MS)=>time+=ms,account:(next:string)=>account=next,denied:()=>denied=true,
    hold:()=>{hold=deferred();return hold;}};
}
const flush=()=>new Promise<void>(resolve=>setImmediate(resolve));

test('UX-001 window focus/visibility do not suspend an already verified task account',()=>{
  const source=readFileSync('components/task-account-boundary.tsx','utf8');
  assert.ok(!source.includes('session.suspend()'),'ordinary window events must not hide private UI or cancel an active save');
  assert.ok(source.includes('watchAccountRevalidation'));
});

test('UX-001 ten foreground/blur cycles preserve page, lease and data without ten identity requests',async()=>{
  const t=await setup();try{
    const calls=t.calls(),lease=t.session.lease(A,0)!,state=structuredClone(t.state);
    for(let i=0;i<10;i++){
      t.win.dispatchEvent(new Event('blur'));t.doc.hidden=true;t.doc.dispatchEvent(new Event('visibilitychange'));
      t.doc.hidden=false;t.foreground();
      assert.equal(t.view().status,'ready');assert.equal(t.session.live(lease),true);
    }
    await flush();assert.equal(t.calls(),calls);assert.deepEqual(t.state,state);
  }finally{t.stop();t.session.dispose();}
});
test('UX-001 due background validation is single-flight and never clears verified UI while pending',async()=>{
  const t=await setup();try{
    const calls=t.calls(),lease=t.session.lease(A,0)!,hold=t.hold();t.advance();
    t.foreground();t.foreground();await flush();
    assert.equal(t.calls(),calls+1);assert.equal(t.view().status,'ready');assert.ok(t.session.live(lease));
    hold.resolve();await flush();t.foreground();await flush();assert.equal(t.calls(),calls+1);
  }finally{t.stop();t.session.dispose();}
});
test('UX-001 confirmed account change/expiry still hides prior tasks and rejects old writers',async()=>{
  for(const mode of ['account','expiry']){
    const t=await setup();try{
      const lease=t.session.lease(A,0)!;
      if(mode==='account')t.account(B);else t.denied();
      t.advance();t.foreground();await flush();
      assert.notEqual(t.view().status,'ready');assert.equal(t.session.live(lease),false);
      await assert.rejects(t.session.write('/api/state',{accountId:A,state:t.state,revision:0},lease));
    }finally{t.stop();t.session.dispose();}
  }
});
test('UX-001 hidden tabs skip checks, BFCache restoration revalidates, cleanup removes all hooks',async()=>{
  const t=await setup();try{
    const before=t.calls();t.advance();t.doc.hidden=true;t.foreground();await flush();assert.equal(t.calls(),before);
    t.doc.hidden=false;t.foreground();await flush();assert.equal(t.calls(),before+1);
    const restore=new Event('pageshow');Object.defineProperty(restore,'persisted',{value:true});
    t.win.dispatchEvent(restore);await flush();assert.equal(t.calls(),before+2);
    t.stop();t.advance();t.foreground();await flush();assert.equal(t.calls(),before+2);
  }finally{t.stop();t.session.dispose();}
});
test('UX-001 staging bundles the existing SVG brand resources and removes the permanent test banner',()=>{
  const build=readFileSync('scripts/build-staging-app.mjs','utf8');
  assert.ok(build.includes("'branding'"),'CSS masks need the actual public/branding directory');
  const shell=readFileSync('components/staging-workspace.tsx','utf8');
  assert.ok(!shell.includes('<p className="meta" role="status">AETIVA Personal Beta'));
  assert.ok(shell.includes('startupAnimation={false}'));
  assert.ok(!hasCode(homeSource(),'<div className="brand"><Brand tagline/>'));
});

test('FINAL-001 Vault inventory reads keep the active account lease and reject a switched identity',async()=>{
  const t=await setup();
  try {
    const lease=t.session.lease(A,0)!;
    const fresh=await t.session.inspect(lease);
    assert.equal(fresh.accountId,A);
    assert.equal(t.session.live(lease),true);
    t.account(B);
    await assert.rejects(t.session.inspect(lease));
    assert.equal(t.session.live(lease),false);
  }finally{t.stop();t.session.dispose();}
});
