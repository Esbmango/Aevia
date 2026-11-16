import {z} from 'zod';
import {credentialView} from './contracts';

export const CREDENTIAL_UI_VERSION='aetiva-credentials-2';
const token=z.string().regex(/^(?:aetiva_ct1\.[a-f0-9-]{36}|aetiva_at2\.i2_[a-f0-9-]{36})\.[A-Za-z0-9_-]{43}$/);
/** Validate before displaying anything; no raw response/error is logged or persisted. */
export function credentialMutationResult(raw:unknown,expectsToken:boolean){
  const result=z.object({credential:credentialView,token:token.optional()}).parse(raw);
  if(expectsToken&&!result.token)throw Error('credential_response_unconfirmed');
  if(result.token&&!result.token.startsWith((result.credential.id.startsWith('i2_')?'aetiva_at2.':'aetiva_ct1.')+result.credential.id+'.'))throw Error('credential_response_unconfirmed');
  return result;
}
