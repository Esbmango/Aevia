import type {StagingView} from './staging-connection';

/** Presentation only; never grants identity, reveals tasks or changes a session. */
export function startupPhase(input:{originVerified:boolean;originError:boolean;connection:StagingView['status'];accountPending:boolean;accountFailed:boolean}) {
  if(input.originError||input.accountFailed||['initialization-required','signed-out','unavailable'].includes(input.connection))return 'blocked';
  return input.originVerified&&input.connection==='ready'&&!input.accountPending?'ready':'loading';
}

/** Only a non-sensitive device appearance hint. Task/identity data is never restored here. */
export function startupTheme(raw:string|null):'light'|'dark' {
  try {const value:unknown=JSON.parse(raw??'null');return value&&typeof value==='object'&&'theme' in value&&value.theme==='light'?'light':'dark';}
  catch{return 'dark';}
}
