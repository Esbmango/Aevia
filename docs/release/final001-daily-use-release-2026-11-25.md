# FINAL-001 daily-use release (2026-11-25): record and verification status

This file records the protocol-2 release of the daily-use Worker `aetiva-staging`. It keeps three kinds of statement apart, and none of them is upgraded to another:

- **Verified** — checked read-only against Cloudflare or Git, with the method stated.
- **Owner record** — stated by the owner. No written receipt is stored in this repository.
- **Not verified** — open. Nothing here may be read as passed.

Prepared 2026-11-27 from read-only checks only. No deployment, rollback, SQL, D1 read or Access change was made while preparing it.

## Release

| Item | Value | Status |
|---|---|---|
| Approval | Owner approved deploying `bf835cc` to `aetiva-staging` on 2026-11-25 (Approval 2 for FINAL-001) | Owner record (stated 2026-11-26) |
| Source commit | `bf835cc124432209528a0cf7ccfdafb76d27199e`. Same tree (`6235bc7f…`) as `main` `346faf4`, which is the same commit re-written without its attribution trailer | Tree identity verified (Git) |
| Worker version | `7f024ad4…`, 100% of traffic | Owner record. Not verified (see below) |
| Writer protocol | `TASK_WRITE_VERSION = 2`, `STAGING_PROTOCOL = 'aetiva-staging-2'`, protocol-1 writes refused with 409 `staging_client_upgrade_required` | Verified (deployed code) and owner record |
| D1 | `aetiva-staging` `6d84ee25-5f45-4c9c-ad4d-8d9d76c25096`, kept | Database exists (verified). Binding to the Worker not verified |
| Access and secrets | Existing Access application and the secrets `ACCESS_SUBJECTS_JSON` and `RECOVERY_SIGNING_KEY` kept | Owner record. Not verified |
| Backup | Pre-release backup on 2026-11-25 is recorded in [the compatibility review](final001-compatibility-review.md#evidence-used). The owner reports that the D1 bookmark changed afterwards and a new backup was taken | First backup: recorded in Git. Second backup: owner record; its bookmark, size and hash are not in this repository |
| Device smoke test | FINAL-001 device checklist ([final001.md](final001.md#owner-assisted-device-acceptance)) | **Not confirmed.** No result is recorded here |

## Verified on 2026-11-26 (read-only, Cloudflare Developer Platform connector)

- **Last change:** `workers_list` reports `aetiva-staging` last modified at `2026-11-25T23:35:17.542987Z` (18:35 New York). That is after `bf835cc` was committed (18:08) and before `main` was re-written (19:40).
- **Deployed code:** `workers_get_worker_code` returned the deployed script (242,321 bytes in the multipart body). After normalising only the transfer's CR characters and esbuild's `node_modules` path comments, it is byte-identical to `work/staging-app/worker.js` built locally from `346faf4` (SHA-256 `04aecef0e42f76be0588cd33f90b7aaa707477cd75f9e4bc2fb0bf88fa46c6c0`). The same bundle is produced by `04857a1` and by the Visual Refresh A candidates.
- **Protocol in the code:** the deployed code contains `TASK_WRITE_VERSION = 2`, `STAGING_PROTOCOL = "aetiva-staging-2"` and the `staging_client_upgrade_required` refusal.
- **D1:** `d1_databases_list` shows `aetiva-staging` `6d84ee25-5f45-4c9c-ad4d-8d9d76c25096` (file size 675,840 bytes when queried) and the FINAL-001 drill databases `aetiva-final001-source` and `aetiva-final001-restore`, created 2026-11-25 05:56 UTC. No query was run against any database.
- **Not a binding readback:** the code reads `env.DB`, `env.ASSETS`, `env.DATABASE_ID`, `env.ACCESS_ISSUER`, `env.ACCESS_AUDIENCE`, `env.ACCESS_SUBJECTS_JSON` and `env.RECOVERY_SIGNING_KEY`, and refuses to start without them. This shows what the Worker needs, not what is bound.

## Not verified, and how to verify

The connector has no deployments, versions, settings, secrets, assets or Access endpoints. Run these as the owner. They are read-only and print no secret values.

```sh
# Active deployment and traffic split (expect one version, 100%).
node node_modules/wrangler/bin/wrangler.js deployments status --name aetiva-staging --json
node node_modules/wrangler/bin/wrangler.js deployments list --name aetiva-staging --json

# The active version: annotations (message / tag) and bindings (expect d1 DB = 6d84ee25-..., assets ASSETS,
# the plain vars from staging/web.wrangler.json and two secret bindings).
node node_modules/wrangler/bin/wrangler.js versions view <active-version-id> --name aetiva-staging --json

# Secret names only (values are never shown).
node node_modules/wrangler/bin/wrangler.js secret list --name aetiva-staging --format json

# D1 Time Travel position, to record before any later release.
node node_modules/wrangler/bin/wrangler.js d1 time-travel info aetiva-staging --config staging/web.wrangler.json --json
```

Static assets and the Service Worker version need an authenticated browser session (Access protects every path):

- In signed-in Chrome on `https://aetiva-staging.esbmango.workers.dev/`, record the `/assets/index-*.js` file name from DevTools → Network.
- Record the cache name from DevTools → Application → Cache Storage. `bf835cc` ships `aevia-offline-v3`.

Access application (dashboard, read only):

- Zero Trust → Access → Applications → the hostname application `628f7c50-c538-4861-8baa-253466bffc53`.
- Confirm that its AUD equals `ACCESS_AUDIENCE` in `staging/web.wrangler.json`.
- Confirm that its policies are unchanged.

## Rollback baseline

If `7f024ad4…` is confirmed as the active, 100% version built from `bf835cc`, it is the safe rollback target for later protocol-2 releases: `wrangler rollback <version-id> --name aetiva-staging`. Never redeploy a protocol-1 version (`3e72cc1e…` / `864883e` or earlier). Their serializer would drop step IDs and execution clocks on the next save ([compatibility review](final001-compatibility-review.md#upgrade-consequences-accepted-not-defects)).
