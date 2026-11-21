# F34 — User backup and restore results

**State: PARTIAL — implementation and automated fixtures complete; packaged Windows and abrupt power-loss qualification remain.** No installed user profile was opened or modified. The latest restart regression tests were committed locally on `dev` in `285a1a7`; no push or release was made.

## Implemented

- A versioned `.lymora` archive is authenticated and encrypted with AES-256-GCM. A random salt and nonce are used; a PBKDF2-HMAC-SHA256 key is derived with 600,000 iterations. Passwords require 12–1,024 Unicode characters. Wrong passwords and authentication failures return a clear failure without applying data.
- The archive contains compatible visible direct/group conversation history, conversation display metadata, and attachment bytes referenced by that history. SHA-256 digests and exact sizes are checked before restore. Archive, attachment and expansion sizes are bounded at 256 MiB.
- Private identity keys, device-trust records, current trust decisions, peer registry, transfer state, clear/delete/edit/reaction/pin ledgers, group signatures, membership/owner state, and group outboxes are not exported. Imported group histories are inert/read-only; they cannot authorize membership or group operations.
- Restore validates and sanitizes the complete archive before mutation, merges records rather than replacing the database, deduplicates exact message IDs, rejects conflicting message IDs, respects local deletions and clear boundaries, and does not import authoritative security state. Current identity/trust/security state is retained.
- Before a non-empty restore, the existing in-memory history snapshot is written as a timestamped pre-restore `.bak`, flushed and read back byte-for-byte. Attachment content is verified and published before the atomic history transaction. On ordinary transaction failure, newly added attachment files are removed; uncertain history replacement does not delete files that may now be referenced.
- Settings provides encrypted export/download and explicit restore/merge controls. The password is never stored by the application. The local backend endpoint is bounded and Electron gives it a longer request deadline for archive work.

## Automated verification

The F34 storage/API tests cover encrypted round trip, wrong password, corrupt ciphertext, unsupported format/schema, attachment integrity and restoration, duplicate restore, conflicting direct records, injected history-commit failure, exact pre-restore copy verification and opening that copy through a fresh Store. The fixtures verify identity, trust bytes and clear-operation authority are unchanged on success and rejected/failing restore paths. A PBKDF2 known-answer vector is included.

Latest checks:

- `go test ./... -count=1 -timeout=240s` — passed after splitting files to comply with the architecture limit; storage, HTTP API, integration, security and all other Go packages passed.
- `go vet ./...` — passed.
- `npm run lint` in `frontend` — passed.
- `npm run build` in `electron` — passed.
- `npm run test:frontend` — 103 tests passed.
- `npm run test:desktop` — 29 passed, 1 unrelated timing-sensitive event-loop test failed both under concurrent load and on an isolated rerun (`step3a.test.cjs`: 226.68 ms observed against its 200 ms bound). No F34 assertion failed; the Electron TypeScript build passed.
- `git diff --check` — passed after the final changes.

## Abrupt process-exit recovery follow-up

Added `TestUserBackupRecoversAcrossAbruptRestoreBoundaries` using separate subprocesses and disposable profiles. One child exits at the history `rename` boundary after attachment publication: restart retains the exact original history and pre-restore copy, leaves the verified attachment available, and a retry safely completes the merge. A second child exits immediately after atomic history replacement: restart loads the merged history, preserves the pre-restore copy and identity/trust fixture bytes, and repeating restore is idempotent. The hook intentionally calls `os.Exit`; it does not exercise a physical power cut or filesystem cache loss.

PASS: focused abrupt-boundary subprocess test; full Go `./... -count=1 -timeout=240s`; `go vet ./...`; and `go build ./...`. No production code or UI changed. The test profiles and encrypted archive are temporary fixtures. Existing F34 frontend/Electron results above were not rerun for this storage-test-only change.

## Limits and remaining verification

Automated tests now cover abrupt process exit immediately before and after the history replacement boundary, as well as injected history-writer failure. They do not simulate an actual power loss or storage-device cache loss. Windows package lifecycle, large archive memory use, and recovery after physical power interruption remain unqualified. The 256 MiB cap may be too small for some large histories. A backup password is user-managed and cannot be recovered. Restored group transcripts are read-only because this archive does not carry signed membership authority. No claim is made that archive encryption protects a weak password from offline guessing beyond the selected KDF cost.

Before F34 can be called fully complete, run packaged Windows export/restore with representative archives, abrupt termination at attachment publication and history replacement boundaries, and verify recovery on restart without touching installed user data.
