import {z} from 'zod';
import type {Item} from './life';
import {digest} from './behavior/audit';

export const RESTART_KEY='aetiva.restart.navigation.v1';
export const RESTART_TTL=24*60*60*1000;
const hintSchema=z.object({version:z.literal(1),accountId:z.string().regex(/^u_[a-f0-9]{64}$/),taskId:z.string().min(1).max(100),
  cycleId:z.string().min(1).max(100),executionRevision:z.number().int().nonnegative(),stepIndex:z.number().int().min(0).max(99),
  taskDigest:z.string().regex(/^[a-f0-9]{64}$/),stepsDigest:z.string().regex(/^[a-f0-9]{64}$/),savedAt:z.number().int().nonnegative()}).strict();
export type RestartHint=z.infer<typeof hintSchema>;
export type RestartStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export type RestartContext={ready:boolean;loaded:boolean;accountId:string;accountEpoch:number;items:Item[]};
export type NavigationRead={status:'valid';hint:RestartHint;source:Item}|{status:'none'|'unavailable'};
const eligible=(task:Item,index:number)=>task.kind==='todo'&&!task.done&&Number.isInteger(index)&&index>=0&&!!task.subtasks[index]&&!task.subtasks[index].done;
const enabled=(c:RestartContext)=>c.ready&&c.loaded&&Number.isSafeInteger(c.accountEpoch)&&c.accountEpoch>=0&&/^u_[a-f0-9]{64}$/.test(c.accountId);

export async function makeRestartHint(accountId:string,task:Item,stepIndex:number,now:number):Promise<RestartHint>{
  if(!eligible(task,stepIndex))throw Error('请选择尚未完成的行动');
  return hintSchema.parse({version:1,accountId,taskId:task.id,cycleId:task.executionCycle||task.id,executionRevision:task.executionRevision,
    stepIndex,taskDigest:await digest(task),stepsDigest:await digest(task.subtasks),savedAt:now});
}
export async function validateRestartHint(raw:unknown,accountId:string,items:Item[],now:number):Promise<RestartHint|null>{
  try{
    const hint=hintSchema.parse(raw),age=now-hint.savedAt;
    if(!Number.isFinite(now)||age<0||age>=RESTART_TTL||hint.accountId!==accountId)return null;
    const task=items.find(t=>t.id===hint.taskId);
    if(!task||!eligible(task,hint.stepIndex)||(task.executionCycle||task.id)!==hint.cycleId||task.executionRevision!==hint.executionRevision)return null;
    return hint.taskDigest===await digest(task)&&hint.stepsDigest===await digest(task.subtasks)?hint:null;
  }catch{return null;}
}
/** One non-authoritative device slot. It contains references/hashes, never task or Vault prose. */
export class RestartNavigationStore {
  private generation=0;
  private selectionGeneration=0;
  constructor(private storage:()=>RestartStorage|null,private current:()=>RestartContext,private now=()=>Date.now()){}
  invalidate(){this.generation++;}
  invalidateSelection(){this.generation++;this.selectionGeneration++;}
  private live(at:number,opened:RestartContext){const c=this.current();return at===this.generation&&enabled(c)&&c.accountId===opened.accountId&&c.accountEpoch===opened.accountEpoch;}
  async read():Promise<NavigationRead>{
    const opened=this.current(),at=this.generation;if(!enabled(opened))return {status:'none'};
    try{
      const storage=this.storage();if(!storage)return {status:'unavailable'};
      const raw=storage.getItem(RESTART_KEY);if(raw===null)return {status:'none'};
      const value=raw.length<=2048?JSON.parse(raw):null;
      const hint=await validateRestartHint(value,opened.accountId,opened.items,this.now());
      if(!this.live(at,opened)||storage.getItem(RESTART_KEY)!==raw)return {status:'none'};
      // Recheck the live task after digesting; an async validation must not resurrect old UI.
      const liveItems=this.current().items;
      const actual=hint?await validateRestartHint(hint,opened.accountId,liveItems,this.now()):null;
      if(!this.live(at,opened)||storage.getItem(RESTART_KEY)!==raw)return {status:'none'};
      if(actual&&JSON.stringify(liveItems.find(t=>t.id===actual.taskId))!==JSON.stringify(this.current().items.find(t=>t.id===actual.taskId)))return {status:'none'};
      if(!actual){storage.removeItem(RESTART_KEY);return {status:'none'};}
      return {status:'valid',hint:actual,source:structuredClone(liveItems.find(task=>task.id===actual.taskId)!)};
    }catch{
      // Malformed JSON is not a reason for task management to fail.
      try{const storage=this.storage();if(storage&&this.live(at,opened)){
        const raw=storage.getItem(RESTART_KEY);if(raw!==null){try{JSON.parse(raw);}catch{storage.removeItem(RESTART_KEY);}}
      }}catch{return {status:'unavailable'};}
      return {status:'unavailable'};
    }
  }
  async record(task:Item,index:number):Promise<'saved'|'ignored'|'unavailable'>{
    const opened=this.current(),at=++this.generation;this.selectionGeneration++;if(!enabled(opened)||!eligible(task,index))return 'ignored';
    try{
      const storage=this.storage();if(!storage)return 'unavailable';
      const raw=storage.getItem(RESTART_KEY),hint=await makeRestartHint(opened.accountId,task,index,this.now());
      const current=this.current(),actual=current.items.find(item=>item.id===task.id);
      if(!this.live(at,opened)||!actual||JSON.stringify(actual)!==JSON.stringify(task)||storage.getItem(RESTART_KEY)!==raw)return 'ignored';
      storage.setItem(RESTART_KEY,JSON.stringify(hint));return 'saved';
    }catch{return 'unavailable';}
  }
  lease(hint:RestartHint){
    const c=this.current(),raw=JSON.stringify(hint);
    try{return enabled(c)&&c.accountId===hint.accountId&&this.storage()?.getItem(RESTART_KEY)===raw?
      {accountId:c.accountId,accountEpoch:c.accountEpoch,selectionGeneration:this.selectionGeneration,raw}:null;}catch{return null;}
  }
  leaseCurrent(lease:{accountId:string;accountEpoch:number;selectionGeneration:number;raw:string}){
    const c=this.current();
    try{return enabled(c)&&c.accountId===lease.accountId&&c.accountEpoch===lease.accountEpoch&&
      this.selectionGeneration===lease.selectionGeneration&&this.storage()?.getItem(RESTART_KEY)===lease.raw;}catch{return false;}
  }
  dismiss(hint:RestartHint){
    this.invalidateSelection();
    try{const storage=this.storage();if(storage?.getItem(RESTART_KEY)===JSON.stringify(hint))storage.removeItem(RESTART_KEY);}catch{/* best effort */}
  }
}
export function clearRestartNavigation(storage:RestartStorage|null){try{storage?.removeItem(RESTART_KEY);}catch{/* optional browser storage */}}
