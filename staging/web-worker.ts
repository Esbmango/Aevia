import {FINAL_SOURCE} from '../lib/final-validation';
import api,{type StagingEnvironment} from './worker';
import {AccessVerifier,BoundaryError} from './access';
import {stagingConfigSchema} from './config';
import {isIntegrationPath} from '../lib/integrations/contracts';
import {isAssistantPath} from '../lib/integrations/assistant-contracts';

interface WebEnvironment extends StagingEnvironment {ASSETS:Fetcher}
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const apiPaths=new Set(['/api/session','/api/state','/api/state/initialize','/api/timer','/api/import/preview','/api/import/commit']);
/** Same existing backend and identity verifier. No Sites handler, auth bypass, or SPA fallback for APIs. */
export function createWebHandler(origin:string,auth:AccessVerifier,backend:(request:Request)=>Promise<Response>,assets:Fetcher){
  return async(request:Request):Promise<Response>=>{
    try{
      const url=new URL(request.url);
      if(url.origin!==origin)return new Response('Origin rejected.',{status:403,headers});
      if(url.pathname==='/api'||url.pathname.startsWith('/api/')){
        if(!(origin===FINAL_SOURCE&&url.pathname==='/api/backup/export')&&!apiPaths.has(url.pathname)&&!isIntegrationPath(url.pathname)&&!isAssistantPath(url.pathname))return Response.json({code:'not_found'},{status:404,headers});
        return backend(request); // Existing backend validates JWT, resource, generation, identity and CAS.
      }
      await auth.authenticate(request); // Also protect direct static/HTML requests server-side.
      if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed.',{status:405,headers});
      const response=await assets.fetch(request);
      const h=new Headers(response.headers);
      for(const [k,v]of Object.entries(headers))h.set(k,v);
      h.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
      if(url.pathname==='/sw.js')h.set('Service-Worker-Allowed','/');
      return new Response(response.body,{status:response.status,headers:h});
    }catch(e){return Response.json({code:e instanceof BoundaryError?e.code:'staging_not_configured'},{status:e instanceof BoundaryError?e.status:503,headers});}
  };
}
const handlers=new WeakMap<object,ReturnType<typeof createWebHandler>>();
export default {
  async fetch(request:Request,env:WebEnvironment):Promise<Response>{
    try{
      let handle=handlers.get(env);
      if(!handle){
        const config=stagingConfigSchema.parse({environment:env.ENVIRONMENT,databaseId:env.DATABASE_ID,namespace:env.RECOVERY_NAMESPACE,origin:env.STAGING_ORIGIN,
          access:{issuer:env.ACCESS_ISSUER,audience:env.ACCESS_AUDIENCE,subjects:JSON.parse(env.ACCESS_SUBJECTS_JSON)}});
        if(config.environment!=='aetiva-staging'||!env.ASSETS||!env.DB)throw Error('binding_required');
        handle=createWebHandler(config.origin,new AccessVerifier(config.access),r=>api.fetch(r,env),env.ASSETS);
        handlers.set(env,handle);
      }
      return handle(request);
    }catch{return Response.json({code:'staging_not_configured'},{status:503,headers});}
  },
};
