import {AccessVerifier} from './access';
import {stagingConfigSchema} from './config';
import {createStagingHandler,importSigningKey} from './handler';
import {d1Database} from './repository';
export interface StagingEnvironment {
  DB:D1Database;
  ENVIRONMENT:string; DATABASE_ID:string; RECOVERY_NAMESPACE:string; STAGING_ORIGIN:string;
  ACCESS_ISSUER:string; ACCESS_AUDIENCE:string; ACCESS_SUBJECTS_JSON:string;
  RECOVERY_SIGNING_KEY:string;
  INTEGRATIONS_ENABLED?:string; // Absent/false by default. Enabling requires separate schema/Access approval.
  ASSISTANT_APIS_ENABLED?:string; // Read/update scopes and paths require separate cloud approval.
}
// Key/token/config objects never go to logs or browser bundles. Separate env identity on configuration rotation.
const handlers=new WeakMap<object,Promise<(request:Request)=>Promise<Response>>>();
export default {
  async fetch(request:Request,env:StagingEnvironment):Promise<Response>{
    try {
      let handler=handlers.get(env);
      if(!handler){
        handler=(async()=>{
          if(!env.DB)throw Error('binding_required');
          const config=stagingConfigSchema.parse({environment:env.ENVIRONMENT,databaseId:env.DATABASE_ID,namespace:env.RECOVERY_NAMESPACE,origin:env.STAGING_ORIGIN,
            access:{issuer:env.ACCESS_ISSUER,audience:env.ACCESS_AUDIENCE,subjects:JSON.parse(env.ACCESS_SUBJECTS_JSON)}});
          const key=await importSigningKey(env.RECOVERY_SIGNING_KEY);
          return createStagingHandler(config,d1Database(env.DB),new AccessVerifier(config.access),key,Date.now,env.INTEGRATIONS_ENABLED==='true',env.ASSISTANT_APIS_ENABLED==='true');
        })();
        handlers.set(env,handler);handler.catch(()=>handlers.delete(env));
      }
      return await (await handler)(request);
    }catch{return Response.json({code:'staging_not_configured'},{status:503,headers:{'Cache-Control':'no-store'}});}
  },
};
