import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';

test('Personal Beta production import graph excludes model adapters, QA providers and benchmarks',()=>{
  const seen=new Set<string>(),todo=['app/page.tsx'];
  while(todo.length){
    const file=todo.pop()!;if(seen.has(file))continue;seen.add(file);
    assert.ok(!/semantic-decomposition|model-provider|lib\/learning\/execution-|local-model-proxy|tests\/|benchmark|dev-local-ai/.test(file),file);
    const source=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
    function visit(node:ts.Node){
      if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier)){
        const spec=node.moduleSpecifier.text;
        assert.ok(!/@ai-sdk|ollama|anthropic|openai/.test(spec),spec);
        const base=spec.startsWith('@/')?spec.slice(2):spec.startsWith('.')?path.join(path.dirname(file),spec):null;
        if(base){const resolved=[base+'.ts',base+'.tsx',base+'/index.ts',base+'/index.tsx'].find(p=>existsSync(p));if(resolved)todo.push(resolved);}
      }
      ts.forEachChild(node,visit);
    }
    visit(source);
  }
  assert.ok(seen.has('lib/task-decomposition.ts'));assert.ok(seen.has('lib/adaptive-execution.ts'));
  for(const file of ['lib/task-decomposition.ts','lib/task-decomposition-context.ts','lib/adaptive-execution.ts','lib/restart-navigation.ts','lib/task-editor.ts','lib/clock-view.ts','lib/quick-task.ts']){
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon/.test(readFileSync(file,'utf8')),file);
  }
});
const protectedFiles = ['app/api/state/route.ts','app/api/timer/route.ts','lib/life.ts','lib/time.ts','lib/task-session.ts','lib/task-state-api.ts','lib/task-recovery.ts',
    'lib/behavior/vault.ts','lib/behavior/schema.ts','lib/behavior/decision-schema.ts','scripts/check-release-compatibility.mjs',
    'package.json','package-lock.json','.openai/hosting.json'];
const contract=JSON.parse(readFileSync('docs/release/ex-ml0011-contract.json','utf8'));
const finalContract=JSON.parse(readFileSync('docs/release/final001-contract.json','utf8'));
const finalFiles=['lib/behavior/schema.ts','lib/behavior/decision-schema.ts','lib/staging-connection.ts','staging/config.ts','lib/task-session.ts'];
const blob=(commit:string,file:string)=>execFileSync('git',['show',commit+':'+file]);

test('Sprint01 protocol 1 integrity: the final pre-P1 beta preserved every v15 protected file',()=>{
  assert.equal(contract.v15,'1d0c8d8540b1d432d5ce359f689974ef5408279a');
  assert.equal(contract.lastProtocol1Beta,'7fb61708aceddeeed809459c77bad6253ca4904c');
  for(const file of protectedFiles) assert.deepEqual(blob(contract.lastProtocol1Beta,file),blob(contract.v15,file),file);
});
test('protocol 2 review pins exactly the six authorized deltas and preserves all other v15 protections',()=>{
  const changed=protectedFiles.filter(file=>!blob(contract.protocol2Candidate,file).equals(blob(contract.v15,file)));
  assert.deepEqual(changed.sort(),Object.keys(contract.reviewedDelta).sort());
  assert.deepEqual(Object.keys(contract.reviewedFollowup),['lib/task-state-api.ts','scripts/check-release-compatibility.mjs']);
  // The release-gate follow-up may differ from v15 only by the reviewed COMPATIBILITY_FLOOR constant.
  const gate='scripts/check-release-compatibility.mjs',followup=contract.reviewedFollowup[gate],v15Gate=blob(contract.v15,gate).toString('utf8');
  const floorLine=(commit:string)=>`export const COMPATIBILITY_FLOOR = '${commit}';`;
  assert.equal(createHash('sha256').update(v15Gate).digest('hex'),followup.previousSha256);
  assert.equal(v15Gate.split(floorLine(followup.floor.from)).length,2);
  assert.equal(readFileSync(gate,'utf8'),v15Gate.replace(floorLine(followup.floor.from),floorLine(followup.floor.to)));
  for(const file of protectedFiles){
    if(contract.reviewedFollowup[file]){
      assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),contract.reviewedFollowup[file].sha256,file);
      continue;
    }
    const pinned=changed.includes(file)?contract.protocol2Candidate:contract.v15;
    const checked=finalFiles.includes(file)?blob(finalContract.base,file):readFileSync(file);
    assert.ok(checked.equals(blob(pinned,file)),file+' requires a new compatibility review');
  }
  for(const file of contract.additionalPins)assert.ok((finalFiles.includes(file)?blob(finalContract.base,file):readFileSync(file)).equals(blob(contract.protocol2Candidate,file)),file);
  assert.equal(require('../../lib/life').TASK_WRITE_VERSION,contract.writer);
  assert.equal(require('../../lib/staging-connection').STAGING_PROTOCOL,contract.handshake);
});

test('FINAL-001 candidate retains the prior baseline pins and reviews specific current file hashes',()=>{
  assert.equal(finalContract.base,'536962974ee7510a6438484f94e9f85e6cf09351');
  assert.deepEqual(Object.keys(finalContract.reviewedLocalOnly).sort(),[...finalFiles].sort());
  for(const file of finalFiles)assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),finalContract.reviewedLocalOnly[file],file);
});
