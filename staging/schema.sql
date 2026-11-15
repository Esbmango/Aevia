-- TEST ENVIRONMENTS ONLY. Never execute against a Sites/production binding.
-- Provision resource metadata and the two verified test subjects separately.
CREATE TABLE life_states (user_id TEXT PRIMARY KEY, data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0));
CREATE TABLE recovery_guards (site TEXT NOT NULL, subject TEXT NOT NULL, generation TEXT NOT NULL, PRIMARY KEY(site,subject));
CREATE TABLE restore_receipts (subject TEXT NOT NULL, backup_digest TEXT NOT NULL, intent_id TEXT NOT NULL UNIQUE,
  restored_at TEXT NOT NULL, result_revision INTEGER NOT NULL, PRIMARY KEY(subject,backup_digest));
CREATE TABLE staging_resource (id INTEGER PRIMARY KEY CHECK(id=1), database_id TEXT NOT NULL, environment TEXT NOT NULL, namespace TEXT NOT NULL);
