import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {homeSource,hasCode} from './source';
import {accountLoadingMessage} from '../../lib/account-bootstrap';
test('503 hydration is a visible retryable load failure, never endless account confirmation',()=>{
 assert.equal(accountLoadingMessage('checking',true).title,'暂时无法读取工作台');
 assert.equal(accountLoadingMessage('signed-out',true).title,'请登录你的工作台');
 assert.equal(accountLoadingMessage('checking',false).title,'正在连接工作台');
 const boundary=readFileSync('components/task-account-boundary.tsx','utf8'),home=homeSource();
 assert.ok(boundary.includes('AccountLoadFeedback.Provider'));assert.ok(hasCode(home,'reportAccountLoad(accountEpoch,true)'));
});

test('actual Session keeps 503/401 separate, no lease until hydration; retry restores only current account',async()=>{
 const {TaskAccountSession}=await import('../../lib/task-session');const {behavioralAccountId}=await import('../../lib/behavior/account');const {initialState,TASK_WRITE_VERSION}=await import('../../lib/life');
 const accountId=await behavioralAccountId('SYNTHETIC-local-bootstrap');let mode='503';let view:{epoch:number;status:any}={epoch:0,status:'checking'};
 const session=new TaskAccountSession(async input=>{
  if(String(input)==='/api/behavior-identity')return mode==='401'?Response.json({}, {status:401}):Response.json({userId:accountId});
  return mode==='503'?Response.json({code:'unavailable'}, {status:503}):Response.json({accountId,state:initialState(),revision:0,taskWriteVersion:TASK_WRITE_VERSION});
 });session.subscribe(next=>view=next);
 await assert.rejects(session.read(view.epoch));assert.equal(session.lease(accountId,view.epoch),null);assert.equal(accountLoadingMessage(view.status,true).title,'暂时无法读取工作台');
 mode='401';session.retry();await assert.rejects(session.read(view.epoch));assert.equal(view.status,'signed-out');
 mode='ready';session.retry();const result=await session.read(view.epoch);assert.ok(session.lease(result.accountId,view.epoch));
 session.dispose();assert.equal(session.lease(result.accountId,view.epoch),null);
});
