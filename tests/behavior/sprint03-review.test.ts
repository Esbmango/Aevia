import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveQuickAttempt} from '../../lib/quick-task';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {itemSchema,initialState} from '../../lib/life';
import {editorSubtasks,assertEditorSave} from '../../lib/task-editor';

test('Sprint03 lost-ACK retry with whitespace correction reuses the original creation identity',()=>{
  const first=resolveQuickAttempt('  SYNTHETIC same action  ',null,'SYNTHETIC-first');
  const retry=resolveQuickAttempt('SYNTHETIC same action',first,'SYNTHETIC-second');
  assert.equal(retry.task.id,first.task.id);
  assert.equal(retry.task.title,first.task.title);
  assert.notEqual(resolveQuickAttempt('SYNTHETIC different action',first,'SYNTHETIC-new').task.id,first.task.id);
});
test('Sprint03 completed step text cannot be reassigned by line position, duplicate title or reorder',()=>{
  for(const before of [[{title:'SYNTHETIC A',done:true},{title:'SYNTHETIC B',done:false}],
    [{title:'SYNTHETIC same',done:true},{title:'SYNTHETIC same',done:false}]]){
    const copy=structuredClone(before);
    assert.throws(()=>editorSubtasks(before,'SYNTHETIC B\nSYNTHETIC A'));
    assert.throws(()=>editorSubtasks(before,'SYNTHETIC renamed\nSYNTHETIC B'));
    assert.deepEqual(editorSubtasks(before,before.map(s=>s.title).join('\n')),before);
    assert.deepEqual(before,copy);
  }
  assert.deepEqual(editorSubtasks([{title:'SYNTHETIC A',done:false}],'SYNTHETIC B\nSYNTHETIC A'),[{title:'SYNTHETIC B',done:false},{title:'SYNTHETIC A',done:false}]);
});

test('Sprint03 fresh Restart reads cannot let an old Editor overwrite newer steps or recovery notes',()=>{
  const opened=itemSchema.parse({id:'SYNTHETIC-editor',kind:'todo',execution:'blocked',title:'SYNTHETIC original',subtasks:[{title:'SYNTHETIC A',done:false}]}),state=initialState();
  state.items=[opened];assert.doesNotThrow(()=>assertEditorSave(state,opened,{...opened,title:'SYNTHETIC edited'}));
  const advanced={...opened,executionRevision:1,subtasks:[{title:'SYNTHETIC A',done:true}]};state.items=[advanced];
  const snapshot=structuredClone(state);assert.throws(()=>assertEditorSave(state,opened,{...opened,title:'SYNTHETIC stale'}));assert.deepEqual(state,snapshot);
  state.items=[saveRecoveryPoint(opened,{doneSummary:'SYNTHETIC new progress',blockingReason:'',nextPhysicalAction:'SYNTHETIC new checkpoint'},crypto.randomUUID(),new Date().toISOString())];
  assert.equal(state.items[0].executionRevision,opened.executionRevision);assert.throws(()=>assertEditorSave(state,opened,opened));
  state.items=[];assert.throws(()=>assertEditorSave(state,opened,opened));
  state.items=[opened];assert.throws(()=>assertEditorSave(state,{},opened));assert.throws(()=>assertEditorSave(state,opened,{...opened,id:'SYNTHETIC other'}));assert.throws(()=>assertEditorSave(state,opened,{...opened,kind:'note'}));
});
