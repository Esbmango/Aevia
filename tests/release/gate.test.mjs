import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {V14,COMPATIBILITY_FLOOR,assessReleaseTarget,releasePreflight} from '../../scripts/check-release-compatibility.mjs';
const root=process.cwd();

test('release gate: rejects actual raw v14 and partial ML003 versions; accepts the v15 compatibility floor',()=>{
  assert.equal(assessReleaseTarget(root,V14).code,'unsafe_downgrade');
  assert.equal(assessReleaseTarget(root,'fc58908').code,'unsafe_downgrade');
  assert.equal(assessReleaseTarget(root,COMPATIBILITY_FLOOR).allowed,true);
});
test('release gate: unknown or option-shaped references fail closed',()=>{
  assert.equal(assessReleaseTarget(root,'SYNTHETIC-missing-ref').allowed,false);
  assert.equal(assessReleaseTarget(root,'--all').allowed,false);
});
test('release gate: descendant commits reverting protected data code require review, even with valid ancestry',()=>{
  const dir=mkdtempSync(path.join(tmpdir(),'aetiva-synthetic-release-gate-'));
  const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const commit=()=>{git('add','.');git('-c','user.name=Synthetic','-c','user.email=synthetic@example.invalid','-c','commit.gpgSign=false','commit','-qm','SYNTHETIC fixture');return git('rev-parse','HEAD');};
  try {
    git('init','-q');mkdirSync(path.join(dir,'lib'));writeFileSync(path.join(dir,'lib/life.ts'),'SYNTHETIC safe schema');const floor=commit();
    writeFileSync(path.join(dir,'README.md'),'SYNTHETIC docs');const docs=commit();
    assert.equal(assessReleaseTarget(dir,docs,floor).allowed,true);
    assert.equal(releasePreflight(dir,floor).code,'target_not_checked_out');
    writeFileSync(path.join(dir,'lib/life.ts'),'SYNTHETIC unsafe revert');
    assert.equal(releasePreflight(dir).code,'uncommitted_changes');const bad=commit();
    const result=assessReleaseTarget(dir,bad,floor);assert.equal(result.code,'compatibility_review_required');
    assert.deepEqual(result.changed,['lib/life.ts']);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
