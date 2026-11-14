import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';

test('Personal Beta production import graph excludes model adapters, QA providers and benchmarks',()=>{
  const seen=new Set<string>(),todo=['app/page.tsx'];
  while(todo.length){
    const file=todo.pop()!;if(seen.has(file))continue;seen.add(file);
    assert.ok(!/semantic-decomposition|model-provider|local-model-proxy|tests\/|benchmark|dev-local-ai/.test(file),file);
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
test('Sprint01 retains reviewed task, storage, identity, Vault, dependency and release contracts',()=>{
  for(const file of ['app/api/state/route.ts','app/api/timer/route.ts','lib/life.ts','lib/time.ts','lib/task-session.ts','lib/task-state-api.ts','lib/task-recovery.ts',
    'lib/behavior/vault.ts','lib/behavior/schema.ts','lib/behavior/decision-schema.ts','scripts/check-release-compatibility.mjs',
    'package.json','package-lock.json','.openai/hosting.json']){
    const baseline=execFileSync('git',['show','1d0c8d8:'+file],{encoding:'utf8'});
    assert.equal(readFileSync(file,'utf8'),baseline,file+' changed');
  }
});
