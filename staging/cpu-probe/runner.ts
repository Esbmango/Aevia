import {CASES,PHASES,commandSchema,MAX_SAMPLES,MAX_WINDOW_MS,TARGET_ORIGIN,type Command} from './contracts';
import {boundedText} from '../access';
type Options={origin:string;network:typeof fetch;clock:()=>number};
type Row={scenario:Command['scenario'];phase:Command['phase'];sample:number;status:number;clientRoundTripMs:number|null;
  instance:string;ordinal:number;firstRequestInIsolate:boolean;firstWorkloadInIsolate:boolean;workerCpuMs:null;workerWallMs:null};
/** Manual, same-origin batches only. Does not inspect cookies/JWT or write console/storage. */
export function createRunner(options:Options){
  const started=options.clock(),seen=new Set<string>();let requests=0,stopped=false,pending=false,earliest=started;
  let controller:AbortController|null=null;
  const history:Row[]=[],failures:{status:number|null;kind:'client_observation_failed'}[]=[];
  return {
    stop(){stopped=true;controller?.abort();},
    snapshot(){return {attempted:requests,succeeded:history.length,clientFailedRequests:failures.length,
      workerFailureRate:null,rows:history.map(r=>({...r})),failures:failures.map(f=>({...f}))};},
    async batch(scenario:Command['scenario'],phase:Command['phase']):Promise<Row[]>{
      if(options.origin!==TARGET_ORIGIN||stopped||pending||options.clock()<earliest||options.clock()-started>=MAX_WINDOW_MS)throw Error('probe_runner_closed_or_wait');
      if(!CASES.includes(scenario)||!PHASES.includes(phase))throw Error('invalid_probe_batch');
      const key=scenario+':'+phase;if(seen.has(key)||requests+2>MAX_SAMPLES)throw Error('probe_runner_budget');
      seen.add(key);pending=true;controller=new AbortController();const rows:Row[]=[];let lastStatus:number|null=null;
      try{
        for(const sample of [0,1]){
          if(stopped)throw Error('probe_runner_stopped');
          const command=commandSchema.parse({scenario,phase,sample});requests++;
          lastStatus=null;
          const before=options.clock();
          const timer=setTimeout(()=>{stopped=true;controller?.abort();},10_000);
          let response:Response,value:Record<string,unknown>,after:number;
          try{
            response=await options.network(TARGET_ORIGIN+'/',{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',
              headers:{'content-type':'application/json'},body:JSON.stringify(command),signal:controller.signal});
            lastStatus=response.status;
            if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error('probe_request_failed');
            value=JSON.parse(await boundedText(response,2048));after=options.clock();
          }finally{clearTimeout(timer);}
          if(value.kind!=='SYNTHETIC_CPU_PROBE'||value.scenario!==scenario||value.phase!==phase||value.sample!==sample||
            typeof value.instance!=='string'||!/^[a-f0-9-]{36}$/.test(value.instance)||!Number.isSafeInteger(value.ordinal)||typeof value.firstRequestInIsolate!=='boolean'||typeof value.firstWorkloadInIsolate!=='boolean'||
            value.workerCpuMs!==null||value.workerWallMs!==null)throw Error('probe_unverified_response');
          rows.push({scenario,phase,sample,status:response.status,clientRoundTripMs:after>=before&&after-before<60_000?after-before:null,
            instance:value.instance,ordinal:value.ordinal as number,firstRequestInIsolate:value.firstRequestInIsolate,firstWorkloadInIsolate:value.firstWorkloadInIsolate,workerCpuMs:null,workerWallMs:null});
          history.push(rows[rows.length-1]);
        }
        earliest=options.clock()+65_000;return rows; // Separate batches for platform metric windows; no automatic next batch.
      }catch{if(requests>history.length+failures.length)failures.push({status:lastStatus,kind:'client_observation_failed'});stopped=true;throw Error('probe_stopped_no_retry');}
      finally{pending=false;controller=null;}
    },
  };
}
// Exposed only when the user deliberately pastes the built file in the already authenticated origin.
// Building/importing this module does not send requests or start a batch.
export function manualRunner(){return createRunner({origin:window.location.origin,network:window.fetch.bind(window),clock:()=>performance.now()});}
