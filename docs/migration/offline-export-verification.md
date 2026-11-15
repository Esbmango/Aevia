# Offline, explicit-file v14 export verification

The verification CLI inspects only an explicitly chosen absolute file. It never discovers exports, imports records, invokes SQL/D1/Wrangler, opens a Vault or calls a model. Real reports stay in ignored `work/`; no original data, paths, hashes or real-data statistics are committed to Git by this workflow.

## Use

With the existing Node22 and installed dependencies:

```
node scripts/test-export-verifier.mjs
node scripts/verify-v14-export.mjs --file /absolute/path/selected-export.json
```

The user must select/authorize the file first. Do not paste JSON into command arguments. Stdout is a redacted report only; redirect to a private local report if desired. Keep the original file separately. Oversized, non-regular and symlink inputs fail closed. There is no import command in this interface.

## Data and process boundary

- Launcher compiles only the inspector entry using existing TypeScript. The real file is not read during compilation or passed to compiler configuration.
- Guarded worker has a minimal environment (no NODE_OPTIONS, API keys or telemetry config), standard network/listener and child-process operations blocked, no database imports and no training calls. This is defense in depth for audited trusted code, **not an OS sandbox or a claim to constrain arbitrary hostile code**.
- Original opened with `O_RDONLY|O_NOFOLLOW`. File size, mtime/ctime and read length checked across the read; SHA-256 uses original bytes, not normalized JSON. No source write, cleanup, chmod, rename or copy occurs. Reading can update filesystem access time; no claim of guaranteed memory zeroization.
- Fatal UTF-8/JSON errors and duplicate decoded object keys are rejected without printing parser exceptions or values. Known-profile parsing counts schema issue types only; no dynamic keys, paths, IDs, dates, text or values enter diagnostics. Unknown root/private export objects are blocked before nested inspection; no Vault decryption or storage access exists.
- Reuses `migrationSourceSchemas`, `prepareMigration`, exact canonical comparison and field-difference logic. A transient in-memory package checks the proposed conversion, but is never persisted or logged. Only statistics, fixed categories, presence booleans and the original-byte hash are returned.
- Missing defaults/unknown fields/trim normalization prevent an exact profile match. For the known v14 profile, new null checkpoint fields are counted explicitly; unexpected conversion differences must be zero. Missing history cannot be reconstructed.
- ID uniqueness, empty IDs, checkpoint task references, active goal/project links and historical references are checked without returning identifiers. Historical missing references can reflect deletion: flag review rather than altering records. Running timers require cutover review.
- Reports always state **SOURCE PROVENANCE UNVERIFIED** and **NO-GO** for real migration. Matching shape/hash cannot authenticate the source server/account, prove freshness/completeness or demonstrate recoverable production backup. UI JSON normally lacks account/revision/signature. Even supplied metadata is not independently verified by this tool.

## Testing / scope

`test-export-verifier.mjs` executes **9 pure-file synthetic tests**: current/pinned-v14 schemas, default/unknown/normalization rejection, ID/reference diagnostics, sensitive-root rejection, redaction, original-byte hashing/preservation, malformed JSON, duplicate escaped keys and blocked network/process calls. It uses a dedicated fixture, not recovery database fixtures. TypeScript check also passes. No browser or real-device verification is implied; original product/dependencies/protocols/release gate remain unchanged.

Scope deviation recorded: initial preparation mistakenly ran the existing recovery test aggregator, including disposable synthetic SQLite recovery tests. It did not read the selected real file, access D1 or execute production SQL. That violated this task's no-SQL preparation boundary; the verifier tests were split into this dedicated no-SQL runner. No SQL was executed in the actual real-file verification process. Do not use the recovery aggregator for an export-only request.

After returning the read-only redacted report, stop. Real migration still requires recoverable source evidence, genuine A/B/C destination-account isolation, approved account mapping/preview, remote CAS/generation and independent restore acceptance, plus final cutover/delta reconciliation. Neither local schema acceptance nor SHA-256 authorizes transfer.
