import {z} from 'zod';
import {createIntegrationClient} from './client';
import {INTEGRATION_TASKS,INTEGRATION_VERSION,idempotencyKey} from './contracts';
import {TODAY_PATH,batchTasks,taskId,updateTaskRequest,updateView,todayView} from './assistant-contracts';
import {hash} from '../recovery-poc/backup';
type Options=Parameters<typeof createIntegrationClient>[0];
export function createAssistantClient(options:Options){
  const base=createIntegrationClient(options),transport=options.transport??fetch,origin=options.origin??'https://aetiva-staging.esbmango.workers.dev';
  async function call(path:string,method:string,body?:unknown,key?:string,signal?:AbortSignal){
    const headers:Record<string,string>={authorization:'Bearer '+options.token,accept:'application/json'};
    if(body!==undefined)headers['content-type']='application/json';if(key)headers['Idempotency-Key']=idempotencyKey.parse(key);
    if(options.serviceAuth){headers['CF-Access-Client-Id']=options.serviceAuth.clientId;headers['CF-Access-Client-Secret']=options.serviceAuth.clientSecret;}
    const response=await transport(origin+path,{method,headers,credentials:'omit',redirect:'error',cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.any([AbortSignal.timeout(15000),...(signal?[signal]:[])])});
    if(!response.headers.get('content-type')?.includes('application/json'))throw Error('integration_edge_auth_or_response_unavailable');
    const result:unknown=await response.json();if(!response.ok){const e=z.object({code:z.string().regex(/^[a-z_]+$/)}).safeParse(result);throw Error(e.success?e.data.code:'integration_unavailable');}return result;
  }
  return {...base,
    async listToday(signal?:AbortSignal){return todayView.parse(await call(TODAY_PATH,'GET',undefined,undefined,signal));},
    async updateTask(id:string,revision:number,changes:z.infer<typeof updateTaskRequest>['changes'],key:string,signal?:AbortSignal){
      taskId.parse(id);const body=updateTaskRequest.parse({apiVersion:INTEGRATION_VERSION,revision,changes});
      return z.object({apiVersion:z.literal(INTEGRATION_VERSION),replayed:z.boolean(),task:updateView}).strict().parse(await call(INTEGRATION_TASKS+'/'+encodeURIComponent(id),'PATCH',body,key,signal));
    },
    async createTasks(tasks:unknown,requestId:string,signal?:AbortSignal){
      const inputs=batchTasks.parse(tasks);idempotencyKey.parse(requestId);
      const results:Array<{index:number;status:'created'|'replayed'|'rejected'|'unconfirmed'|'not_attempted';id?:string;code?:string}>=[];
      for(let index=0;index<inputs.length;index++){
        if(signal?.aborted){results.push({index,status:'not_attempted',code:'cancelled'});continue;}
        const key=await hash(['aetiva.create_tasks.v1',requestId,index]);
        try{const r=await base.createTask(inputs[index],key,signal);results.push({index,status:r.replayed?'replayed':'created',id:r.task.id});}
        catch(e){const code=e instanceof Error&&/^[a-z_]+$/.test(e.message)?e.message:'response_unconfirmed';
          const definite=['invalid_request','invalid_json','payload_too_large','insufficient_scope','invalid_integration_credential','revision_conflict','idempotency_key_conflict','idempotency_generation_conflict','integration_reauthorization_required','integration_rate_limited','idempotency_ledger_full'];
          results.push({index,status:definite.includes(code)?'rejected':'unconfirmed',code});}
      }
      return {atomic:false as const,requestId,results,succeeded:results.filter(r=>r.status==='created'||r.status==='replayed').length,unconfirmed:results.filter(r=>r.status==='unconfirmed').length,rejected:results.filter(r=>r.status==='rejected').length};
    },
  };
}
export type AssistantClient=ReturnType<typeof createAssistantClient>;
