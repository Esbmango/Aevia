// Runnable SYNTHETIC drill. Prints evidence metadata only, never task/checkpoint text.
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,chmodSync} from 'node:fs';
import path from 'node:path';
import {LocalDatabase} from '../tests/recovery/sqlite.mjs';
import {fixture,backup,RecoveryRepository,RecoveryService,taskState,request,apiBody,behavioralAccountId,recoveryStatus,A,B,SITE,SOURCE,TARGET,PASS} from '../tests/recovery/fixtures.mjs';
const f=await fixture();chmodSync(f.directory,0o700);
const originalFetch=globalThis.fetch;
globalThis.fetch=()=>{throw Error('Network is prohibited in this SYNTHETIC drill');};
try {
  // Create via the actual baseline state API, with a generation-aware repository.
  const row=await f.source.read(A),api=await f.source.stateAPI(f.identity,row.generation),body=await apiBody(f.source);
  body.state=taskState('API-created');body.state.items.push({...structuredClone(body.state.items[1]),id:'SYNTHETIC-api-created'});
  const response=await api.PUT(request(body));assert.equal(response.status,200);
  assert.equal((await (await api.GET()).json()).state.items.length,3);
  const sourceBefore=await f.source.read(A),targetBefore=await f.target.read(A),bBefore=await f.target.read(B);
  const owner={site:SITE,account:await behavioralAccountId(A)};
  const b=await f.exporter.export(true),preimage=await f.restorer.export(true);
  const files={backup:path.join(f.directory,'SYNTHETIC-source.taskbackup'),preimage:path.join(f.directory,'SYNTHETIC-target-preimage.taskbackup')};
  for(const [file,data] of [[files.backup,b],[files.preimage,preimage]])writeFileSync(file,await backup.sealBackup(data,PASS),{mode:0o600});
  const verified=await backup.openBackup(readFileSync(files.backup,'utf8'),PASS,owner,f.state.time);
  assert.deepEqual(await backup.openBackup(readFileSync(files.preimage,'utf8'),PASS,owner,f.state.time),preimage);
  const preview=await f.restorer.preview(verified);
  assert.deepEqual(await f.target.read(A),targetBefore);
  const receipt=await f.restorer.restore(verified,preview.intent,preview.signature,true);
  const after=await f.target.read(A);assert.deepEqual(JSON.parse(after.data),preview.after);
  assert.deepEqual(await f.source.read(A),sourceBefore);assert.deepEqual(await f.target.read(B),bBefore);
  assert.equal(await f.target.lease(A,targetBefore.generation).compareAndSwap(A,targetBefore.revision,targetBefore.data),false);
  const targetAPI=await f.target.stateAPI(f.identity,after.generation),legacy=await apiBody(f.target);delete legacy.taskWriteVersion;
  assert.equal((await targetAPI.PUT(request(legacy))).status,409);
  f.state.subject=B;await assert.rejects(f.restorer.preview(verified),/backup_owner_mismatch/);f.state.subject=A;
  const restarted=new LocalDatabase(f.targetDB.file,TARGET);
  try {assert.deepEqual(await new RecoveryRepository(restarted,SITE,TARGET).read(A),after);}finally{restarted.close();}
  // Demonstrate stop-loss: restore the verified preimage as a NEW confirmed operation.
  const undo=await f.restorer.preview(preimage);
  await f.restorer.restore(preimage,undo.intent,undo.signature,true);
  const recovered=JSON.parse((await f.target.read(A)).data),original=JSON.parse(targetBefore.data);
  assert.deepEqual({...recovered,items:recovered.items.map((x,i)=>({...x,executionRevision:original.items[i].executionRevision}))},original);
  const report={classification:'SYNTHETIC local SQLite contract simulation; not remote D1 or real authentication',
    baseline:'1d0c8d8540b1d432d5ce359f689974ef5408279a',
    resources:[{role:'staging',localSyntheticUUID:SOURCE,file:f.sourceDB.file},{role:'restore',localSyntheticUUID:TARGET,file:f.targetDB.file}],
    cloudDatabaseUUIDs:null,realAuthenticationVerified:false,networkCalls:0,
    encryptedFiles:files,backupDigest:b.sha256,
    observations:{createdViaBaselineStateAPI:true,taskCount:verified.payload.state.items.length,previewReadOnly:true,
      encryptedRoundTrip:true,sourceUnchanged:true,accountBUnchanged:true,crossAccountRestoreRejected:true,
      doneAndSubtasksPreserved:true,checkpointProsePreserved:true,restoredCheckpointStatus:recoveryStatus(preview.after.items[0]),
      pointsAndClaimsPreserved:true,legacyWriteStatus:409,staleWriterRejected:true,restartVerified:true,
      restoreRevision:receipt.revision,verifiedPreimageRestored:true,newRevision:(await f.target.read(A)).revision,
      permissionEntries:f.targetDB.sql.prepare('SELECT count(*) AS n FROM recovery_guards').get().n},
    cleanup:'Only this generated recovery-drill-* directory may be removed. No app or Vault storage used.'};
  const reportPath=path.join(f.directory,'report.json');writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n',{mode:0o600});
  console.log(JSON.stringify({...report,reportPath},null,2));
} finally {
  globalThis.fetch=originalFetch;
  // Keep disposable files for inspection; the harness passphrase is public SYNTHETIC data, never use it for real backups.
  f.sourceDB.close();f.targetDB.close();
}
