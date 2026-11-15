// Defense in depth for the audited file verifier, NOT an OS sandbox or general hostile-code boundary.
import http from 'node:http';import https from 'node:https';import net from 'node:net';import tls from 'node:tls';import dgram from 'node:dgram';import cp from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
const deny=()=>{throw Error('offline_operation_blocked');};
globalThis.fetch=deny;
if('WebSocket' in globalThis)globalThis.WebSocket=deny;
for(const mod of [http,https])for(const key of ['request','get','createServer'])mod[key]=deny;
for(const key of ['connect','createConnection','createServer'])net[key]=deny;
net.Socket.prototype.connect=deny;tls.connect=deny;tls.createServer=deny;dgram.createSocket=deny;
for(const key of ['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork'])cp[key]=deny;
syncBuiltinESMExports();

Object.defineProperty(globalThis,Symbol.for('aetiva.offlineExportGuard'),{value:true});
