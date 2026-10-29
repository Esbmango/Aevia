import {createRequire} from 'node:module';
import {writeFileSync,mkdirSync} from 'node:fs';
const require=createRequire(import.meta.url);
const {syntheticScenario}=require('../work/behavior-build/lib/prediction/synthetic.js');
const {trainSynthetic,validateOfflineLineage}=require('../work/behavior-build/lib/prediction/offline.js');
const {buildOutcomeRows}=require('../work/behavior-build/lib/prediction/data.js');
const dataset=syntheticScenario(17),report={label:'SYNTHETIC ENGINEERING DEMO ONLY',productionML:false,seed:17,targets:{}};
for(const target of ['start','conditional_completion']){
 const artifact=await trainSynthetic(dataset,target),rows=buildOutcomeRows(dataset,target);
 const changed=structuredClone(dataset);changed.dataEpoch++;
 report.targets[target]={...artifact.report,reproducible:JSON.stringify(artifact)===JSON.stringify(await trainSynthetic(dataset,target)),originalLineageValid:await validateOfflineLineage(artifact,dataset),deletedLineageRejected:!await validateOfflineLineage(artifact,changed),censorReasons:rows.filter(r=>r.censorReason).reduce((counts,r)=>({...counts,[r.censorReason]:(counts[r.censorReason]??0)+1}),{})};
}
mkdirSync('outputs',{recursive:true});writeFileSync('outputs/ml002-synthetic-evaluation.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
