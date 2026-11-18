# Recovering history without resetting Lymora

F37 changes startup to stop if existing history is unreadable, invalid or from an unsupported schema. It does not repair, clear, quarantine or replace that file. No persistence writer, messaging listener or scheduler is started after failed storage initialization.

## Before doing anything

1. Close Lymora, including its tray/background service. Do not run an older unpatched backend against the affected data: earlier versions can overwrite invalid or future-schema history even on shutdown.
2. Locate the **actual profile used by that installation**. Electron passes `app.getPath('userData')/data` to Go as `DATA_DIR`. For the normal Lymora LAN Windows profile this is usually `%APPDATA%\Lymora LAN\data`; development/test/custom profiles can differ. Confirm the installation/profile and its launch log rather than creating or replacing files at a guessed path.
3. Copy the entire user-data folder to a separate, clearly dated location **while the app is closed**. Preserve `data/messengerdb.json` exactly, its `.bak` files, attachments, `data/trust-v1.json`, identity files and preferences. Keep the original copy untouched. Identity protection is bound to the existing OS/account; copying files does not establish portable identity recovery.

These are operator instructions, not automatic app actions. No recovery was performed on any installed profile during implementation or testing.

## Choose the matching recovery

| Error | Safe next action |
|---|---|
| Unsupported history schema | Use the compatible application version that created the file. Current development storage supports legacy schema 0-4 and schema 5. Never change the version number in the JSON or open it in an older unsafe build to force a downgrade. If that version is unavailable, preserve the file and seek a reviewed converter. |
| File access/read error | After making the closed-app copy, check that the history path is a regular file and readable by the same Windows user. Close any program holding it exclusively; resolve antivirus/permissions/volume errors with the administrator. Do not disable protection or alter the file merely to bypass startup. Restart after access is restored. |
| Invalid/truncated JSON | Keep the damaged original in the preserved folder. Select a known-good, compatible backup from the **same installation**; inspect and validate a copy first. Do not use a blank JSON object or remove the history file to make the app start. |
| Required migration backup failed | Resolve write access/free space or an unusable existing `.bak` path after preserving the folder. Existing backups are never replaced. Preserve any partial backup separately before an operator removes that obstruction; do not delete the original history. |
| Missing history beside retained trust | Do not create an empty history or delete trust to bypass the guard. Preserve the entire profile and restore the matching current history with its clear ledger, or obtain a reviewed recovery plan. |
| Clear state/owner mismatch or ambiguous replacement | Close the app and preserve the complete profile. Do not hand-edit identities, instance IDs, scopes or sequence records. Validate the retained snapshot with a compatible build. An uncertain post-replacement barrier blocks later writes until restart/review; lack of an acknowledgement does not prove deletion did not occur. |

For a restore of the matching current snapshot, with the app still closed and the original safely copied, place the reviewed compatible snapshot at `data/messengerdb.json`. Retain the backup source and preserved original. Restore matching attachment files if needed; history JSON does not contain attachment contents. Preserve existing identity/trust files. Verify direct chats, groups, pending sends, schedules and attachments using an isolated copy first.

**An older snapshot can roll back clear-operation ordering and restore pending work or already-cleared messages.** Do not automatically restore a migration backup or reconnect such a restore to existing paired peers. Obtain a separate copy-preserving recovery plan, validate history/ledger consistency and explicitly establish fresh pairing generations with affected peers before remote clear resumes. Keep the same private identity unless a separately approved recovery requires otherwise. This patch does not perform recovery or protect against deliberate whole-profile rollback by the OS user.

Existing backups may include:

- `messengerdb.json.before-feature-expansion.bak` (pre-schema-2 snapshot).
- `messengerdb.json.before-local-actions.bak` (pre-schema-3 snapshot).
- `messengerdb.json.before-security-v1.bak` (one-time pre-security copy).
- `messengerdb.json.before-durable-clear-v4.bak` (exact-byte pre-schema-4 snapshot, not a current replay-ledger backup).

These are dated by the migration event, not continuous backups. They may be old, incomplete or unavailable; their names alone do not prove that restoration is safe. If no valid backup exists, stop and preserve the evidence for manual recovery. This patch cannot reconstruct data overwritten by an earlier version or guarantee recovery after disk/power failure.

## Developer behavior and verification

`storage.New` now returns `(*Store, error)`. Failed initialization returns a nil store and starts no writer. `LoadFromDisk` validates before changing in-memory state; a later explicit load failure also blocks debounced, direct and shutdown flushes. A successful explicit reload of a compatible file clears that guard. Reload is a startup/idle-store operation, not a live import API. Migration backups check errors and never replace previous backups.

The engine propagates initialization failure before constructing the WebSocket hub/discovery or starting LAN/HTTP services. Go reports `HISTORY_UNREADABLE` or `HISTORY_SCHEMA_UNSUPPORTED`; Electron presents preservation/recovery guidance using its existing error flow. These local child-startup codes do not change the LAN protocol or trust model. `backupBeforeSecurity` still makes its existing one-time copy; it never authorizes overwriting a failed history load.

Regression fixtures use only `t.TempDir()` and explicitly assigned child `DATA_DIR`s. The Windows sharing-violation test uses an exclusive handle on its own fixture, not user ACL changes. See `feature-progress.md` for commands, results and verification limits.

## Schema-4 Clear Chat safety

Supported older histories migrate only after full decode, validated instance allocation and an exact-byte backup whose write/sync/close succeeds. A conflicting backup fails initialization. The new snapshot must commit before the writer/control service starts. Valid v4 reloads retain manifests, message instances and applied outcomes; unfinished outbound work becomes Not Confirmed and is not automatically resent.

Clear writes candidate history and ledger together. Write/sync/close/pre-replacement failure leaves original bytes and live history unchanged. If a final durability barrier fails after replacement, further writes are blocked so stale memory cannot overwrite the possibly committed ledger. Windows uses a checked same-volume write-through replacement; injected failures, actual sharing failure and abrupt process exit are covered, not physical power removal. See [S03 results](s03-durable-clear-results.md).

## M02 shared-edit recovery

Schema 5 preserves original text/provenance, shared revisions, fixed recipient intents, confirmation state and occurrence invalidations in the same checked snapshot. The exclusive exact-byte backup is `messengerdb.json.before-shared-edits-v5.bak`. It must exactly match the pre-migration bytes if it already exists; a conflict/unreadable path stops initialization. This migration backup is not a current clear/edit high-water or pending-work snapshot. Malformed shared state, missing/invalid signed evidence and future schemas start no writer. Preserve the full closed-app profile and both files for review; never delete a ledger, change schema/revision values or restore an old backup merely to resume editing.

Uncertain replacement reports no successful edit; after reopening a validated copy, an exact retry may be already-applied. Older schema-4 clients refuse schema 5. An older full-profile restore can restore old pending edits/counters as well as clear state: do not reconnect automatically or assume anti-rollback protection. Preserve matching private corrections, attachments, identity/trust and settings. No installed profile was used by M02 verification.
