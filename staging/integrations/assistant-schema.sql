-- INT-001.2+ ONLY: additional approval required before remote execution.
-- Existing create-only schema.sql remains byte-for-byte unchanged.
-- A row replaces the legacy create-only scope; it does not add implicit create permission.
CREATE TABLE integration_grants (
  credential_id TEXT PRIMARY KEY REFERENCES integration_credentials(id),
  site TEXT NOT NULL,
  scopes TEXT NOT NULL CHECK(json_valid(scopes) AND json_type(scopes)='array')
);
