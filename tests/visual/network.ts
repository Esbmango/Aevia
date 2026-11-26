// SYNTHETIC in-memory backend for visual and interaction QA. Loopback only; no real identity, D1 or network.
// /api/state reuses the production request handler (createTaskStateAPI) over an in-memory repository.
import {behavioralAccountId, behavioralIdentityResponse} from '../../lib/behavior/account';
import {stateSchema, TASK_WRITE_VERSION, type State} from '../../lib/life';
import {createTaskStateAPI} from '../../lib/task-state-api';
import {activitySchema, startSession, stopSession} from '../../lib/time';

export const QA_SUBJECT = 'SYNTHETIC-VISUAL-A';

export type QAWrite = {path: string; method: string; status: number; revision: number | null};
export type QAControls = {
  writes: QAWrite[];
  requests: string[];
  /** Next write receives a 503 from the synthetic backend; nothing is stored. */
  failNextWrite(): void;
  /** Delay every write response by this many milliseconds (default 0). */
  setWriteDelay(ms: number): void;
  /** Delays GET /api/state (simulates a slow first load, e.g. for the launch sequence). */
  setReadDelay(ms: number): void;
  snapshot(): {revision: number; state: State};
};

export function createSyntheticBackend(initial: State) {
  let row = {data: JSON.stringify(initial), revision: 1};
  let failNext = false, writeDelay = 0, readDelay = 0;
  const controls: QAControls = {
    writes: [], requests: [],
    failNextWrite() {failNext = true;},
    setWriteDelay(ms) {writeDelay = ms;},
    setReadDelay(ms) {readDelay = ms;},
    snapshot() {return {revision: row.revision, state: stateSchema.parse(JSON.parse(row.data))};},
  };
  const repository = {
    initialize: async () => {},
    read: async () => structuredClone(row),
    compareAndSwap: async (_subject: string, revision: number, data: string) => {
      if (row.revision !== revision) return false;
      row = {data, revision: revision + 1};
      return true;
    },
  };
  const api = createTaskStateAPI(async () => QA_SUBJECT, repository);
  const json = (body: unknown, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});

  async function timer(body: Record<string, unknown>) {
    const accountId = await behavioralAccountId(QA_SUBJECT);
    if (body.accountId !== accountId) return json({error: '账号已变化，请刷新页面。'}, 409);
    if (body.taskWriteVersion !== TASK_WRITE_VERSION) return json({code: 'client_upgrade_required'}, 409);
    if (body.revision !== row.revision) return json({error: '记录已在另一窗口更新，请重新读取后操作。'}, 409);
    const state = stateSchema.parse(JSON.parse(row.data));
    try {
      if (body.action === 'start') state.timeTracking = startSession(state.timeTracking, String(body.activityId), Date.now(), crypto.randomUUID());
      else if (body.action === 'stop') state.timeTracking = stopSession(state.timeTracking, String(body.sessionId), Date.now());
      else if (body.action === 'activity') {
        const activity = activitySchema.parse(body.activity);
        const i = state.timeTracking.activities.findIndex(a => a.id === activity.id);
        if (i < 0) state.timeTracking.activities.push(activity); else state.timeTracking.activities[i] = activity;
      } else return json({error: '计时请求无效。'}, 400);
    } catch (e) {return json({error: e instanceof Error ? e.message : '无法更新计时。'}, 400);}
    row = {data: JSON.stringify(stateSchema.parse(state)), revision: row.revision + 1};
    return json({state: JSON.parse(row.data), revision: row.revision, serverNow: Date.now(), accountId, taskWriteVersion: TASK_WRITE_VERSION});
  }

  const transport: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input), location.origin);
    if (url.origin !== location.origin) throw Error('SYNTHETIC QA refuses external requests');
    const method = (init.method ?? 'GET').toUpperCase();
    controls.requests.push(method + ' ' + url.pathname);
    if (url.pathname === '/api/behavior-identity') return behavioralIdentityResponse(QA_SUBJECT);
    if (method === 'GET' && url.pathname === '/api/state') {
      if (readDelay) await new Promise(resolve => setTimeout(resolve, readDelay));
      return api.GET();
    }
    if (url.pathname === '/api/state' || url.pathname === '/api/timer') {
      if (writeDelay) await new Promise(resolve => setTimeout(resolve, writeDelay));
      let response: Response;
      if (failNext) {failNext = false; response = json({code: 'unavailable', error: 'SYNTHETIC 写入失败，未保存。'}, 503);}
      else if (url.pathname === '/api/state') response = await api.PUT(new Request(url, {method: 'PUT', body: String(init.body), headers: {origin: location.origin}}));
      else response = await timer(JSON.parse(String(init.body)));
      controls.writes.push({path: url.pathname, method, status: response.status, revision: response.ok ? row.revision : null});
      return response;
    }
    return json({code: 'unsupported_synthetic_route'}, 404);
  };
  return {transport, controls};
}
