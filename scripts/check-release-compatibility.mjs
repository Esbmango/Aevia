// Local, read-only deployment preflight. This is NOT authorization to deploy or a DB backup.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

export const V14 = '8ef8ec605fe48788ab70f729be836bcac4de5702';
export const COMPATIBILITY_FLOOR = '8ca8108de258ce47026997506d599f8f6ee396d0';
// Fail closed on changes to the persisted formats, every writer, identity and consent boundaries.
// A reviewed future floor may replace this one only after new compatibility tests and data review.
export const PROTECTED_PATHS = [
  'lib', 'app', 'components', 'db', 'drizzle', '.openai/hosting.json',
  'public/sw.js', 'package-lock.json', 'vite.config.ts', 'scripts/run-framework.mjs',
];
const git = (cwd, args) => execFileSync('git', args, {cwd, encoding:'utf8', stdio:['ignore','pipe','pipe']}).trim();

export function assessReleaseTarget(cwd, target = 'HEAD', floor = COMPATIBILITY_FLOOR) {
  try {
    const commit = git(cwd, ['rev-parse','--verify','--end-of-options',`${target}^{commit}`]);
    const baseline = git(cwd, ['rev-parse','--verify','--end-of-options',`${floor}^{commit}`]);
    try {git(cwd, ['merge-base','--is-ancestor',baseline,commit]);}
    catch {return {allowed:false,code:'unsafe_downgrade',commit,minimum:baseline};}
    const changed = git(cwd, ['diff','--name-only',baseline,commit,'--',...PROTECTED_PATHS]).split('\n').filter(Boolean);
    if (changed.length) return {allowed:false,code:'compatibility_review_required',commit,changed};
    return {allowed:true,code:'v15_contract_retained',commit,minimum:baseline};
  } catch {return {allowed:false,code:'unverifiable_target'};}
}

export function releasePreflight(cwd, target = 'HEAD') {
  try {
    if (git(cwd, ['status','--porcelain']).length) return {allowed:false,code:'uncommitted_changes'};
    if (git(cwd,['rev-parse','--verify','--end-of-options',`${target}^{commit}`]) !== git(cwd,['rev-parse','HEAD'])) {
      return {allowed:false,code:'target_not_checked_out'};
    }
    return assessReleaseTarget(cwd,target);
  } catch {return {allowed:false,code:'unverifiable_checkout'};}
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--target')) {
    console.error('Usage: npm run release:check -- [--target <checked-out-commit>]');
    process.exitCode = 2;
  } else {
    const result = releasePreflight(fileURLToPath(new URL('../',import.meta.url)),args[1] ?? 'HEAD');
    console.log(JSON.stringify({...result,scope:'code compatibility only; DB recovery evidence and release approval still required'},null,2));
    process.exitCode = result.allowed ? 0 : 1;
  }
}
