import {itemSchema,type Item,type State} from './life';
/** Text editor adapter; deliberately separate from task persistence. */
export function editorSubtasks(before:Item['subtasks'],text:string):Item['subtasks'] {
  if(before.some(step=>step.done)){
    if(text!==before.map(step=>step.title).join('\n'))throw Error('存在已完成步骤，不能通过文本重排或改写；请保留原计划。');
    return before.map(step=>({...step}));
  }
  return text.split('\n').map(title=>({title,done:false}));
}

/** Editor must not rebase an old draft onto a newly loaded global revision. */
export function assertEditorSave(state:State,opened:Partial<Item>,submitted:Item):void {
  const current=state.items.find(item=>item.id===(opened.id??submitted.id));
  if(opened.id){
    const source=itemSchema.parse(opened);
    if(!current||submitted.id!==source.id||submitted.kind!==source.kind||JSON.stringify(itemSchema.parse(current))!==JSON.stringify(source))
      throw Error('编辑源已变化，未覆盖新任务。请保留草稿，关闭后重新打开核对。');
  }else if(current)throw Error('新对象标识已存在；未覆盖已有内容。');
}
