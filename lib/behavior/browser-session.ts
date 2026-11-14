import {userIdSchema} from './schema';
import {BehavioralEventStore} from './store';
import {EncryptedVault, vaultKey} from './vault';
import {type ExclusiveLocks} from './storage';

/** The only network call in the subsystem: same-origin identity, with no behavioral payload. */
export async function currentBehavioralAccount(transport:typeof fetch=(...args)=>fetch(...args)): Promise<string> {
  const response = await transport('/api/behavior-identity', {credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3000)});
  if (!response.ok) throw new Error('请先登录；本地行为数据保持锁定。');
  const data: unknown = await response.json();
  return userIdSchema.parse((data as {userId?: unknown})?.userId);
}
function browserBindings() {
  if (typeof window === 'undefined' || !window.isSecureContext || !navigator.locks || !crypto.subtle) throw new Error('此浏览器暂不支持本地加密存储；任务功能不受影响。');
  const locks: ExclusiveLocks = {run: async (key, operation) => await navigator.locks.request(key, async () => await operation())};
  return {storage: window.localStorage, locks};
}
export class BehavioralSession {
  private closed = false;
  private constructor(readonly userId: string, private vault: EncryptedVault, private store: BehavioralEventStore, private transport:typeof fetch) {}
  static async unlock(passphrase: string,transport:typeof fetch=(...args)=>fetch(...args)) {
    const userId = await currentBehavioralAccount(transport);
    const {storage, locks} = browserBindings();
    const vault = await EncryptedVault.unlock(storage, locks, userId, passphrase);
    const session = new BehavioralSession(userId, vault, new BehavioralEventStore(userId, vault),transport);
    try {const result = await session.run(store => store.read()); if (!result.ok) throw new Error('本地数据无法读取；未覆盖原有内容。'); return session;}
    catch (error) {session.lock(); throw error;}
  }
  async run<T>(operation: (store: BehavioralEventStore) => Promise<T>): Promise<T> {
    if (this.closed) throw new Error('本地数据已锁定。');
    if (await currentBehavioralAccount(this.transport) !== this.userId || this.closed) {this.lock(); throw new Error('账号已变化，请重新解锁。');}
    const result = await operation(this.store);
    if (this.closed || await currentBehavioralAccount(this.transport) !== this.userId) {this.lock(); throw new Error('账号已变化，请重新解锁。');}
    return result;
  }
  async changePassphrase(passphrase: string) {await this.run(async () => {await this.vault.changePassphrase(passphrase);});}
  lock() {this.closed = true; this.vault.lock();}
}
/** Explicit user-requested deletion is available while locked, including corrupt/legacy partitions. */
export async function eraseCurrentBehavioralVault(transport:typeof fetch=(...args)=>fetch(...args)): Promise<void> {
  const userId = await currentBehavioralAccount(transport);
  const {storage, locks} = browserBindings();
  await locks.run(vaultKey(userId), async () => {
    if (await currentBehavioralAccount(transport) !== userId) throw new Error('账号已变化。');
    storage.removeItem(vaultKey(userId));
  });
}
