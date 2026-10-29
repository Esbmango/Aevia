export interface Metrics {samples:number;positives:number;logLoss:number;brier:number;rocAuc:number|null;calibrationError:number;calibration:Array<{lower:number;upper:number;count:number;meanProbability:number|null;observedRate:number|null}>}
export function evaluate(labels:number[],probabilities:number[]):Metrics {
 if(!labels.length||labels.length!==probabilities.length||labels.some(y=>y!==0&&y!==1)||probabilities.some(p=>!Number.isFinite(p)||p<0||p>1))throw new Error('Invalid evaluation inputs');
 const n=labels.length,positives=labels.reduce((a,b)=>a+b,0);
 const calibration=Array.from({length:10},(_,i)=>{
  const ids=probabilities.flatMap((p,j)=>Math.min(9,Math.floor(p*10))===i?[j]:[]);
  return {lower:i/10,upper:(i+1)/10,count:ids.length,meanProbability:ids.length?ids.reduce((s,j)=>s+probabilities[j],0)/ids.length:null,observedRate:ids.length?ids.reduce((s,j)=>s+labels[j],0)/ids.length:null};
 });
 let wins=0;
 for(let i=0;i<n;i++)if(labels[i]===1)for(let j=0;j<n;j++)if(labels[j]===0)wins+=probabilities[i]>probabilities[j]?1:probabilities[i]===probabilities[j]?0.5:0;
 return {samples:n,positives,logLoss:labels.reduce((sum,y,i)=>{const p=Math.min(1-1e-12,Math.max(1e-12,probabilities[i]));return sum-y*Math.log(p)-(1-y)*Math.log(1-p)},0)/n,
  brier:labels.reduce((s,y,i)=>s+(probabilities[i]-y)**2,0)/n,rocAuc:positives&&positives<n?wins/(positives*(n-positives)):null,calibration,
  calibrationError:calibration.reduce((s,b)=>s+b.count/n*Math.abs((b.meanProbability??0)-(b.observedRate??0)),0)};
}
