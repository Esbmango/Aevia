// SYNTHETIC local SQL contract harness. This is NOT a Cloudflare D1 runtime.
import {DatabaseSync} from 'node:sqlite';
import {chmodSync} from 'node:fs';
export class LocalDatabase {
  constructor(file, resourceId) {
    this.file = file;
    this.sql = new DatabaseSync(file);
    chmodSync(file, 0o600);
    this.sql.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS poc_resource (id INTEGER PRIMARY KEY CHECK(id=1), uuid TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS life_states (user_id TEXT PRIMARY KEY, data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS recovery_guards (site TEXT NOT NULL, subject TEXT NOT NULL, generation TEXT NOT NULL, PRIMARY KEY(site,subject));
      CREATE TABLE IF NOT EXISTS restore_receipts (subject TEXT NOT NULL, backup_digest TEXT NOT NULL, intent_id TEXT NOT NULL UNIQUE,
        restored_at TEXT NOT NULL, result_revision INTEGER NOT NULL, PRIMARY KEY(subject,backup_digest));
    `);
    this.sql.prepare('INSERT OR IGNORE INTO poc_resource VALUES (1,?)').run(resourceId);
    this.resourceId = this.sql.prepare('SELECT uuid FROM poc_resource WHERE id=1').get().uuid;
    if(this.resourceId !== resourceId) {this.sql.close(); throw Error('local_resource_mismatch');}
    this.failBatchAt = -1;
    this.loseReceipt = false;
  }
  prepare(sql) {
    const db=this;
    return {
      values:[], sql,
      bind(...values){this.values=values;return this;},
      async first(){return db.sql.prepare(sql).get(...this.values)??null;},
      execute(){const result=db.sql.prepare(sql).run(...this.values);return {meta:{changes:Number(result.changes)}};},
      async run(){return this.execute();},
    };
  }
  async batch(statements) {
    this.sql.exec('BEGIN IMMEDIATE');
    let result;
    try {
      result=statements.map((statement,index)=>{
        if(index===this.failBatchAt)throw Error('SYNTHETIC storage failure');
        return statement.execute();
      });
      this.sql.exec('COMMIT');
    } catch(error) {this.sql.exec('ROLLBACK');throw error;}
    if(this.loseReceipt)throw Error('SYNTHETIC response lost after commit');
    return result;
  }
  close(){this.sql.close();}
}
