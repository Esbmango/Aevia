// SYNTHETIC-only validator tests; no access to the user-selected real export.
import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import path from 'node:path';
import {duplicateJsonKeys} from '../../scripts/json-key-safety.mjs';
const require=createRequire(import.meta.url),{inspectExport}=require(path.join(process.env.AETIVA_RECOVERY_MODULES,'lib/migration/inspect-export.js'));
const {initialState,itemSchema}=require(path.join(process.env.AETIVA_RECOVERY_MODULES,'lib/life.js'));
const {saveRecoveryPoint}=require(path.join(process.env.AETIVA_RECOVERY_MODULES,'lib/task-recovery.js'));
function taskState(label){
 const s=initialState();s.items=[saveRecoveryPoint(itemSchema.parse({id:'SYNTHETIC-task',kind:'todo',title:'SYNTHETIC '+label,execution:'blocked',subtasks:[{title:'SYNTHETIC done',done:true},{title:'SYNTHETIC pending',done:false}]}),{doneSummary:'SYNTHETIC progress',blockingReason:'',nextPhysicalAction:''},'00000000-0000-4000-8000-000000003103',new Date().toISOString()),itemSchema.parse({id:'SYNTHETIC-done',kind:'todo',title:'SYNTHETIC completed',done:true})];
 s.timeTracking.sessions=[{id:'SYNTHETIC-timer',activityId:'study',name:'SYNTHETIC study',color:'#205fdf',start:'2026-11-06T10:00:00.000Z',end:'2026-11-06T10:10:00.000Z'}];return s;
}
const secret='SYNTHETIC-PRIVATE-NEVER-PRINT';
const fixture=()=>{const s=taskState(secret);s.identity.history=[{id:'SYNTHETIC-id',text:secret,from:'2026-01-01',until:'2026-02-01'}];return s;};
test('exact known state is compatible but never gains source provenance or import permission',async()=>{
 const s=fixture(),r=await inspectExport(s);assert.deepEqual(r.matchingProfiles,['taskWriteVersion-1-model2']);
 assert.equal(r.statistics.records,2);assert.equal(r.statistics.completedTodos,1);assert.equal(r.statistics.substeps,2);assert.equal(r.statistics.completedSubsteps,1);assert.equal(r.statistics.mottoHistoryRecords,1);assert.equal(r.statistics.checkpoints,1);
 assert.equal(r.provenance.status,'SOURCE PROVENANCE UNVERIFIED');assert.equal(r.realMigration,'NO-GO');assert.equal(r.importPerformed,false);assert.ok(!JSON.stringify(r).includes(secret));
});
test('pinned v14 omits checkpoint; new-schema defaults are diagnosed without silently rewriting the source',async()=>{
 const s=fixture();for(const t of s.items)delete t.recoveryCheckpoint;const original=JSON.stringify(s),r=await inspectExport(s);
 assert.deepEqual(r.matchingProfiles,['v14-8ef8ec6-model2']);assert.equal(r.supportedData.recovery,'null_field_addition_only_missing_prose_not_reconstructed');
 assert.equal(r.profiles[1].risks.missingDefaultedFields,2);assert.equal(JSON.stringify(s),original);
});
test('missing/default/normalization risks and unknown fields fail exactness without leaking keys or values',async()=>{
 let s=fixture();delete s.items[0].notes;let r=await inspectExport(s);assert.deepEqual(r.matchingProfiles,[]);assert.ok(r.profiles.some(p=>p.risks.missingDefaultedFields>0));
 s=fixture();s.items[0][secret]=secret;r=await inspectExport(s);assert.deepEqual(r.matchingProfiles,[]);assert.ok(r.profiles.every(p=>p.risks.unknownFields>0));assert.ok(!JSON.stringify(r).includes(secret));
 s=fixture();s.items[0].title=' '+s.items[0].title+' ';r=await inspectExport(s);assert.ok(r.profiles.every(p=>p.wouldAlterSource));assert.equal(r.statistics,null);
});
test('duplicate identities and invalid checkpoint references are counted and block conversion',async()=>{
 let s=fixture();s.items[1].id=s.items[0].id;let r=await inspectExport(s);assert.equal(r.references.duplicateIds,1);assert.equal(r.compatibility.existingConverterAccepted,false);
 s=fixture();s.items[0].recoveryCheckpoint.taskId='SYNTHETIC-other';r=await inspectExport(s);assert.equal(r.references.invalidCheckpointReferences,1);assert.equal(r.compatibility.existingConverterAccepted,false);
});
test('unresolved links/history and running timers require review, never automatic repair',async()=>{
 const s=fixture();s.items[0].link='SYNTHETIC-missing-target';s.timeTracking.sessions[0].end=null;
 const r=await inspectExport(s);assert.equal(r.references.unresolvedActiveLinks,1);assert.equal(r.statistics.activeTimers,1);assert.equal(r.compatibility.referenceReviewRequired,true);assert.ok(!JSON.stringify(r).includes('SYNTHETIC-missing-target'));
});
test('Vault/behavior/wrapped exports and unknown root fields are blocked before nested inspection',async()=>{
 for(const v of [{vault:{[secret]:secret}},{events:[{[secret]:secret}]},{ciphertext:secret},{state:fixture(),accountId:secret,revision:4,signature:secret}]){
  const r=await inspectExport(v);assert.deepEqual(r.matchingProfiles,[]);assert.equal(r.statistics,null);assert.ok(!JSON.stringify(r).includes(secret));assert.equal(r.provenance.status,'SOURCE PROVENANCE UNVERIFIED');
 }
});
test('network guard denies fetch, native HTTP and child processes',()=>{
 const r=spawnSync(process.execPath,['--import','./scripts/offline-export-guard.mjs','--input-type=module','-e',`import http from 'node:http';import cp from 'node:child_process';let count=0;for(const fn of [()=>fetch('https://example.invalid'),()=>http.get('https://example.invalid'),()=>cp.spawnSync('anything')])try{fn()}catch{count++}console.log(count);`],{encoding:'utf8',env:{}});
 assert.equal(r.status,0);assert.equal(r.stdout.trim(),'3');
});
test('offline worker hashes original bytes read-only and emits only safe summary; malformed JSON stays redacted',t=>{
 const directory=mkdtempSync(path.resolve('work/export-inspection-SYNTHETIC-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const file=path.join(directory,'selected.json'),text=JSON.stringify(fixture(),null,2),bytes=Buffer.from(text);writeFileSync(file,bytes);
 const run=()=>spawnSync(process.execPath,['--import','./scripts/offline-export-guard.mjs','scripts/inspect-v14-export.mjs',file],{encoding:'utf8',env:{AETIVA_OFFLINE_MODULES:process.env.AETIVA_RECOVERY_MODULES}});
 const result=run();assert.equal(result.status,0);const r=JSON.parse(result.stdout);assert.equal(r.file.sha256,createHash('sha256').update(bytes).digest('hex'));assert.deepEqual(readFileSync(file),bytes);assert.ok(!result.stdout.includes(secret));assert.equal(r.offline,true);
 writeFileSync(file,'{"title":"'+secret+'" invalid');const bad=run();assert.equal(bad.status,2);assert.ok(!bad.stdout.includes(secret));assert.ok(!bad.stderr.includes(secret));
});

test('escaped duplicate JSON keys cannot silently discard input fields',()=>{
 assert.equal(duplicateJsonKeys('{"a":1,"a":2}'),1);
 assert.equal(duplicateJsonKeys('{"a":1,"\\u0061":2}'),1);
 assert.equal(duplicateJsonKeys('{"a":[{"x":1},{"x":2}],"s":"quoted \\"a\\""}'),0);
});

test('target-link review distinguishes missing, wrong-type and self references without guessing deletion or changing data',async()=>{
 for(const [kind,key] of [['missing','SYNTHETIC-absent'],['wrong_type','SYNTHETIC-done'],['self','SYNTHETIC-task']]){
  const s=fixture();s.items[0].link=key;const before=JSON.stringify(s),r=await inspectExport(s);
  assert.equal(r.linkReview[kind],1);assert.equal(r.linkReview.deletionConfirmed,false);assert.equal(r.linkReview.action,'PRESERVE_ORIGINAL');assert.equal(JSON.stringify(s),before);assert.ok(!JSON.stringify(r).includes(key));
 }
});

test('valid large UTF-8 state can exceed staging capacity without relaxing validation or attempting import',async()=>{
 const s=fixture();s.items=Array.from({length:8},(_,i)=>itemSchema.parse({id:'SYNTHETIC-large-'+i,kind:'todo',title:'SYNTHETIC bounded task',notes:'SYNTHETIC '+'界'.repeat(25000)}));
 const r=await inspectExport(s);assert.equal(r.compatibility.existingConverterAccepted,true);assert.ok(r.compatibility.minimumStateWriteUtf8Bytes>256000);assert.equal(r.realMigration,'NO-GO');assert.equal(r.importPerformed,false);
});
