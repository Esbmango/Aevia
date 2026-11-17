// Isolated component + real StagingConnection, synthetic transport only. Never deployed.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {IntegrationCredentials} from '../../components/integration-credentials';
import {StagingConnection} from '../../lib/staging-connection';
import {scopes} from '../../lib/integrations/assistant-contracts';
import '../../app/globals.css';

const origin='https://aetiva-staging.synthetic.workers.dev',namespace='30000000-0000-4000-8000-000000000001';
let account='A',mode='success',failRead=false,posts=0,gets=0,notify=()=>{};
const generation=crypto.randomUUID(),rows:Array<Record<string,unknown>>=[
  {id:'i2_10000000-0000-4000-8000-000000000001',label:'SYNTHETIC 有效授权',scope:'tasks:create',scopes:['tasks:create'],timeZone:'America/New_York',createdAt:1,expiresAt:Date.now()+86400000,revokedAt:null},
  {id:'i2_10000000-0000-4000-8000-000000000002',label:'SYNTHETIC 已撤销授权',scope:'tasks:create',scopes:['tasks:create'],timeZone:'America/New_York',createdAt:1,expiresAt:Date.now()+86400000,revokedAt:2},
];
const identity=()=>({accountId:'u_'+(account==='A'?'a':'b').repeat(64),namespace:'STAGING-'+namespace,generation,revision:3,initialized:true,stagingProtocol:'aetiva-staging-1',taskWriteVersion:1});
const connection=new StagingConnection({origin,namespace},async(input,init={})=>{
  const path=new URL(String(input)).pathname;
  if(path==='/api/session')return Response.json(identity());
  if(path!=='/api/integrations/v1/credentials')throw Error('SYNTHETIC forbidden route');
  if((init.method??'GET')==='GET'){
    gets++;notify();if(failRead){failRead=false;return new Response('SYNTHETIC unavailable',{status:503,headers:{'content-type':'text/html'}});}
    return Response.json({...identity(),credentials:account==='A'?rows:[],availableScopes:scopes});
  }
  posts++;notify();const body=JSON.parse(String(init.body));
  if(!body.scopes||!body.requestId)return Response.json({code:'credential_client_upgrade_required'},{status:409});
  const id='i2_'+body.requestId;
  if(rows.some(r=>r.id===id))return Response.json({code:'credential_request_already_used'},{status:409});
  const credential={id,label:body.label,scope:body.scopes[0],scopes:body.scopes,timeZone:body.timeZone,createdAt:Date.now(),expiresAt:Date.now()+body.expiresInDays*86400000,revokedAt:null};
  rows.push(credential);notify();await new Promise(r=>setTimeout(r,120));
  if(mode==='lost'){mode='success';throw Error('SYNTHETIC committed but response lost');}
  return Response.json({...identity(),credential,token:mode==='bad-token'?'SYNTHETIC invalid token':'aetiva_at2.'+id+'.'+'s'.repeat(43)},{status:201});
});
function QA(){
  const [,update]=useState(0),[owner,setOwner]=useState(account);notify=()=>update(n=>n+1);
  return <main style={{maxWidth:850,margin:'20px auto',padding:20}}><p>SYNTHETIC · no real account, cloud request or real secret</p>
    <p role="status" aria-label="合成请求计数">POST {posts} · GET {gets} · credentials {rows.length}</p>
    <button onClick={()=>{mode='lost';}}>SYNTHETIC 下一次提交丢响应</button>{' '}
    <button onClick={()=>{failRead=true;}}>SYNTHETIC 下一次列表读取失败</button>{' '}
    <button onClick={()=>{mode='bad-token';}}>SYNTHETIC 错误令牌格式</button>{' '}
    <button onClick={()=>{account=account==='A'?'B':'A';setOwner(account);void connection.connect().catch(()=>{});}}>SYNTHETIC 切换账号</button>
    <IntegrationCredentials key={owner} connection={connection}/>
  </main>;
}
createRoot(document.getElementById('root')!).render(<QA/>);
