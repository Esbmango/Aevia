import {createOAuthService,type OwnerConsent,type OAuthClient,OAuthRepository} from './oauth';
import {createMcpHandler} from '../../lib/integrations/mcp';
import {createAssistantClient} from '../../lib/integrations/assistant-client';
import {createAssistantAdapter} from '../../lib/integrations/assistant-adapter';

/** Deployment-neutral Fetch server. No public route or identity/secret fallback is installed by importing it. */
export function createAssistantGateway(options:{origin:string;resource:string;clients:readonly OAuthClient[];repository:OAuthRepository;
  ownerIdentity:(request:Request)=>Promise<OwnerConsent>;
  credentialProvider:(binding:{accountBinding:string;credentialRef:string})=>Promise<Parameters<typeof createAssistantClient>[0]>;
  verifyCredential:(binding:{accountBinding:string},config:Parameters<typeof createAssistantClient>[0])=>Promise<void>;
  now?:()=>number;development?:boolean}){
  const now=options.now??Date.now,oauth=createOAuthService(options);
  const mcp=createMcpHandler({origin:options.origin,resource:options.resource,authenticate:oauth.authenticate,adapter:async principal=>{
    const grant=await options.repository.grant(principal.grantId);
    if(!grant||grant.account_binding!==principal.accountBinding||grant.revoked_at!==null||grant.expires_at<=now())throw Error('invalid_token');
    // Binding originates only in the server's verified owner consent, never tool arguments or an OAuth client ID.
    const binding={accountBinding:grant.account_binding,credentialRef:grant.credential_ref},credentials=await options.credentialProvider(binding);
    await options.verifyCredential(binding,credentials);
    const client=createAssistantClient(credentials);
    return createAssistantAdapter(client,{scopes:principal.scopes,authorize:async()=>{
      const current=await options.repository.grant(grant.id);if(!current||current.revoked_at!==null||current.expires_at<=now())throw Error('invalid_token');
    },before:async(tool,id)=>options.repository.audit(grant.id,tool,id,'prepared',now()),after:async(tool,id,status)=>options.repository.audit(grant.id,tool,id,status,now())});
  }});
  return {oauth,fetch:(request:Request)=>new URL(request.url).pathname===new URL(options.resource).pathname?mcp(request):oauth.fetch(request)};
}
