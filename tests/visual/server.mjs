// Loopback-only dev server for SYNTHETIC visual QA. No Sites plugin, hosted DB, identity or auth bypass in the app.
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';

export const QA_PORT = Number(process.env.AETIVA_QA_PORT || 5187);
const root = fileURLToPath(new URL('../../', import.meta.url));
const server = await createServer({
  configFile: false, root, plugins: [react()], resolve: {alias: {'@': root}}, logLevel: 'warn',
  server: {host: '127.0.0.1', port: QA_PORT, strictPort: true, hmr: false},
  optimizeDeps: {include: ['react', 'react-dom/client']},
});
await server.listen();
console.log(`SYNTHETIC visual QA: http://127.0.0.1:${QA_PORT}/tests/visual/harness.html`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => {await server.close(); process.exit(0);});
