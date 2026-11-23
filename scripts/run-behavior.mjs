// Compile using the project's existing TypeScript dependency; no ML runtime required.
import {spawnSync} from 'node:child_process';
import {mkdirSync, writeFileSync, readdirSync, rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'work/behavior-build');
const mode = process.argv[2] ?? 'test';
if (!['test', 'demo', 'prediction-demo', 'execution-evaluation'].includes(mode)) throw new Error('Usage: node scripts/run-behavior.mjs test|demo|prediction-demo|execution-evaluation');
function run(args) {
  const result = spawnSync(process.execPath, args, {cwd: root, stdio: 'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
rmSync(output, {recursive: true, force: true});
mkdirSync(output, {recursive: true});
const sources = ['lib/behavior', 'tests/behavior', 'lib/prediction', 'tests/prediction','lib/intelligence','tests/intelligence','lib/learning','tests/learning'].flatMap(dir => readdirSync(path.join(root, dir)).filter(file => file.endsWith('.ts')).map(file => `${dir}/${file}`));
run(['node_modules/typescript/bin/tsc', '--module', 'commonjs', '--moduleResolution', 'node', '--target', 'ES2022', '--esModuleInterop', '--skipLibCheck', '--strict', '--outDir', output, '--rootDir', '.', ...sources]);
writeFileSync(path.join(output, 'package.json'), '{"type":"commonjs"}\n');
run(mode === 'test' ? ['--test', ...['behavior','prediction','intelligence','learning'].flatMap(dir=>readdirSync(path.join(output, 'tests',dir)).filter(file => file.endsWith('.test.js')).map(file => path.join(output, 'tests',dir,file)))] : [mode==='execution-evaluation'?'scripts/execution-evaluate.mjs':mode==='demo'?'scripts/behavior-demo.mjs':'scripts/prediction-demo.mjs']);
