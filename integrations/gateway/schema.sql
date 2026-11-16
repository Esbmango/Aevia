-- OAuth metadata only, NOT a second task database. Not authorized for remote execution.
CREATE TABLE assistant_oauth_grants (
 id TEXT PRIMARY KEY, account_binding TEXT NOT NULL, credential_ref TEXT NOT NULL, scopes TEXT NOT NULL,
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER
);
CREATE TABLE assistant_oauth_codes (
 hash TEXT PRIMARY KEY, grant_id TEXT NOT NULL REFERENCES assistant_oauth_grants(id), client_id TEXT NOT NULL,
 redirect_uri TEXT NOT NULL, resource TEXT NOT NULL, challenge TEXT NOT NULL, expires_at INTEGER NOT NULL, used_op TEXT
);
CREATE TABLE assistant_oauth_tokens (
 hash TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('access','refresh')), grant_id TEXT NOT NULL REFERENCES assistant_oauth_grants(id),
 client_id TEXT NOT NULL, resource TEXT NOT NULL, expires_at INTEGER NOT NULL, used_op TEXT
);
CREATE INDEX assistant_oauth_tokens_grant ON assistant_oauth_tokens(grant_id);
CREATE TABLE assistant_oauth_limits (
 client_id TEXT PRIMARY KEY, minute INTEGER NOT NULL, count INTEGER NOT NULL
);
CREATE TABLE assistant_oauth_consents (
 id TEXT PRIMARY KEY, account_binding TEXT NOT NULL, credential_ref TEXT NOT NULL,
 request_json TEXT NOT NULL, csrf_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, used_op TEXT
);
CREATE TABLE assistant_oauth_audit (
 id TEXT PRIMARY KEY, grant_id TEXT NOT NULL, tool TEXT NOT NULL, request_hash TEXT NOT NULL,
 status TEXT NOT NULL, at INTEGER NOT NULL
);
