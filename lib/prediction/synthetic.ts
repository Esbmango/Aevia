import {datasetSchema,WINDOWS,type Dataset} from './data';
import {type BehavioralEvent} from '../behavior/schema';
const uuid=(n:number)=>`10000000-0000-4000-a000-${n.toString(16).padStart(12,'0')}`;
/** Seeded, explicitly synthetic event streams. Never persisted in a user vault or used as real evidence. */
export function syntheticScenario(seed=17,count=360):Dataset {
 let state=seed>>>0;const rand=()=>{state=(1664525*state+1013904223)>>>0;return state/4294967296};
 const userId='u_'+'f'.repeat(64),events:BehavioralEvent[]=[],coverage:Dataset['coverage']=[];
 const origin=Date.parse('2020-01-01T00:00:00Z');let id=0;
 for(let i=0;i<count;i++){
  const taskId=`synthetic-${i}`,cycleId=taskId,base=origin+i*10*86_400_000;
  const short=rand()<.5,started=rand()<(short?.82:.32),completed=rand()<(short?.85:.4);
  const context={estimatedMinutes:short?10:90,localHour:short?10:21,complexity:short?'low' as const:'high' as const};
  const add=(type:BehavioralEvent['type'],at:number)=>events.push({schemaVersion:1,userId,eventId:uuid(++id),type,taskId,timestamp:new Date(at).toISOString(),recordedAt:new Date(at+10).toISOString(),context,source:'synthetic',observation:{scope:'action_only',actionId:uuid(5000+id),cycleId,taskRevision:id}});
  add('task_created',base);if(started)add('task_started',base+60_000);if(started&&completed)add('task_completed',base+120_000);
  // Deliberate observation gaps exercise censoring. These certificates are synthetic only.
  if(i%17!==0){const end=base+60_000+WINDOWS.conditional_completion;coverage.push({userId,taskId,cycleId,start:new Date(base).toISOString(),end:new Date(end).toISOString(),recordedAt:new Date(end).toISOString(),scope:'all_task_actions',evidence:'synthetic'})}
 }
 return datasetSchema.parse({version:1,kind:'synthetic',userId,dataEpoch:0,consentRevision:0,asOf:new Date(origin+count*10*86_400_000).toISOString(),events,coverage});
}
