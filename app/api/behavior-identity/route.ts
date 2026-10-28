import {getChatGPTUser} from '@/app/chatgpt-auth';
import {behavioralIdentityResponse} from '@/lib/behavior/account';
export const dynamic = 'force-dynamic';
export async function GET() {
  const user = await getChatGPTUser();
  return behavioralIdentityResponse(user?.userId ?? null);
}
