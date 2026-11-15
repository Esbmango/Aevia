// All accounts, exports, prose and SQL rows are SYNTHETIC; never a production migration.
import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';
import {execFileSync} from 'node:child_process';import ts from 'typescript';
import {fixture,taskState,A,B,SITE,NOW,PASS,backup,initialState,behavioralAccountId} from './fixtures.mjs';
const require=createRequire(import.meta.url),m=require(path.join(process.env.AETIVA_RECOVERY_MODULES,'lib/migration/package.js'));
const meta=async(profile='taskWriteVersion-1-model2')=>({origin:'https://life-ops-ethan-0917.esbmango.chatgpt.site',profile,account:await behavioralAccountId(A),revision:7,evidence:'SYNTHETIC'});
const empty=()=>{const s=initialState();s.items=[];return s;};
const old=()=>{const s=taskState();for(const t of s.items)delete t.recoveryCheckpoint;return s;};
async function disposableTarget(f){const row=await f.target.read(A);await f.target.lease(A,row.generation).compareAndSwap(A,row.revision,JSON.stringify(empty()));return f.target.read(A);}

test('v14 source profile matches actual pinned schema; export adds only explicit checkpoint nulls',async()=>{
 // Compile only pinned historical schema in memory to validate fixture against actual v14, not a mock schema.
 const src=execFileSync('git',['show','8ef8ec6:lib/life.ts'],{encoding:'utf8'}).replace("'./time'",JSON.stringify(path.join(process.env.AETIVA_RECOVERY_MODULES,'lib/time.js')));
 const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};new Function('require','module','exports',js)(require,module,module.exports);
 const original=old();assert.deepEqual(module.exports.stateSchema.parse(original),original);
 original.items.push({...structuredClone(original.items[0]),id:'SYNTHETIC-duplicate-title'});
 const p=await m.prepareMigration(original,await meta('v14-8ef8ec6-model2'),true);
 assert.deepEqual(p.payload.original,original);assert.deepEqual(m.fieldDifferences(original,p.payload.state),p.payload.additions);
 assert.ok(p.payload.state.items.every(t=>t.recoveryCheckpoint===null));assert.equal(p.payload.state.items[0].execution,'blocked');
 assert.equal(p.payload.idMapping.length,3);assert.deepEqual(p.payload.state.items[0].subtasks,original.items[0].subtasks);
 assert.equal((await m.reconcile(p,p.payload.state)).exact,true);
});
test('migration encrypt → validate → dry run → independent restore preserves state except explicit revision fencing',async t=>{
 const f=await fixture();t.after(()=>f.cleanup());const original=taskState();
 const p=await m.prepareMigration(original,await meta(),true),sealed=await backup.sealMigrationDocument(p,PASS);
 const validated=await m.validateMigration(await backup.openMigrationDocument(sealed,PASS));assert.deepEqual(validated,p);
 const before=await disposableTarget(f),sourceBefore=await f.source.read(A),bBefore=await f.target.read(B);
 const target={site:SITE,account:await behavioralAccountId(A),database:f.target.databaseId,revision:before.revision,generation:before.generation};
 const mapping={sourceAccount:p.payload.source.account,targetAccount:target.account,epoch:1};
 const plan=await m.syntheticRestorePackage(p,target,empty(),mapping,{account:target.account,epoch:1},true);
 f.state.time=Date.now();const preview=await f.restorer.preview(plan.backup);assert.deepEqual(await f.target.read(A),before);
 const restored=await f.restorer.restore(plan.backup,preview.intent,preview.signature,true);
 const actual=JSON.parse((await f.target.read(A)).data);assert.deepEqual(actual,preview.after);
 assert.deepEqual(m.fieldDifferences(p.payload.state,actual),['/items/0/executionRevision','/items/1/executionRevision']);
 assert.deepEqual(actual.items[0].recoveryCheckpoint,original.items[0].recoveryCheckpoint);
 assert.deepEqual(actual.days,original.days);assert.deepEqual(actual.growth,original.growth);assert.equal(actual.items[1].done,true);
 assert.deepEqual(await f.source.read(A),sourceBefore);assert.deepEqual(await f.target.read(B),bBefore);assert.notEqual(restored.generation,before.generation);
 await assert.rejects(f.restorer.restore(plan.backup,preview.intent,preview.signature,true));
 assert.equal(await f.target.lease(A,before.generation).compareAndSwap(A,restored.revision,JSON.stringify(empty())),false);
});
test('wrong account/epoch, nonempty destinations, repeated titles, active timers and real import are refused',async()=>{
 const p=await m.prepareMigration(taskState(),await meta(),true),account=p.payload.source.account,target={site:SITE,account,database:'00000000-0000-4000-8000-000000003102',revision:0,generation:crypto.randomUUID()},mapping={sourceAccount:account,targetAccount:account,epoch:1};
 const invoke=(pkg=p,before=empty(),current={account,epoch:1})=>m.syntheticRestorePackage(pkg,target,before,mapping,current,true);
 await assert.rejects(invoke(p,taskState()));await assert.rejects(m.syntheticRestorePackage(p,target,empty(),{...mapping,sourceAccount:await behavioralAccountId(B)},{account,epoch:1},true));await assert.rejects(invoke(p,empty(),{account,epoch:2}));await assert.rejects(invoke(p,empty(),{account:await behavioralAccountId(B),epoch:1}));
 const real=await m.prepareMigration(taskState(),{...await meta(),evidence:'user_export'},true);await assert.rejects(invoke(real));
 const prefs=empty();prefs.identity.motto='SYNTHETIC personal';await assert.rejects(invoke(p,prefs));
 const running=taskState();running.timeTracking.sessions[0].end=null;await assert.rejects(invoke(await m.prepareMigration(running,await meta(),true)));
});
test('unknown fields, corruption, incompatible schema, missing account mapping and wrong passphrase fail closed',async()=>{
 const original=old(),metadata=await meta('v14-8ef8ec6-model2');
 await assert.rejects(m.prepareMigration(original,metadata,false));await assert.rejects(m.prepareMigration({...original,unknownHistory:['SYNTHETIC']},metadata,true));
 await assert.rejects(m.prepareMigration({...original,modelVersion:3},metadata,true));
 const p=await m.prepareMigration(original,metadata,true),bad=structuredClone(p);bad.payload.state.items[0].done=true;
 await assert.rejects(m.validateMigration(bad));bad.sha256=await backup.hash(bad.payload);await assert.rejects(m.validateMigration(bad));
 const sealed=await backup.sealMigrationDocument(p,PASS);const corrupted=JSON.parse(sealed);corrupted.ciphertext=(corrupted.ciphertext[0]==='0'?'1':'0')+corrupted.ciphertext.slice(1);await assert.rejects(backup.openMigrationDocument(JSON.stringify(corrupted),PASS));await assert.rejects(backup.openMigrationDocument(sealed,'SYNTHETIC-wrong-passphrase'));
 await assert.rejects(backup.openBackup(sealed,PASS,{site:SITE,account:metadata.account},Date.now()));
 const changed=structuredClone(p.payload.state);changed.items[0].subtasks[0].done=false;
 const r=await m.reconcile(p,changed);assert.equal(r.exact,false);assert.ok(r.differences.includes('/items/0/subtasks/0/done'));
});
