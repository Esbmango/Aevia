// Entry: node scripts/run-behavior.mjs execution-evaluation. No file, network or Vault inputs.
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {fitExecutionPolicy}=require('../work/behavior-build/lib/learning/execution-policy.js');
const {syntheticExecutionSource}=require('../work/behavior-build/tests/learning/execution-fixture.js');
const users=[];
for(const account of [1,2]){
  const source=syntheticExecutionSource(account);
  const {modelId,lineage,reports,diagnostics}=await fitExecutionPolicy(source,source.userId);
  users.push({syntheticPartition:account,modelId,lineage,decisions:source.traces.length,events:source.events.length,diagnostics,reports});
}
console.log(JSON.stringify({kind:'SYNTHETIC engineering evaluation',productionEligible:false,users},null,2));
