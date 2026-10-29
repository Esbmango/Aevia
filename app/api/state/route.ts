import {getChatGPTUser} from '@/app/chatgpt-auth';
import {storage} from '@/lib/storage';
import {createTaskStateAPI} from '@/lib/task-state-api';

const api = createTaskStateAPI(async () => (await getChatGPTUser())?.userId ?? null, {
  async initialize(subject, data) {
    await storage().prepare('INSERT OR IGNORE INTO life_states (user_id,data,revision) VALUES (?,?,0)').bind(subject, data).run();
  },
  async read(subject) {
    return storage().prepare('SELECT data,revision FROM life_states WHERE user_id = ?').bind(subject).first<{data: string; revision: number}>();
  },
  async compareAndSwap(subject, revision, data) {
    const result = await storage().prepare('UPDATE life_states SET data = ?, revision = revision + 1 WHERE user_id = ? AND revision = ?').bind(data, subject, revision).run();
    return !!result.meta.changes;
  },
});
export const GET = api.GET;
export const PUT = api.PUT;
