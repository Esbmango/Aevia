import {identifyLegacySteps} from './execution-loop';
import {stateSchema, TASK_WRITE_VERSION, type State} from './life';
import {userIdSchema} from './behavior/schema';

export type AccountView = {epoch: number; status: 'checking' | 'ready' | 'paused' | 'signed-out'};
export type TaskLease = {generation: number; epoch: number; accountId: string};
export type TaskSnapshot = {state: State; accountId: string; revision: number};
export class TaskRequestError extends Error {
  constructor(message: string, readonly code = 'unavailable') {super(message);}
}

/** In-memory account boundary only. Never stores drafts or credentials outside React memory. */
export class TaskAccountSession {
  private generation = 0;
  private accountId = '';
  private hasData = false;
  private revision = -1;
  private controller = new AbortController();
  private view: AccountView = {epoch: 0, status: 'checking'};
  private notify: (view: AccountView) => void = () => {};
  constructor(private transport: typeof fetch = (...args) => fetch(...args)) {}
  subscribe(listener: (view: AccountView) => void) {this.notify = listener; listener({...this.view}); return () => {this.notify = () => {};};}
  private status(status: AccountView['status']) {this.view = {...this.view, status}; this.notify({...this.view});}
  private cancel() {this.generation++; this.controller.abort(); this.controller = new AbortController();}
  sameScope(epoch: number) {return this.view.epoch === epoch;}
  canUse(accountId: string, epoch: number) {return !!accountId && accountId === this.accountId && this.sameScope(epoch) && this.view.status === 'ready';}
  lease(accountId: string, epoch: number): TaskLease | null {
    return this.canUse(accountId, epoch) ? {accountId, epoch, generation: this.generation} : null;
  }
  live(lease: TaskLease) {return lease.generation === this.generation && this.canUse(lease.accountId, lease.epoch);}
  private assert(generation: number, epoch: number) {
    if (generation !== this.generation || !this.sameScope(epoch)) throw new TaskRequestError('账号验证已更新，请重试。', 'stale_request');
  }
  /** Conceal but retain drafts during unknown identity; discard them only on confirmed change. */
  suspend() {this.cancel(); this.status('paused');}
  private reset(status: AccountView['status'] = 'checking') {
    this.cancel(); this.accountId = ''; this.hasData = false; this.revision = -1;
    this.view = {epoch: this.view.epoch + 1, status}; this.notify({...this.view});
  }
  dispose() {this.cancel(); this.accountId = ''; this.hasData = false; this.revision = -1;}
  private async identity(generation: number, epoch: number) {
    let response: Response;
    try {
      response = await this.transport('/api/behavior-identity', {credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.any([this.controller.signal, AbortSignal.timeout(3000)])});
      this.assert(generation, epoch);
      if (response.status === 401) {
        if (this.accountId) this.reset('signed-out'); else this.status('signed-out');
        throw new TaskRequestError('请重新登录。', 'auth_required');
      }
      if (!response.ok) throw new TaskRequestError('暂时无法验证账号。');
      const data = await response.json() as {userId?: unknown};
      this.assert(generation, epoch);
      const account = userIdSchema.parse(data.userId);
      if (this.accountId && account !== this.accountId) {
        this.reset(); throw new TaskRequestError('账号已变化，旧账号页面已清除。', 'account_changed');
      }
      return account;
    } catch (error) {
      if (generation === this.generation && this.sameScope(epoch) && this.view.status !== 'signed-out') this.suspend();
      throw error instanceof TaskRequestError ? error : new TaskRequestError('暂时无法验证账号，页面内容已隐藏。');
    }
  }
  async verify(): Promise<void> {
    if (!this.accountId || !this.hasData) return;
    const generation = this.generation, epoch = this.view.epoch;
    try {await this.identity(generation, epoch); this.assert(generation, epoch); this.status('ready');} catch { /* identity handles conceal/reset */ }
  }
  retry() {if (!this.accountId || !this.hasData) this.reset(); else void this.verify();}
  async read(epoch: number): Promise<TaskSnapshot> {
    if (!this.sameScope(epoch)) throw new TaskRequestError('旧页面已失效。', 'stale_request');
    this.cancel();
    const generation = this.generation;
    this.assert(generation, epoch);
    const accountId = await this.identity(generation, epoch);
    this.assert(generation, epoch);
    this.accountId = accountId;
    const data = await this.request('/api/state', {method: 'GET'}, generation, epoch, accountId);
    this.assert(generation, epoch);
    this.hasData = true; this.status('ready'); return data;
  }
  /** Authenticated read for Vault reconciliation. A read must not cancel the active UI writer. */
  async inspect(lease: TaskLease): Promise<TaskSnapshot> {
    if (!this.live(lease)) throw new TaskRequestError('账号已变化，请重新读取。', 'stale_request');
    await this.identity(lease.generation, lease.epoch);
    return this.request('/api/state', {method: 'GET'}, lease.generation, lease.epoch, lease.accountId);
  }
  async write(path: '/api/state' | '/api/timer', body: Record<string, unknown>, lease: TaskLease): Promise<TaskSnapshot> {
    if (!this.live(lease) || body.accountId !== lease.accountId) throw new TaskRequestError('旧账号操作已取消。', 'stale_request');
    await this.identity(lease.generation, lease.epoch);
    this.assert(lease.generation, lease.epoch);
    const data = await this.request(path, {method: path === '/api/state' ? 'PUT' : 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...body, taskWriteVersion: TASK_WRITE_VERSION})}, lease.generation, lease.epoch, lease.accountId);
    this.assert(lease.generation, lease.epoch);
    return data;
  }
  private async request(path: string, init: RequestInit, generation: number, epoch: number, accountId: string): Promise<TaskSnapshot> {
    this.assert(generation, epoch);
    let response: Response;
    try {
      response = await this.transport(path, {...init, credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.any([this.controller.signal, AbortSignal.timeout(15000)])});
    } catch {
      this.assert(generation, epoch);
      // Retry identity before exposing even an error to the current account's editor.
      await this.identity(generation, epoch);
      throw new TaskRequestError('保存或读取未确认，输入仍保留；请重试，必要时重新读取。');
    }
    this.assert(generation, epoch);
    const raw: unknown = await response.json().catch(() => null);
    const data = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    this.assert(generation, epoch);
    await this.identity(generation, epoch);
    this.assert(generation, epoch);
    if (response.status === 401 || data?.code === 'account_changed') {
      this.reset(response.status === 401 ? 'signed-out' : 'checking');
      throw new TaskRequestError('账号已变化，旧账号操作已取消。', 'account_changed');
    }
    if (!response.ok) throw new TaskRequestError(typeof data?.error === 'string' ? data.error : '请求未成功，输入仍保留。', typeof data.code === 'string' ? data.code : undefined);
    if (data?.accountId !== accountId) {
      this.reset(); throw new TaskRequestError('账号不匹配，响应已丢弃。', 'account_changed');
    }
    if (data.taskWriteVersion !== TASK_WRITE_VERSION) throw new TaskRequestError('服务器版本尚不支持恢复点保护，请稍后重试。', 'client_upgrade_required');
    if (typeof data.revision !== 'number' || !Number.isSafeInteger(data.revision) || data.revision < this.revision || data.revision < 0) throw new TaskRequestError('记录版本无效，未应用响应。');
    const state = await identifyLegacySteps(stateSchema.parse(data.state),accountId);
    this.assert(generation, epoch);
    if (data.revision < this.revision) throw new TaskRequestError('旧响应已丢弃。','stale_request');
    this.revision = data.revision;
    return {state, revision: data.revision, accountId};
  }
}
