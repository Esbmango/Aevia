import {createRequire} from 'node:module';
import path from 'node:path';
import {integrationFixture} from './integration-fixture.mjs';
const require=createRequire(import.meta.url),modules=process.env.AETIVA_STAGING_MODULES;
export const {createAssistantClient}=require(path.join(modules,'lib/integrations/assistant-client.js'));
export const {createAssistantAdapter,selectedTask}=require(path.join(modules,'lib/integrations/assistant-adapter.js'));
export const contracts=require(path.join(modules,'lib/integrations/assistant-contracts.js'));
export const siri=require(path.join(modules,'lib/integrations/siri.js'));
export const {createMcpHandler,MCP_VERSION}=require(path.join(modules,'lib/integrations/mcp.js'));
export const oauth=require(path.join(modules,'integrations/gateway/oauth.js'));
export const {createAssistantGateway}=require(path.join(modules,'integrations/gateway/server.js'));
export const {accessOwnerIdentity,boundCredentialVerifier}=require(path.join(modules,'integrations/gateway/access-owner.js'));
export const {IntegrationRepository}=require(path.join(modules,'staging/integrations/repository.js'));
export const {StagingRepository}=require(path.join(modules,'staging/repository.js'));
export async function assistantFixture(t){
  const f=await integrationFixture(t,{assistants:true});
  const client=c=>createAssistantClient({token:c.token,transport:async(input,init)=>f.handle(new Request(input,init))});
  const grant=(scopes,subject)=>f.issue(subject,{scopes});
  return {...f,client,grant};
}
