// Explicit local-only QA entry. No Sites plugin, hosted DB, external identity or auth bypass in the app.
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const server=await createServer({configFile:false,root,plugins:[react()],resolve:{alias:{'@':root}},
  server:{host:'127.0.0.1',port:5186,strictPort:true},
  optimizeDeps:{include:['react','react-dom/client']}});
await server.listen();
console.log('SYNTHETIC rules-only integration QA: http://127.0.0.1:5186/tests/browser/integration.html');
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await server.close();process.exit(0);});
