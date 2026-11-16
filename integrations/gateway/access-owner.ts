import type {AccessVerifier} from '../../staging/access';
import {BoundaryError} from '../../staging/access';
import {IntegrationRepository,tokenId,tokenDigest,sameDigest} from '../../staging/integrations/repository';
import {StagingRepository} from '../../staging/repository';
import {behavioralAccountId} from '../../lib/behavior/account';
import type {OwnerConsent} from './oauth';
import type {createAssistantClient} from '../../lib/integrations/assistant-client';

/** A mistaken secret-store mapping must not send account A's tool request using account B's token. */
export function boundCredentialVerifier(options:{credentials:IntegrationRepository;tasks:StagingRepository;now?:()=>number}){
  return async(binding:{accountBinding:string},config:Parameters<typeof createAssistantClient>[0])=>{
    const id=tokenId(config.token,true),c=id?await options.credentials.credential(id):null;
    if(!c||!sameDigest(c.token_hash,await tokenDigest(config.token))||c.revoked_at!==null||c.expires_at<=(options.now??Date.now)()||await behavioralAccountId(c.subject)!==binding.accountBinding||c.generation!==await options.tasks.generation(c.subject))throw Error('credential_binding_mismatch');
  };
}

/** Future consent route only, protected by a separately approved browser Access app. No unverified JWT decoding. */
export function accessOwnerIdentity(options:{auth:AccessVerifier;credentials:IntegrationRepository;tasks:StagingRepository;
  bindingForSubject:(subject:string)=>Promise<{credentialId:string;credentialRef:string}|null>;now?:()=>number}){
  return async(request:Request):Promise<OwnerConsent>=>{
    const principal=await options.auth.authenticate(request);await principal.identity();await options.tasks.verifyResource();
    const binding=await options.bindingForSubject(principal.subject);if(!binding)throw new BoundaryError('owner_binding_not_configured',403);
    const credential=await options.credentials.credential(binding.credentialId);
    if(!credential||credential.subject!==principal.subject||credential.site!==options.tasks.site||credential.revoked_at!==null||credential.expires_at<=(options.now??Date.now)()||credential.generation!==await options.tasks.generation(principal.subject))throw new BoundaryError('owner_binding_invalid',403);
    await principal.identity();
    return {accountBinding:await behavioralAccountId(principal.subject),credentialRef:binding.credentialRef,scopes:credential.scopes??['tasks:create']};
  };
}
