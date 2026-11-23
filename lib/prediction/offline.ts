import {datasetSchema,buildOutcomeRows,datasetLineage,FEATURE_SCHEMA,LABEL_SCHEMA,FEATURE_NAMES,type Dataset,type Target,type OutcomeRow} from './data';
import {evaluate} from './metrics';
export const TRAINER_VERSION='synthetic-logistic-v1';
const sigmoid=(x:number)=>1/(1+Math.exp(-Math.max(-35,Math.min(35,x))));
export interface LogisticModel {mean:number[];scale:number[];weights:number[];intercept:number;calibration:{slope:number;intercept:number}}
export function probability(model:LogisticModel,features:number[],calibrated=true){
 if(features.length!==model.weights.length||features.some(x=>!Number.isFinite(x)))throw new Error('Feature integrity failure');
 const score=model.intercept+features.reduce((s,x,i)=>s+(x-model.mean[i])/model.scale[i]*model.weights[i],0);
 return sigmoid(calibrated?score*model.calibration.slope+model.calibration.intercept:score);
}
function requireClasses(rows:Pick<OutcomeRow,"label">[],minimum:number){if(rows.length<minimum||rows.some(r=>r.label!==0&&r.label!==1)||[0,1].some(y=>rows.filter(r=>r.label===y).length<5))throw new Error('Insufficient mature data / both classes required');}
export function fitLogistic(rows:Pick<OutcomeRow,"features"|"label">[]):LogisticModel {
 requireClasses(rows,40);
 const k=rows[0].features.length;
 if(!k||rows.some(r=>r.features.length!==k||r.features.some(v=>!Number.isFinite(v))))throw Error("Invalid training row");
 const n=rows.length,mean=Array.from({length:k},(_,j)=>rows.reduce((s,r)=>s+r.features[j],0)/n);
 const scale=mean.map((m,j)=>Math.sqrt(rows.reduce((s,r)=>s+(r.features[j]-m)**2,0)/n)||1);
 const m:LogisticModel={mean,scale,weights:Array(k).fill(0),intercept:0,calibration:{slope:1,intercept:0}};
 for(let epoch=0;epoch<600;epoch++){
  const grad=Array(k).fill(0);let bias=0;
  for(const r of rows){const error=probability(m,r.features,false)-r.label!;bias+=error;for(let j=0;j<k;j++)grad[j]+=error*(r.features[j]-mean[j])/scale[j];}
  for(let j=0;j<k;j++)m.weights[j]-=0.08*(grad[j]/n+0.02*m.weights[j]);
  m.intercept-=0.08*bias/n;
 }
 return m;
}
export function calibrateLogistic(m:LogisticModel,rows:Pick<OutcomeRow,"features"|"label">[]){
 requireClasses(rows,20);
 const logits=rows.map(r=>{const p=probability(m,r.features,false);return Math.log(p/(1-p))});
 let a=1,b=0;
 for(let epoch=0;epoch<400;epoch++){
  let ga=0,gb=0;rows.forEach((r,i)=>{const e=sigmoid(a*logits[i]+b)-r.label!;ga+=e*logits[i];gb+=e});
  a-=0.03*(ga/rows.length+0.01*(a-1));b-=0.03*gb/rows.length;
 }
 m.calibration={slope:a,intercept:b};
}
/** Purge labels whose information was unavailable at the next partition's first decision. */
export function temporalSplit(rows:OutcomeRow[]) {
 const all=rows.filter(r=>r.label!==null).sort((a,b)=>a.asOf-b.asOf||a.anchorId.localeCompare(b.anchorId));
 if(all.length<100)throw new Error('Insufficient mature outcomes');
 const c1=all[Math.floor(all.length*.6)].asOf,c2=all[Math.floor(all.length*.8)].asOf;
 const train=all.filter(r=>r.asOf<c1&&r.labelReadyAt<c1),calibration=all.filter(r=>r.asOf>=c1&&r.asOf<c2&&r.labelReadyAt<c2),test=all.filter(r=>r.asOf>=c2);
 // Repeated cycles of a task never straddle evaluation partitions.
 const trainTasks=new Set(train.map(r=>r.taskId));const calibrationClean=calibration.filter(r=>!trainTasks.has(r.taskId));
 const earlierTasks=new Set([...train,...calibrationClean].map(r=>r.taskId));const testClean=test.filter(r=>!earlierTasks.has(r.taskId));
 requireClasses(train,40);requireClasses(calibrationClean,20);requireClasses(testClean,20);
 return {train,calibration:calibrationClean,test:testClean,purged:all.length-train.length-calibrationClean.length-testClean.length,cutoffs:[c1,c2]};
}
export async function trainSynthetic(input:unknown,target:Target) {
 const dataset=datasetSchema.parse(input);
 // This release has no route to authorize real-data training. A caller cannot opt in with a boolean.
 if(dataset.kind!=='synthetic')throw new Error('Real-data training is release-disabled');
 const rows=buildOutcomeRows(dataset,target),split=temporalSplit(rows),model=fitLogistic(split.train);calibrateLogistic(model,split.calibration);
 const labels=split.test.map(r=>r.label!),baseline=(split.train.filter(r=>r.label===1).length+1)/(split.train.length+2);
 const metrics=evaluate(labels,split.test.map(r=>probability(model,r.features))),uncalibrated=evaluate(labels,split.test.map(r=>probability(model,r.features,false))),reference=evaluate(labels,labels.map(()=>baseline));
 return {version:1 as const,trainerVersion:TRAINER_VERSION,featureSchemaVersion:FEATURE_SCHEMA,labelSchemaVersion:LABEL_SCHEMA,target,datasetKind:'synthetic' as const,productionEligible:false as const,
  lineage:await datasetLineage(dataset),model,features:[...FEATURE_NAMES],configuration:{iterations:600,learningRate:.08,l2:.02,calibrationIterations:400},
  report:{label:'SYNTHETIC ENGINEERING EVALUATION — NOT REAL USER EVIDENCE',target,counts:{train:split.train.length,calibration:split.calibration.length,test:split.test.length,purged:split.purged,censored:rows.filter(r=>r.label===null).length},cutoffs:split.cutoffs,metrics,uncalibrated,baseline:reference,
   reliability:'unvalidated_for_real_users',beatsBaseline:metrics.logLoss<=reference.logLoss&&metrics.brier<=reference.brier,calibrationRegressed:metrics.calibrationError>uncalibrated.calibrationError+.02}}
}
export type OfflineArtifact=Awaited<ReturnType<typeof trainSynthetic>>;
/** Prevent reuse after deletion, retention, changed consent, account or source-data changes. */
export async function validateOfflineLineage(artifact:OfflineArtifact,dataset:Dataset){
 if(artifact.version!==1||artifact.trainerVersion!==TRAINER_VERSION||artifact.featureSchemaVersion!==FEATURE_SCHEMA||artifact.labelSchemaVersion!==LABEL_SCHEMA||artifact.productionEligible!==false)return false;
 if(artifact.datasetKind!=='synthetic'||dataset.kind!=='synthetic'||JSON.stringify(artifact.features)!==JSON.stringify(FEATURE_NAMES)||artifact.model.weights.length!==FEATURE_NAMES.length||artifact.model.mean.length!==FEATURE_NAMES.length||artifact.model.scale.length!==FEATURE_NAMES.length||[...artifact.model.weights,...artifact.model.mean,...artifact.model.scale,artifact.model.intercept,artifact.model.calibration.slope,artifact.model.calibration.intercept].some(x=>!Number.isFinite(x))||artifact.model.scale.some(x=>x<=0))return false;
 return JSON.stringify(artifact.lineage)===JSON.stringify(await datasetLineage(dataset));
}
