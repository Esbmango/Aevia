-- ADDITIVE, INT-001.1 ONLY. LOCAL TESTS FIRST. REMOTE EXECUTION REQUIRES APPROVAL.
-- These tables are NOT part of task modelVersion, Vault or JSON state exports.
CREATE TABLE integration_credentials (
  id TEXT PRIMARY KEY, site TEXT NOT NULL, subject TEXT NOT NULL, generation TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash)=64), scope TEXT NOT NULL CHECK(scope='tasks:create'),
  label TEXT NOT NULL, time_zone TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
  revoked_at INTEGER, CHECK(expires_at>created_at)
);
CREATE INDEX integration_credentials_owner ON integration_credentials(site,subject);
CREATE TABLE integration_limits (
  site TEXT NOT NULL, subject TEXT NOT NULL, minute INTEGER NOT NULL, minute_count INTEGER NOT NULL,
  day INTEGER NOT NULL, day_count INTEGER NOT NULL, PRIMARY KEY(site,subject)
);
CREATE TABLE integration_requests (
  site TEXT NOT NULL, subject TEXT NOT NULL, key_hash TEXT NOT NULL, request_hash TEXT NOT NULL,
  credential_id TEXT NOT NULL, generation TEXT NOT NULL, operation_id TEXT NOT NULL UNIQUE,
  task_id TEXT NOT NULL, result_json TEXT NOT NULL, result_revision INTEGER NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY(site,subject,key_hash)
);
-- Receipt tombstones survive task deletion, token rotation and recovery. No raw task prose is stored here.
