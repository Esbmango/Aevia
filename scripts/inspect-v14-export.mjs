// Internal offline worker. Emits only a fixed redacted report, never exception messages/paths/prose.
import {open,constants} from 'node:fs/promises';import {createHash} from 'node:crypto';import {createRequire} from 'node:module';import path from 'node:path';
import {duplicateJsonKeys} from './json-key-safety.mjs';
const require=createRequire(import.meta.url);
const fail=code=>({reportVersion:1,classification:code,provenance:{status:'SOURCE PROVENANCE UNVERIFIED'},realMigration:'NO-GO',importPerformed:false});
let handle;
try{
 if(globalThis[Symbol.for('aetiva.offlineExportGuard')]!==true||process.argv.length!==3||!process.env.AETIVA_OFFLINE_MODULES)throw Error('invalid_invocation');
 handle=await open(process.argv[2],constants.O_RDONLY|constants.O_NOFOLLOW);
 const before=await handle.stat({bigint:true});
 if(!before.isFile()||before.size>2_000_000n){console.log(JSON.stringify(fail('not_regular_or_file_too_large')));process.exitCode=2;}
 else{
  const bytes=await handle.readFile(),sha256=createHash('sha256').update(bytes).digest('hex'),after=await handle.stat({bigint:true});
  if(before.size!==after.size||before.mtimeNs!==after.mtimeNs||before.ctimeNs!==after.ctimeNs||BigInt(bytes.length)!==after.size)throw Error('file_changed');
  let raw,text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);raw=JSON.parse(text);}catch{console.log(JSON.stringify({...fail('invalid_json_or_utf8'),sha256,bytes:bytes.length}));process.exitCode=2;}
  if(raw!==undefined&&duplicateJsonKeys(text)>0){console.log(JSON.stringify({...fail('duplicate_json_keys'),sha256,bytes:bytes.length}));process.exitCode=2;}
  else if(raw!==undefined){
   const {inspectExport}=require(path.join(process.env.AETIVA_OFFLINE_MODULES,'lib/migration/inspect-export.js'));
   const result=await inspectExport(raw);
   console.log(JSON.stringify({...result,file:{sha256,bytes:bytes.length,readOnly:true,stableDuringRead:true,duplicateJsonKeys:0},offline:true},null,2));
  }
 }
}catch{console.log(JSON.stringify(fail('verification_unavailable_or_input_changed')));process.exitCode=2;}
finally{await handle?.close();}
