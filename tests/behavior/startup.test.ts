import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startupPhase,startupTheme} from '../../lib/startup-presentation';

test('UX-002 the original boot design is available without a minimum display gate',()=>{
  const source=readFileSync('components/aevia-system.tsx','utf8');
  assert.ok(!source.includes('setElapsed'),'loading must not wait for the previous one-second gate');
  const boot=readFileSync('components/boot-sequence.tsx','utf8');
  assert.ok(boot.includes('aetiva-symbol.svg?inline')&&boot.includes('aetiva-wordmark.svg?inline'),'first-frame brand must not wait for two authenticated asset requests');
  // The original two-sided connecting rails and the two-line track (restored 2026-11-29) stay part of the launch.
  assert.ok(boot.includes('<div className="boot-rail boot-left"/><div className="boot-rail boot-right"/>')&&boot.includes('<div className="boot-track"><i/><i/></div>'),'launch keeps the original connecting lines');
  const css=readFileSync('app/styles/interface.css','utf8');
  assert.ok(css.includes('@keyframes boot-left')&&css.includes('@keyframes boot-right')&&css.includes('.boot-track i+i{animation-name:boot-right}'),'connecting lines keep their original motion');
});

test('UX-002 one startup stays loading through origin, verified identity and actual task hydration',()=>{
  const pending={originVerified:false,originError:false,connection:'checking' as const,accountPending:true,accountFailed:false};
  assert.equal(startupPhase(pending),'loading');
  assert.equal(startupPhase({...pending,originVerified:true}),'loading');
  const identityReady={...pending,originVerified:true,connection:'ready' as const};
  assert.equal(startupPhase(identityReady),'loading'); // Identity alone cannot reveal a task snapshot.
  assert.equal(startupPhase({...identityReady,accountPending:false}),'ready');
  assert.equal(startupPhase({...identityReady,accountPending:false,accountFailed:true}),'blocked');
});
test('UX-002 failed identity/load and explicit initialization stop animation in favor of actionable UI',()=>{
  const pending={originVerified:true,originError:false,connection:'ready' as const,accountPending:true,accountFailed:false};
  for(const connection of ['unavailable','signed-out','initialization-required'] as const)assert.equal(startupPhase({...pending,connection}),'blocked');
  assert.equal(startupPhase({...pending,accountFailed:true}),'blocked');
  assert.equal(startupPhase({...pending,originVerified:false,originError:true}),'blocked');
  // A successful explicit retry is allowed to load; no forever-failed/forever-loading latch.
  assert.equal(startupPhase(pending),'loading');
});
test('UX-002 startup restores only validated appearance, falling back to the manifest dark color',()=>{
  for(const raw of [null,'','{broken','null','1','{"theme":"unknown"}','{"accountId":"SYNTHETIC"}'])assert.equal(startupTheme(raw),'dark');
  assert.equal(startupTheme('{"theme":"light"}'),'light');
  assert.equal(startupTheme('{"theme":"dark"}'),'dark');
});
test('UX-002 staging owns one animation across origin, identity and task loading',()=>{
  const source=readFileSync('components/staging-workspace.tsx','utf8');
  assert.ok(source.includes('<BootSequence'));
  assert.ok(source.includes('onLoadStatusChange'));
  assert.ok(source.includes('startupManaged'));
});
