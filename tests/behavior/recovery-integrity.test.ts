import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createTaskStateAPI, type TaskStateRepository} from '../../lib/task-state-api';
import {TaskAccountSession, type AccountView, type TaskSnapshot} from '../../lib/task-session';
import {behavioralAccountId, behavioralIdentityResponse} from '../../lib/behavior/account';
import {initialState, itemSchema, TASK_WRITE_VERSION} from '../../lib/life';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {taskActionEvents, transitionTask} from '../../lib/behavior/lifecycle';
import {iso, uuid} from './fixtures';
import {homeSource, hasCode} from './source';

// Auth subjects, repository, transport and all prose are SYNTHETIC. No browser credentials or real DB.
const A = 'synthetic-account-A', B = 'synthetic-account-B';
function stateFor(subject: string) {
  const state = initialState();
  const task = itemSchema.parse({id: 'shared-task-id', kind: 'todo', title: 'SYNTHETIC ' + subject, execution: 'blocked'});
  state.items = [saveRecoveryPoint(task, {doneSummary: 'SYNTHETIC private-to-' + subject, blockingReason: '', nextPhysicalAction: ''}, uuid(400), iso())];
  return state;
}
class Repository implements TaskStateRepository {
  rows = new Map([A, B].map(id => [id, {data: JSON.stringify(stateFor(id)), revision: 0}]));
  fail = false;
  async initialize(id: string, data: string) {if (!this.rows.has(id)) this.rows.set(id, {data, revision: 0});}
  async read(id: string) {return this.rows.get(id) ?? null;}
  async compareAndSwap(id: string, revision: number, data: string) {
    if (this.fail) throw new Error(data); // Deliberately dangerous adapter error; must not be logged.
    if (this.rows.get(id)?.revision !== revision) return false;
    this.rows.set(id, {data, revision: revision + 1}); return true;
  }
}
function request(body: unknown) {return new Request('https://synthetic.test/api/state', {method: 'PUT', headers: {origin: 'https://synthetic.test'}, body: JSON.stringify(body)});}
async function bodyFor(repository: Repository, subject = A) {
  const row = repository.rows.get(subject)!;
  return {state: JSON.parse(row.data), accountId: await behavioralAccountId(subject), revision: row.revision, taskWriteVersion: TASK_WRITE_VERSION};
}
function deferred<T>() {let resolve!: (v: T) => void; const promise = new Promise<T>(r => {resolve = r;}); return {promise, resolve};}
function harness() {
  const repository = new Repository();
  const h = {subject: A as string | null, before: null as null | ((path: string, init: RequestInit) => Promise<void>), after: null as null | ((path: string, init: RequestInit, response: Response) => Promise<Response>), writes: 0};
  const transport: typeof fetch = async (input, init = {}) => {
    const path = String(input);
    if (h.before) await h.before(path, init);
    // Trusted identity is fixed for this request, just like authenticated proxy headers.
    const subject = h.subject;
    let response: Response;
    if (path === '/api/behavior-identity') response = await behavioralIdentityResponse(subject);
    else {
      const api = createTaskStateAPI(async () => subject, repository);
      if (init.method === 'PUT') {h.writes++; response = await api.PUT(request(JSON.parse(String(init.body))));}
      else response = await api.GET();
    }
    return h.after ? h.after(path, init, response) : response;
  };
  const session = new TaskAccountSession(transport);
  let view: AccountView = {epoch: 0, status: 'checking'};
  session.subscribe(next => {view = next;});
  return {h, repository, session, view: () => view, read: () => session.read(view.epoch)};
}
const writeBody = (snapshot: TaskSnapshot) => ({...snapshot, state: structuredClone(snapshot.state)});

test('003.2 account A → B clears the UI epoch; identical task IDs cannot authorize A callbacks', async () => {
  const t = harness(), a = await t.read(), oldEpoch = t.view().epoch;
  const lease = t.session.lease(a.accountId, oldEpoch)!;
  t.h.subject = B; await t.session.verify();
  assert.equal(t.view().status, 'checking'); assert.notEqual(t.view().epoch, oldEpoch);
  assert.equal(t.session.canUse(a.accountId, oldEpoch), false);
  await assert.rejects(t.session.write('/api/state', writeBody(a), lease));
  const b = await t.read();
  assert.ok(JSON.stringify(b.state).includes('private-to-' + B));
  assert.ok(!JSON.stringify(b.state).includes('private-to-' + A));
  assert.equal(t.h.writes, 0);
});

test('003.2 pending A response cannot refill B or a later A session (ABA)', async () => {
  const t = harness(), a = await t.read(), oldEpoch = t.view().epoch;
  const responseReady = deferred<void>(), release = deferred<void>();
  t.h.after = async (path, init, response) => {
    if (path === '/api/state' && init.method === 'PUT') {responseReady.resolve(); await release.promise;}
    return response;
  };
  const pending = t.session.write('/api/state', writeBody(a), t.session.lease(a.accountId, oldEpoch)!);
  const rejected = assert.rejects(pending, /更新|取消|失效/);
  await responseReady.promise;
  t.h.subject = B; await t.session.verify(); await t.read();
  t.h.subject = A; await t.session.verify(); const newA = await t.read();
  release.resolve(); await rejected;
  assert.notEqual(t.view().epoch, oldEpoch);
  assert.equal(newA.revision, 1); // The already-authorized A write may commit to A, never B.
  assert.equal(t.repository.rows.get(B)?.revision, 0);
  assert.equal(t.session.canUse(a.accountId, oldEpoch), false);
});

test('003.2 cookie/identity change between preflight and PUT is rejected by server', async () => {
  const t = harness(), a = await t.read();
  t.h.before = async (path, init) => {if (path === '/api/state' && init.method === 'PUT') t.h.subject = B;};
  await assert.rejects(t.session.write('/api/state', writeBody(a), t.session.lease(a.accountId, t.view().epoch)!));
  assert.equal(t.repository.rows.get(A)?.revision, 0); assert.equal(t.repository.rows.get(B)?.revision, 0);
  assert.equal(t.view().status, 'checking');
});

test('003.2 delayed initial load and logout cannot expose another account snapshot', async () => {
  const t = harness(), pending = deferred<void>(), release = deferred<void>();
  t.h.after = async (path, init, response) => {if (path === '/api/state' && init.method === 'GET') {pending.resolve(); await release.promise;} return response;};
  const loaded = t.read(), rejected = assert.rejects(loaded);
  await pending.promise; t.h.subject = B; release.resolve(); await rejected;
  assert.notEqual(t.view().status, 'ready');
  t.h.after = null; const b = await t.read();
  t.h.subject = null; await t.session.verify();
  assert.equal(t.view().status, 'signed-out');
  assert.equal(t.session.canUse(b.accountId, t.view().epoch), false);
});

test('003.2 identity outage hides UI without losing same-account drafts; changed account resets epoch', async () => {
  const t = harness(); await t.read(); const epoch = t.view().epoch;
  t.h.before = async path => {if (path === '/api/behavior-identity') throw new Error('SYNTHETIC offline');};
  await t.session.verify(); assert.equal(t.view().status, 'paused'); assert.equal(t.view().epoch, epoch);
  t.h.before = null; await t.session.verify(); assert.equal(t.view().status, 'ready'); assert.equal(t.view().epoch, epoch);
  t.session.suspend(); t.h.subject = B; await t.session.verify();
  assert.notEqual(t.view().epoch, epoch); assert.notEqual(t.view().status, 'ready');
});

test('003.2 legacy protocol and field omission are rejected without modifying saved notes', async () => {
  const repository = new Repository(), api = createTaskStateAPI(async () => A, repository);
  const body = await bodyFor(repository), original = repository.rows.get(A)!.data;
  const {taskWriteVersion: _version, ...legacy} = structuredClone(body);
  delete legacy.state.items[0].recoveryCheckpoint;
  assert.equal((await api.PUT(request(legacy))).status, 409);
  assert.equal((await api.PUT(request({...legacy, taskWriteVersion: 2}))).status, 400);
  assert.equal(repository.rows.get(A)!.data, original);
});

test('003.2 explicit null deletion survives reload and rejects old/stale resurrection', async () => {
  const repository = new Repository(), api = createTaskStateAPI(async () => A, repository);
  const old = await bodyFor(repository), deletion = structuredClone(old);
  deletion.state.items[0].recoveryCheckpoint = null;
  assert.equal((await api.PUT(request(deletion))).status, 200);
  assert.equal((await api.PUT(request(old))).status, 409);
  assert.equal((await api.PUT(request({...old, revision: 1, taskWriteVersion: undefined}))).status, 409);
  const restored = await (await api.GET()).json() as TaskSnapshot;
  assert.equal(restored.state.items[0].recoveryCheckpoint, null);
  assert.equal(restored.revision, 1);
});

test('003.2 two concurrent writes share one CAS winner; stale revisions cannot remove newer content', async () => {
  const repository = new Repository(), api = createTaskStateAPI(async () => A, repository);
  const first = await bodyFor(repository), second = structuredClone(first);
  first.state.items[0].recoveryCheckpoint.nextPhysicalAction = 'SYNTHETIC winning edit';
  second.state.items[0].recoveryCheckpoint = null;
  const results = await Promise.all([api.PUT(request(first)), api.PUT(request(second))]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(repository.rows.get(A)?.revision, 1);
  // Async identity hashing does not promise request ordering; either CAS contender can win.
  const winner=results[0].status===200?first:second,loser=results[0].status===200?second:first;
  const saved=repository.rows.get(A)!.data;
  assert.deepEqual(JSON.parse(saved),winner.state);
  assert.equal((await api.PUT(request(loser))).status,409);
  assert.equal(repository.rows.get(A)?.data,saved);
  assert.equal(repository.rows.get(A)?.revision,1);
});

test('003.2 task deletion removes checkpoint and stale snapshots cannot recreate deleted task', async () => {
  const repository = new Repository(), api = createTaskStateAPI(async () => A, repository);
  const old = await bodyFor(repository), deletion = structuredClone(old); deletion.state.items = [];
  assert.equal((await api.PUT(request(deletion))).status, 200);
  assert.equal((await api.PUT(request(old))).status, 409);
  const restored = await (await api.GET()).json() as TaskSnapshot;
  assert.deepEqual(restored.state.items, []);
  assert.ok(!JSON.stringify(restored).includes('SYNTHETIC private-to-'));
});

test('003.2 unavailable storage leaves caller draft intact; retry succeeds without duplicate revisions', async () => {
  const t = harness(), a = await t.read(), draft = writeBody(a);
  draft.state.items[0].recoveryCheckpoint!.nextPhysicalAction = 'SYNTHETIC unsaved text';
  t.repository.fail = true;
  await assert.rejects(t.session.write('/api/state', draft, t.session.lease(a.accountId, t.view().epoch)!));
  assert.equal(t.view().status, 'ready'); assert.equal(draft.state.items[0].recoveryCheckpoint?.nextPhysicalAction, 'SYNTHETIC unsaved text');
  assert.equal(t.repository.rows.get(A)?.revision, 0);
  t.repository.fail = false;
  const saved = await t.session.write('/api/state', draft, t.session.lease(a.accountId, t.view().epoch)!);
  const reload = await t.read(); assert.deepEqual(reload, saved); assert.equal(reload.revision, 1);
});

test('003.2 lost commit response preserves draft; retry conflicts instead of overwriting committed content', async () => {
  const t = harness(), a = await t.read(), draft = writeBody(a);
  draft.state.items[0].recoveryCheckpoint!.nextPhysicalAction = 'SYNTHETIC receipt lost';
  t.h.after = async (path, init, response) => {if (path === '/api/state' && init.method === 'PUT') throw new Error('SYNTHETIC response lost'); return response;};
  await assert.rejects(t.session.write('/api/state', draft, t.session.lease(a.accountId, t.view().epoch)!));
  assert.equal(t.repository.rows.get(A)?.revision, 1);
  t.h.after = null;
  await assert.rejects(t.session.write('/api/state', draft, t.session.lease(a.accountId, t.view().epoch)!), /更新/);
  assert.equal(draft.state.items[0].recoveryCheckpoint?.nextPhysicalAction, 'SYNTHETIC receipt lost');
  const restored = await t.read(); assert.equal(restored.revision, 1);
  assert.equal(restored.state.items[0].recoveryCheckpoint?.nextPhysicalAction, 'SYNTHETIC receipt lost');
});

test('003.2 unsupported server handshake and older response revision are never accepted', async () => {
  const t = harness();
  t.h.after = async (path, _init, response) => {
    if (path !== '/api/state') return response;
    const data = await response.json() as Record<string, unknown>; delete data.taskWriteVersion;
    return Response.json(data);
  };
  await assert.rejects(t.read(), /服务器版本/); assert.notEqual(t.view().status, 'ready');
  t.h.after = null; const a = await t.read();
  await t.session.write('/api/state', writeBody(a), t.session.lease(a.accountId, t.view().epoch)!);
  t.h.after = async (path, _init, response) => {
    if (path !== '/api/state') return response;
    const data = await response.json() as Record<string, unknown>;
    return Response.json({...data, revision: 0});
  };
  await assert.rejects(t.read(), /版本无效/);
});

test('003.2 cross-account API requests fail; mismatched checkpoint references fail validation', async () => {
  const repository = new Repository(), api = createTaskStateAPI(async () => B, repository);
  const a = await bodyFor(repository);
  const denied = await api.PUT(request(a)); assert.equal(denied.status, 409);
  assert.ok(!(await denied.text()).includes('private-to-'));
  const b = await bodyFor(repository, B); b.state.items[0].recoveryCheckpoint.taskId = 'foreign-task';
  assert.equal((await api.PUT(request(b))).status, 400);
  assert.equal(repository.rows.get(B)?.revision, 0);
});

test('003.2 privacy: errors do not log prose; action events and feature paths receive no checkpoint text', async () => {
  const repository = new Repository(), api = createTaskStateAPI(async () => A, repository);
  const oldLog = console.error, logs: unknown[][] = []; console.error = (...args) => {logs.push(args);};
  try {
    repository.fail = true;
    const response = await api.PUT(request(await bodyFor(repository)));
    assert.equal(response.status, 503); assert.ok(!(await response.text()).includes('private-to-'));
    assert.deepEqual(logs, []);
  } finally {console.error = oldLog;}
  const task = stateFor(A).items[0], resumed = transitionTask(task, 'resume')!;
  const events = await taskActionEvents({before: task, after: resumed, userId: await behavioralAccountId(A), timestamp: iso(), actionId: uuid(401)});
  assert.ok(!JSON.stringify(events).includes('private-to-')); assert.ok(!JSON.stringify(events).includes('recoveryCheckpoint'));
  const page = homeSource();
  assert.ok(hasCode(page, 'BehaviorProvider key={accountEpoch}'));
  assert.ok(hasCode(page, "session.write('/api/state'")); assert.ok(hasCode(page, "session.write('/api/timer'"));
  assert.ok(!hasCode(page, 'await fetch('), 'all task snapshots must pass the account session');
  for (const name of ['dialog', 'alert-dialog', 'sheet']) {
    const portal = readFileSync('components/ui/' + name + '.tsx', 'utf8');
    assert.ok(portal.includes('React.useContext(TaskAccountVisible)') && portal.includes('if (!visible) return null'));
  }
});
