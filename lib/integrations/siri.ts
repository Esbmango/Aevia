import {z} from 'zod';
import {createQuickTodo} from '../quick-task';
import {validDate} from './contracts';
export const siriDraft=z.object({id:z.string().uuid(),title:z.string().trim().min(1).max(200),date:z.string().refine(s=>s===''||validDate(s)).default('')}).strict();
export function siriURL(input:unknown){const draft=siriDraft.parse(input);return 'https://aetiva-staging.esbmango.workers.dev/#aetiva-add='+encodeURIComponent(JSON.stringify(draft));}
export function siriShortcutURL(title:string,id:string){const draft=siriDraft.parse({title,id});return 'https://aetiva-staging.esbmango.workers.dev/#'+new URLSearchParams({'aetiva-title':draft.title,request:draft.id}).toString();}
export function readSiriFragment(fragment:string){
  if(!fragment.startsWith('#aetiva-add=')&&!fragment.startsWith('#aetiva-title='))return null;if(fragment.length>4000)throw Error('siri_draft_too_large');
  if(fragment.startsWith('#aetiva-title=')){
    const f=new URLSearchParams(fragment.slice(1));if([...f.keys()].some(k=>!['aetiva-title','request'].includes(k)||f.getAll(k).length!==1))throw Error('invalid_siri_draft');
    return siriDraft.parse({title:f.get('aetiva-title'),id:f.get('request')});
  }
  try{return siriDraft.parse(JSON.parse(decodeURIComponent(fragment.slice('#aetiva-add='.length))));}catch{throw Error('invalid_siri_draft');}
}
export function siriTask(input:unknown){const draft=siriDraft.parse(input);return {...createQuickTodo(draft.title,draft.id),date:draft.date};}
