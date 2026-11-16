# Desktop implementation plan

The baseline is [feature-audit.md](feature-audit.md), not a new audit. `featuresaudit.md` was not found; the existing IDE-open baseline is `docs/feature-audit.md`. Preserve Electron, React, Go, schema-3 JSON persistence and LAN protocol 3. No SQLite migration, website work, real-profile operations or release publishing.

## Current approved slice: F37 history safety (P0)

Problem: failed JSON reads/decodes are discarded, future schemas are accepted, and the writer starts unconditionally. Its shutdown flush can replace the original history with defaults or a downgraded snapshot.

Acceptance criteria, before other functionality changes:

1. `storage.New` returns an explicit error and no usable store/writer if directory creation, history reading/decoding, schema validation or required migration backup fails. A genuinely absent history remains a valid first run.
2. Validate the entire snapshot before applying it. Reject malformed/non-object/null JSON and negative/future/invalid schema versions. Continue loading supported legacy schemas 0–2 and current schema 3.
3. Preserve original history bytes on every load failure and repeated restart. Never automatically reset, rename, quarantine or replace the history. Stop writer flushes if an explicit later reload fails too.
4. Preserve existing legacy backup names; never replace an existing backup. Check backup write/sync/close errors before allowing persistence.
5. Propagate storage errors through engine composition before discovery, messaging or HTTP start. Use safe startup error codes and the existing Electron error presentation with actionable recovery instructions, without logging history contents.
6. Test malformed/future/unreadable/absent/current/legacy histories, failed backups, writer gating, restarts, explicit recovery, and production startup/error presentation using temporary data only.
7. Run focused and full Go checks, Electron startup/desktop checks and existing repository verification. Record unrelated baseline failures separately.

Implementation order: checked loader/constructor and writer gate → startup propagation → regression tests → documented offline recovery and verification → progress update. No schema change or destructive migration. Complexity: medium; principal risk is missing an unchecked constructor caller. Compile/test all callers and preserve existing migration fixtures.

## Next security slice — proposal only, approval required

After F37 verification, present an F02/F05/F07 trust-policy proposal. Production currently learns first keys automatically (TOFU); existing explicit-pairing code is not the normal workflow. Do not switch this policy in F37.

Proposed next batch: agree on explicit first-contact approval and fingerprint comparison in existing Privacy/Device privacy UI, treatment of existing pins, and mixed-version behavior before implementation. Preserve history, stable identities and current TLS transport. Keep unapproved/legacy devices readable as contacts/history without silently granting sensitive operations. Never add a plaintext fallback or label groups E2EE. A separate reviewed design is needed for group key lifecycle.

Approval must settle whether existing TOFU pins require re-verification, which operations pending devices may perform, and how mixed-version offices upgrade. Acceptance tests will cover unknown/rejected/blocked/revoked devices, restart, key changes, concurrent requests, reconnect, migration and compatibility. This document authorizes no trust-model changes.
