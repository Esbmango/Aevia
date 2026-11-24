import {FINAL_SOURCE,FINAL_RESTORE,FINAL_NAMESPACE,existingDatabases} from '../lib/final-validation';
import {z} from 'zod';
import {accessConfigSchema} from './access';
export const environmentName=z.enum(['aetiva-staging','aetiva-recovery-drill']);
export const resourceUUID=z.string().uuid().refine(s=>!s.startsWith('00000000-'),'placeholder_resource_rejected');
export const stagingConfigSchema=z.object({
  environment:environmentName,databaseId:resourceUUID,namespace:z.string().uuid(),
  origin:z.string().url().refine(s=>{const u=new URL(s);return u.protocol==='https:'&&u.origin===s&&u.hostname.endsWith('.workers.dev')&&!u.username&&!u.password;}),
  access:accessConfigSchema,
}).strict().refine(c=>{
  const final=c.origin===FINAL_SOURCE||c.origin===FINAL_RESTORE;
  if(final)return c.origin===(c.environment==='aetiva-staging'?FINAL_SOURCE:FINAL_RESTORE) &&
    c.namespace===FINAL_NAMESPACE && !existingDatabases.includes(c.databaseId.toLowerCase()) && c.access.subjects.length===2;
  return c.namespace!==FINAL_NAMESPACE && new URL(c.origin).hostname.startsWith(c.environment+'.');
},'origin_must_match_test_worker');
export type StagingConfig=z.infer<typeof stagingConfigSchema>;
export const STAGING_PROTOCOL='aetiva-staging-2';
export {STAGING_BODY_BYTES as MAX_BODY_BYTES} from '../lib/staging-capacity';
