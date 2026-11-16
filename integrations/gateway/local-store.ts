import {DatabaseSync,type SQLInputValue} from 'node:sqlite';
import {mkdirSync,chmodSync,existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import type {Database,Statement} from '../../lib/recovery-poc/repository';
type LocalStatement=Statement&{execute:()=>{meta:{changes:number}}};
/** Local OAuth/audit metadata only. Never point this at Laurentina, Vault or AETIVA task databases. */
export class LocalGatewayStore implements Database{
  private sql:DatabaseSync;
  constructor(file:string,schema:string){
    if(!path.isAbsolute(file)||['core.sqlite3','agent-tasks.sqlite3','gate-audit.sqlite3','assistant.sqlite3'].includes(path.basename(file)))throw Error('invalid_gateway_metadata_path');
    const existed=existsSync(file);mkdirSync(path.dirname(file),{recursive:true,mode:0o700});this.sql=new DatabaseSync(file);chmodSync(file,0o600);
    if(!existed){this.sql.exec('PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;');this.sql.exec(readFileSync(schema,'utf8'));}
    const tables=this.sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name);
    if(tables.some(t=>!String(t).startsWith('assistant_oauth_'))||!tables.includes('assistant_oauth_audit')){this.sql.close();throw Error('unexpected_gateway_schema');}
  }
  prepare(sql:string):LocalStatement{
    const db=this.sql;let args:SQLInputValue[]=[];
    const statement:LocalStatement={bind(...values:unknown[]){args=values.map(value=>{if(value===null||typeof value==='string'||typeof value==='number'||typeof value==='bigint'||value instanceof Uint8Array)return value;throw Error('invalid_sql_value');});return statement;},
      async first<T>(){return (db.prepare(sql).get(...args)??null) as T|null;},execute(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};},async run(){return statement.execute();}};
    return statement;
  }
  async batch(statements:Statement[]){this.sql.exec('BEGIN IMMEDIATE');try{const rows=statements.map(s=>(s as LocalStatement).execute());this.sql.exec('COMMIT');return rows;}catch(e){this.sql.exec('ROLLBACK');throw e;}}
  close(){this.sql.close();}
}
