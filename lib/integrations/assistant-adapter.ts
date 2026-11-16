import {toolInputs,toolScopes,type ToolName,type IntegrationScope} from './assistant-contracts';
import type {AssistantClient} from './assistant-client';
import {idempotencyKey} from './contracts';

/** Host-owned permissions and record-before-act hooks; model arguments cannot create authority. */
export function createAssistantAdapter(client:AssistantClient,host:{
  scopes:readonly IntegrationScope[];
  authorize:(tool:ToolName)=>Promise<void>;
  before:(tool:ToolName,requestId:string)=>Promise<void>;
  after:(tool:ToolName,requestId:string,status:'success'|'partial'|'unconfirmed'|'rejected')=>Promise<void>;
}){
  return {async execute(name:string,args:unknown,signal?:AbortSignal){
    if(!Object.hasOwn(toolInputs,name))throw Error('unknown_tool');const tool=name as ToolName;
    if(!host.scopes.includes(toolScopes[tool]))throw Error('insufficient_scope');
    const input=toolInputs[tool].parse(args);await host.authorize(tool);
    const key='requestId' in input?idempotencyKey.parse(input.requestId):'read-only';
    await host.before(tool,key); // Refuse network IO if the host cannot persist its decision.
    try{
      let result:unknown;
      if(tool==='aetiva.create_task'){const p=toolInputs[tool].parse(input);result=await client.createTask(p.task,p.requestId,signal);}
      else if(tool==='aetiva.create_tasks'){const p=toolInputs[tool].parse(input);result=await client.createTasks(p.tasks,p.requestId,signal);}
      else if(tool==='aetiva.list_today')result=await client.listToday(signal);
      else{const p=toolInputs[tool].parse(input);result=await client.updateTask(p.taskId,p.revision,p.changes,p.requestId,signal);}
      const batch=result as {atomic?:boolean;succeeded?:number;results?:Array<{status:string}>};
      const status=batch.atomic===false&&batch.results?.some(r=>!['created','replayed'].includes(r.status))?'partial':'success';
      await host.after(tool,key,status);return result;
    }catch(e){await host.after(tool,key,'unconfirmed');throw e;} // No blind retry, no exception text audit.
  }};
}

/** Names can suggest candidates; only an explicit exact ID may select a write target. */
export function selectedTask<T extends {id:string}>(candidates:readonly T[],explicitId?:string){
  if(!explicitId)throw Error('explicit_task_selection_required');
  const matches=candidates.filter(t=>t.id===explicitId);if(matches.length!==1)throw Error('task_selection_ambiguous');return matches[0];
}
