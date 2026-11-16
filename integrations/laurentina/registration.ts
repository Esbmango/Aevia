import path from 'node:path';
import {scopeList} from '../../lib/integrations/assistant-contracts';
/** Payload for Laurentina's existing main-window tools.set action, not an auth bypass or silent install. */
export function laurentinaRegistration(input:{node:string;runtime:string;metadata:string;credentialName:string;scopes:string[]}){
  for(const value of [input.node,input.runtime,input.metadata])if(!path.isAbsolute(value)||/\s/.test(value))throw Error('absolute_no_space_paths_required_for_current_registry_ui');
  if(!/^[A-Za-z0-9._-]{1,80}$/.test(input.credentialName))throw Error('invalid_credential_name');const scopes=scopeList.parse(input.scopes);
  return {action:'tools.set',payload:{id:'aetiva',title:'AETIVA · scoped tasks',command:input.node,args:[input.runtime,'--credential-name',input.credentialName,'--metadata',input.metadata,'--scopes',scopes.join(',')],enabled:false},
    permissions:{tools:scopes,taskStore:'existing AETIVA only',credentials:'OS Keychain, never arguments',enablement:'user enables the tool and selects it for a Work task; no automatic installation'}};
}
