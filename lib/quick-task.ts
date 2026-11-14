import {itemSchema,type Item,type State} from './life';

/** Title-only entry, using the existing Task Core defaults and persisted format. */
export function createQuickTodo(title:string,id:string):Item {
  if(/[\u0000-\u001f\u007f]/.test(title))throw Error('请填写单行任务标题，最多 200 字。');
  return itemSchema.parse({id,kind:'todo',title});
}
/** A retry may acknowledge its own ID, but must never overwrite a task that has progressed. */
export function quickTaskStatus(state:State,draft:Item):'new'|'existing' {
  const existing=state.items.find(item=>item.id===draft.id);
  if(!existing)return 'new';
  if(existing.kind!=='todo'||draft.kind!=='todo'||existing.title!==draft.title)throw Error('任务标识已变化，请重新读取并核对；未覆盖已有内容。');
  return 'existing';
}

export type QuickAttempt={title:string;task:Item};
/** Extracted from QuickTask so actual attempt replacement is regression-testable. */
export function resolveQuickAttempt(title:string,previous:QuickAttempt|null,id:string):QuickAttempt {
  const candidate=createQuickTodo(title,id);
  return previous?.task.title===candidate.title?{title,task:previous.task}:{title,task:candidate};
}
