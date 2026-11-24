import {FINAL_SOURCE} from '../final-validation';
import {INTEGRATION_TASKS,INTEGRATION_VERSION,createTaskRequest,idempotencyKey,taskCreatedView,type IntegrationTask} from './contracts';
import {z} from 'zod';

const resultSchema=z.object({apiVersion:z.literal(INTEGRATION_VERSION),replayed:z.boolean(),task:taskCreatedView}).strict();
/** External assistants only. No cookies, arbitrary URL, logging, redirect following or LLM calls. */
export function createIntegrationClient(options:{origin?:string;token:string;serviceAuth?:{clientId:string;clientSecret:string};finalValidation?:boolean;development?:boolean;transport?:typeof fetch}){
  const origin=options.origin??'https://aetiva-staging.esbmango.workers.dev',url=new URL(origin);
  const local=options.development===true&&['127.0.0.1','localhost'].includes(url.hostname)&&url.protocol==='http:';
  if((origin===FINAL_SOURCE)!==(options.finalValidation===true))throw Error('validation_target_mismatch');
  if(url.origin!==origin||url.username||url.password||!(origin==='https://aetiva-staging.esbmango.workers.dev'||origin===FINAL_SOURCE||local))throw Error('integration_origin_not_approved');
  const transport=options.transport??fetch;
  return {async createTask(task:IntegrationTask,key:string,signal?:AbortSignal){
    const body=createTaskRequest.parse({apiVersion:INTEGRATION_VERSION,task});idempotencyKey.parse(key);
    const headers:Record<string,string>={'content-type':'application/json','Authorization':'Bearer '+options.token,'Idempotency-Key':key};
    if(options.serviceAuth){headers['CF-Access-Client-Id']=options.serviceAuth.clientId;headers['CF-Access-Client-Secret']=options.serviceAuth.clientSecret;}
    const response=await transport(origin+INTEGRATION_TASKS,{method:'POST',headers,body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',
      signal:AbortSignal.any([AbortSignal.timeout(15000),...(signal?[signal]:[])])});
    if(!response.headers.get('content-type')?.includes('application/json'))throw Error('integration_edge_auth_or_response_unavailable');
    const result:unknown=await response.json();
    if(!response.ok){const code=z.object({code:z.string().regex(/^[a-z_]+$/)}).safeParse(result);throw Error(code.success?code.data.code:'integration_unavailable');}
    return resultSchema.parse(result);
  }};
}
