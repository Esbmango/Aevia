import {identifyLegacySteps,validExecutionState} from './execution-loop';
import {behavioralAccountId} from './behavior/account';
import {initialState, stateSchema, TASK_WRITE_VERSION} from './life';

export interface TaskStateRepository {
  initialize(subject: string, data: string): Promise<void>;
  read(subject: string): Promise<{data: string; revision: number} | null>;
  compareAndSwap(subject: string, revision: number, data: string): Promise<boolean>;
}
const headers = {'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff'};
function json(body: unknown, status = 200) {return Response.json(body, {status, headers});}
function conflict() {return json({code: 'revision_conflict', error: '另一窗口更新了记录，请先保留输入，再重新读取后重试。'}, 409);}

/** Identity is supplied by trusted request authentication, never by the JSON body. */
export function createTaskStateAPI(identity: () => Promise<string | null>, repository: TaskStateRepository) {
  return {
    async GET() {
      try {
        const subject = await identity();
        if (!subject) return json({code: 'auth_required', error: '请先登录后保存你的记录。'}, 401);
        await repository.initialize(subject, JSON.stringify(initialState()));
        const row = await repository.read(subject);
        if (!row) throw new Error('unavailable');
        const accountId = await behavioralAccountId(subject);
        return json({state: await identifyLegacySteps(stateSchema.parse(JSON.parse(row.data)),accountId), revision: row.revision, accountId, taskWriteVersion: TASK_WRITE_VERSION});
      } catch {return json({code: 'unavailable', error: '暂时无法读取记录，请稍后重试。'}, 503);}
    },
    async PUT(request: Request) {
      try {
        const subject = await identity();
        if (!subject) return json({code: 'auth_required', error: '登录已失效，请重新登录。'}, 401);
        const origin = request.headers.get('origin');
        if (origin && origin !== new URL(request.url).origin) return json({error: 'Invalid origin'}, 403);
        const raw = await request.text();
        if (raw.length > 2000000) return json({error: '记录已超出容量，请先导出备份。'}, 413);
        let body;
        try {body = JSON.parse(raw);} catch {return json({error: '请求内容无效。'}, 400);}
        const accountId = await behavioralAccountId(subject);
        if (!body || body.accountId !== accountId) return json({code: 'account_changed', error: '账号已变化，请重新读取后再保存。'}, 409);
        // Reject unaware clients even when a field happens to be present. Missing != deletion.
        if (body.taskWriteVersion !== TASK_WRITE_VERSION || body.state?.modelVersion !== 2) {
          return json({code: 'client_upgrade_required', error: '请先保留输入并刷新 AETIVA；旧版本不能覆盖恢复点。'}, 409);
        }
        if (!Number.isSafeInteger(body.revision) || body.revision < 0 || !Array.isArray(body.state?.items) ||
          body.state.items.some((item: unknown) => !item || typeof item !== 'object' || !Object.hasOwn(item, 'recoveryCheckpoint'))) {
          return json({code: 'invalid_state', error: '任务必须明确包含恢复点；删除时请使用空值。'}, 400);
        }
        const parsed = stateSchema.safeParse(body.state);
        if (!parsed.success) return json({code: 'invalid_state', error: '请检查输入内容和数值范围。'}, 400);
        const state = parsed.data;
        if (!validExecutionState(state)) return json({code:"invalid_execution_checkpoint"},400);
        if (new Set(state.items.map(item => item.id)).size !== state.items.length || state.items.some(item =>
          item.recoveryCheckpoint && (item.kind !== 'todo' || item.recoveryCheckpoint.taskId !== item.id))) {
          return json({code: 'invalid_state', error: '任务标识或恢复点引用无效。'}, 400);
        }
        const previous = await repository.read(subject);
        if (!previous || previous.revision !== body.revision) return conflict();
        // Timer commands have their own transactional endpoint. Do not replay a stale timer snapshot.
        const stored = stateSchema.parse(JSON.parse(previous.data));
        // Old stored JSON may pass unchanged through a trusted integration. A v2 plan edit
        // must send IDs: never infer identity after a rearrangement or from a title.
        const oldItems = new Map(stored.items.map(t => [t.id,t]));
        let materialized: Map<string, typeof stored.items[number]> | undefined;
        for (const item of state.items) {
          const old = oldItems.get(item.id);
          const reopened = old?.done && !item.done && item.execution === 'ready' && item.executionCycle && item.executionCycle !== old.executionCycle;
          if (old?.executionClock && !item.executionClock && !reopened) return json({code:'execution_checkpoint_required'},400);
          if (old?.kind === 'todo') {
            if (item.executionRevision < old.executionRevision) return conflict();
            if (item.executionRevision === old.executionRevision) {
              let priorSteps = old.subtasks;
              if (priorSteps.some(step => !step.id) && item.subtasks.every(step => step.id)) {
                // A read materializes deterministic IDs even when no work has been performed.
                if (!materialized) {
                  const upgraded = await identifyLegacySteps(stored, accountId);
                  materialized = new Map(upgraded.items.map(task => [task.id, task]));
                }
                priorSteps = materialized.get(item.id)!.subtasks;
              }
              const sameSteps = priorSteps.length === item.subtasks.length && priorSteps.every((step, index) => {
                const next = item.subtasks[index];
                return step.id === next.id && step.title === next.title && step.done === next.done;
              });
              if (old.done !== item.done || old.execution !== item.execution || old.executionCycle !== item.executionCycle ||
                  JSON.stringify(old.executionClock) !== JSON.stringify(item.executionClock) ||
                  !sameSteps) return conflict();
            }
          }
          if (!item.subtasks.some(s => !s.id)) continue;
          if (old && JSON.stringify(old.subtasks) !== JSON.stringify(item.subtasks))
            return json({code:'step_ids_required'},400);
        }
        state.timeTracking = stored.timeTracking;
        const next = await identifyLegacySteps(state,accountId);
        if (!await repository.compareAndSwap(subject, body.revision, JSON.stringify(next))) return conflict();
        return json({state:next, revision: body.revision + 1, accountId, taskWriteVersion: TASK_WRITE_VERSION});
      } catch {
        // Storage exceptions may contain SQL bindings. Never log task/recovery prose.
        return json({code: 'unavailable', error: '保存未确认，请保留输入并重试；如发生版本冲突，请重新读取。'}, 503);
      }
    },
  };
}
