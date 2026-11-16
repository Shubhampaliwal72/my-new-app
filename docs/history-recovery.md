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
| Unsupported history schema | Use the compatible application version that created the file. Current storage supports legacy schema 0–2 and schema 3. Never change the version number in the JSON or open it in an older unsafe build to force a downgrade. If that version is unavailable, preserve the file and seek a reviewed converter. |
| File access/read error | After making the closed-app copy, check that the history path is a regular file and readable by the same Windows user. Close any program holding it exclusively; resolve antivirus/permissions/volume errors with the administrator. Do not disable protection or alter the file merely to bypass startup. Restart after access is restored. |
| Invalid/truncated JSON | Keep the damaged original in the preserved folder. Select a known-good, compatible backup from the **same installation**; inspect and validate a copy first. Do not use a blank JSON object or remove the history file to make the app start. |
| Required migration backup failed | Resolve write access/free space or an unusable existing `.bak` path after preserving the folder. Existing backups are never replaced. Preserve any partial backup separately before an operator removes that obstruction; do not delete the original history. |

For an intentional restore, with the app still closed and the original safely copied, place the chosen compatible snapshot at `data/messengerdb.json`. Retain the backup source and preserved original. Restore matching attachment files if needed; history JSON does not contain attachment contents. Preserve the existing identity/trust files unless a separate reviewed recovery explicitly requires otherwise. Restart and verify direct chats, groups, pending sends, schedules and attachments. Restoring an older snapshot can lose newer entries or reinstate pending work; review that snapshot before reconnecting to peers.

Existing backups may include:

- `messengerdb.json.before-feature-expansion.bak` (pre-schema-2 snapshot).
- `messengerdb.json.before-local-actions.bak` (pre-schema-3 snapshot).
- `messengerdb.json.before-security-v1.bak` (one-time pre-security copy).

These are dated by the migration event, not continuous backups. They may be old, incomplete or unavailable; their names alone do not prove that restoration is safe. If no valid backup exists, stop and preserve the evidence for manual recovery. This patch cannot reconstruct data overwritten by an earlier version or guarantee recovery after disk/power failure.

## Developer behavior and verification

`storage.New` now returns `(*Store, error)`. Failed initialization returns a nil store and starts no writer. `LoadFromDisk` validates before changing in-memory state; a later explicit load failure also blocks debounced, direct and shutdown flushes. A successful explicit reload of a compatible file clears that guard. Reload is a startup/idle-store operation, not a live import API. Migration backups check errors and never replace previous backups.

The engine propagates initialization failure before constructing the WebSocket hub/discovery or starting LAN/HTTP services. Go reports `HISTORY_UNREADABLE` or `HISTORY_SCHEMA_UNSUPPORTED`; Electron presents preservation/recovery guidance using its existing error flow. These local child-startup codes do not change the LAN protocol or trust model. `backupBeforeSecurity` still makes its existing one-time copy; it never authorizes overwriting a failed history load.

Regression fixtures use only `t.TempDir()` and explicitly assigned child `DATA_DIR`s. The Windows sharing-violation test uses an exclusive handle on its own fixture, not user ACL changes. See `feature-progress.md` for commands, results and verification limits.
