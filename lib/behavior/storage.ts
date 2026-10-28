export interface StorageMutation<T>{value:T;next?:string|null}
export interface AtomicStorage {
 transaction<T>(key:string,update:(raw:string|null)=>StorageMutation<T>):Promise<T>;
}
export interface KeyValueStorage{getItem(key:string):string|null;setItem(key:string,value:string):void;removeItem(key:string):void}
export interface ExclusiveLocks{run<T>(key:string,operation:()=>T):Promise<T>}

/** One JSON snapshot per account; read/modify/write executes under an exclusive origin lock. */
export class LocalStorageBackend implements AtomicStorage{
 constructor(private storage:KeyValueStorage,private locks:ExclusiveLocks){}
 transaction<T>(key:string,update:(raw:string|null)=>StorageMutation<T>):Promise<T>{
  return this.locks.run(key,()=>{
   const result=update(this.storage.getItem(key));
   if(result.next===null)this.storage.removeItem(key);
   else if(result.next!==undefined){
    if(new TextEncoder().encode(result.next).length>2_000_000)throw new Error('Behavioral storage capacity exceeded');
    this.storage.setItem(key,result.next);
   }
   return result.value;
  });
 }
}
/** In-memory adapter for explicitly synthetic tests/demo only. No persistence claim. */
export function syntheticStorage(){
 const data=new Map<string,string>(),queues=new Map<string,Promise<unknown>>();
 const storage:KeyValueStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v)},removeItem:k=>{data.delete(k)}};
 const locks:ExclusiveLocks={run<T>(key:string,operation:()=>T):Promise<T>{
  const next=(queues.get(key)??Promise.resolve()).catch(()=>{}).then(operation);
  queues.set(key,next);return next;
 }};
 return {backend:new LocalStorageBackend(storage,locks),storage,locks};
}
export function browserStorage():AtomicStorage|null{
 try{
  if(typeof window==='undefined'||!navigator.locks)return null;
  return new LocalStorageBackend(window.localStorage,{run:(key,operation)=>navigator.locks.request(key,operation)});
 }catch{return null}
}
