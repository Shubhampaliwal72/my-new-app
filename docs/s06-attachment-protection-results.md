# S06 / F06 — local interfaces and attachment resource protection

Date: 2026-11-18. Owner approved committing S05 and proceeding with the [S06 plan](s06-attachment-protection-plan.md). S05 is committed locally on `dev` as `137ab7a225fa05ec99f731dd7ce8748377feead6`; nothing pushed or merged. This S06 implementation is uncommitted.

**Selected S06 protection batch implemented and automated verification complete. F06 remains PARTIAL overall:** broad resource/abuse assurance, physical/packaged/low-disk qualification and safe user-driven orphan management remain. Do not claim comprehensive DoS resistance from these bounds. No other feature is implemented by this task.

## Existing behavior preserved and approved policy

Preserved offline operation, installation identities, explicit pairing/current-key checks, authenticated TLS, signed group membership, JSON history schema 4, file envelopes/ALPN/ACK formats, direct/group queue IDs, streamed binary transfers, checksums, local-origin/token/IPC protections, downloads, safe raster previews and existing UI tokens/themes. No new dependencies, server/cloud features, SQLite migration, release version, installer, installed profile or website change.

The approved defaults now bound **file ingestion**, not ordinary text/typing/control traffic:

- 10,000 files per folder and per frontend review/enumeration batch; maximum 32 path segments. Native directory enumeration separately bounds directory visits to 10,000 across the selection, so huge empty trees and several folders cannot bypass the memory budget.
- Four active ingestion/preparation jobs per store; one incoming job per authenticated remote device. Existing outbound connection/outbox machinery remains; this is not a claim that only four network sockets exist.
- A 256 MiB available-disk reserve plus outstanding future writes on the actual attachment volume. Known files reserve their byte count and 4 KiB publication metadata overhead before receiver READY. Unknown-size ZIP/multipart writes check/reserve each output block; written bytes leave the future-demand counter because the OS free-space query accounts for disk consumption.
- Temporary ZIPs and compatibility multipart files now share the attachment volume/budget instead of unbounded OS-temp spooling. Copying a prepared archive into final attachment storage also requires space for the second copy. There is no restored 25 MiB cap or arbitrary fixed maximum file size.

These are process-local admission/accounting rules, not an OS storage reservation, persistent retention quota or a guarantee against another process filling the disk. I/O failures remain errors. Neither a compromised endpoint nor deliberate OS-user file replacement is made safe by these changes.

## Exact changed files and implementation

| Files | Purpose |
|---|---|
| `backend-go/internal/domain/file_policy.go` | Authoritative count/depth/job/disk defaults, relative-path validation, resource errors, owned-job interface and cancellation-aware reader. No service/global state. |
| `backend-go/app-config.json`, `frontend/src/features/messaging/filePolicy.ts` | Advisory frontend count/depth policy alongside the existing shared app name. A Go contract test enforces equality with backend defaults; the Go receiver is authoritative. No runtime policy endpoint or bypass switch. |
| `backend-go/internal/storage/file_resources.go`, `file_space_windows.go`, `file_space_unix.go`, `file_space_other.go`, `store.go` | Per-store mutex-protected admission/future-byte accounting, exact incoming identity key, reserve-before-write, owned temporary workspace, idempotent release. Windows uses caller-available 64-bit free space and actual mount path; lazy system procedures are cached per store, with small normal path buffers. Native query errors fail closed. Unsupported platforms refuse disk admission; Linux/macOS source adapters do not establish product support. Test-only space/fault injection follows existing Options patterns. |
| `backend-go/internal/storage/attachments.go` | Reuse a prepared job through the existing reader interface; reserve local uploads too. Stream/hash through the guarded writer, clean owned incomplete files, serialize publication and refuse replacing an existing incomplete/unreadable data/metadata pair. Existing complete identical content remains idempotent. |
| `backend-go/internal/app/file_resources.go`, `attachments.go` | Reuse the store job via an interface; check request cancellation before storage/queueing. Preserve the old internal UploadAttachment entry point for callers; HTTP passes its context explicitly. A last-byte cancellation can leave a fully stored unqueued file, which is preserved for later reviewed storage management. |
| `backend-go/internal/httpapi/file_resources.go`, `attachments.go`, `folders.go` | Enforce bounds while parsing actual multipart parts; relative paths, case-colliding duplicates and malformed inputs rejected. Stream single-file compatibility forms through owned budgeted storage, rejecting extra file parts instead of spooling them silently. Reply 413 for folder limits, 429/Retry-After for busy ingestion, 507 for known disk/resource refusals. Failures do not enqueue a message. |
| `backend-go/internal/transport/attachments.go` | After existing sender/recipient/group authentication, acquire the authenticated device slot and reserve declared size before READY. Refusal sends no READY/file bytes; no new wire status or downgrade. Sender receives honest storage/busy/pairing retry guidance on early close, not a fabricated precise remote diagnosis. Receiver diagnostics retain the specific failure. |
| `frontend/src/features/messaging/fileQueue.ts`, `FileDropZone.tsx`, `frontend/src/services/fileTransfer.ts` | Early path/count/duplicate/size checks, bounded aggregate folder walking/review, cancelable enumeration, stale callback isolation, validation before XHR construction. Existing review/notification/progress/retry UI remains; failures keep the item and operation ID, and actual retry waits for user action. Add Stop reading using existing button styles. No redesign/CSS animation changes. |
| `backend-go/internal/domain/file_policy_test.go`, `internal/storage/file_resources_test.go`, `internal/httpapi/file_resources_test.go`, `cmd/messenger/file_resources_test.go` | Policy contract/boundaries, concurrent reservations, native Windows query, size growth, 8 GiB logical reservation, malformed/count/depth/duplicate forms, cancellation, disk/write/publish faults, original-file preservation, owned cleanup/restart and real paired TLS admission/recovery. |
| `frontend/tests/file-protection.test.ts`, `file-protection-smoke.cjs`, `electron-smoke.cjs` | Four new unit-test groups; dedicated production-renderer scope `LYMORA_S06_ONLY=1` verifies limits/cancellation/late callbacks, disk refusal/retry ID and both themes. Negative XHR status is a renderer fixture; real HTTP 429/507 and authenticated rejection are exercised in Go. Existing full renderer tests still use actual fixture HTTP uploads. |
| Progress, plan, security/threat/manual documents and S07 handoff | Record approval, exact checks, remaining safety limits and the next review. Original feature audit remains unchanged. |

## Verification

Only temporary test profiles/files and loopback fixture peers are used. No installed user's data or actual disk-filling experiment.

| Command/check | Final result |
|---|---|
| `go vet ./...` | PASS |
| `go build ./...` | PASS; later actual current-source Windows backend build also passes |
| `go test ./... -count=1 -timeout=180s` | PASS all packages: storage/identity/pairing, durable clear, groups, local API, production composition and file integrations |
| Focused domain/storage/HTTP/command/integration/architecture tests | PASS; actual 10,000-entry multipart accepted and 10,001st refused; no queued messages/owned temps on negative cases |
| Actual paired TLS fixture | PASS second concurrent receive from the same authenticated device actively refused before READY; forged display/internal JSON fields cannot choose another quota identity; ordinary text still works; truncated connection releases admission; synthetic low disk refuses before READY; subsequent valid transfer acknowledged |
| Existing large-file/group cases | PASS raw 26 MiB complete transfer and ZIP group fan-out/checksums; 8 GiB is a synthetic reservation/metadata check, not a measured physical 8 GiB transfer |
| `npm run lint`, `npm run typecheck:frontend-tests` | PASS |
| `npm run test:frontend` | PASS **85/85** (81 previous + four new test groups, including multiple-folder aggregate bound and canceled native callbacks) |
| `npm run test:composer`, `npm run build:frontend` | PASS |
| `npm run test:desktop` | PASS **30/30** and Electron TypeScript compilation |
| `node --test electron/tests/security.test.cjs` | PASS **8/8** |
| `node scripts/run-security-native.cjs` | PASS explicit OS key-storage assertions on both isolated launches; inspect both PASS outputs rather than trusting the historical harness exit behavior alone |
| `npm run test:local-access` | PASS, `passed:true`; original consent/origin/token/IPC protections unchanged |
| `LYMORA_S06_ONLY=1 npm run test:electron-renderer` | PASS, `errors:[]`; limits, cancellation, new-vs-late read, failure recovery and stable retry IDs |
| `npm run test:electron-renderer` | PASS full ordinary message/file/folder/search/history/settings/reload regressions, `errors:[]` |
| `LYMORA_GROUP_MANAGEMENT_ONLY=1 npm run test:electron-renderer` | PASS, `errors:[]` |
| `LYMORA_S05_ONLY=1 npm run test:electron-renderer` | PASS, `errors:[]`; pairing/header/group identity controls preserved |
| `npm run test:installer` | PASS **3/3** temporary NSIS fixtures, no install |
| `npm run test:build` | PASS **43** existing archived build-014 artifacts and preload/version metadata. This old artifact is not an S06 packaged upgrade. |
| `npm run build:backend`, `npm run stage:backend` | PASS current windows/amd64 backend and ignored development resource stage. Source hash, binary hash and staged binary hash match. No installer was built. |
| `npm run test:versioning` | Existing failure unchanged: **17/18**, fixture `test/versioning.test.cjs:209` supplies 1.0.0 while application remains 1.0.1. Separate D01 work. |
| `git diff --check`, local documentation references | PASS |

The first full vet run caught unkeyed cross-package error literals introduced in this slice; corrected them, without relaxing vet/tests. Final checks pass. No timeout increased. Logs are ignored `.build/s06-*.log`; renderer screenshots are `.codex-backup/frontend-smoke/s06-storage-{dark,light}.png`. Existing Windows cache/renderer permissions are used only to run the isolated verification tools.

## Cleanup, recovery and honest limits

Normal cancellation/failure closes the job and removes only temporary paths it created. It never recursively sweeps a directory, deletes a final attachment, resets history or changes trust. Cleanup can fail if a filesystem/handle refuses removal; retained data must be reviewed, not silently claimed removed. A directory containing an unrelated file remains. Store restart releases process-memory admission; retained interrupted workspaces and incomplete data/metadata pairs are preserved. They still consume real disk and therefore reduce future available space. Do not hand-delete final files or restore old history/clear ledgers to clear a warning.

No automatic orphan deletion is added without a durable ownership/reference proof. A future user-reviewed storage inventory/cleanup is separate F35/R02 work. No application history migration or destructive cleanup was needed. Native Windows disk-query correctness is checked on this machine; actual low-disk volumes, NTFS quotas/mount switches, SMB profiles, hardware power loss, same-user tampering, packaged upgrades, physical multi-PC/firewall/sleep scenarios, race detection and independent review are NOT VERIFIED.

The counters and 60-second existing inactivity deadlines limit exposure, but do not implement comprehensive global socket/HTTP/messaging rate limits, fairness against all malicious paired peers, retention quotas or transfer resume. A slow approved peer can occupy its admitted job; broad rate/fairness and scale qualification remain F06 hardening decisions. Remote exact refusal reasons are not newly transmitted; use local diagnostics/storage checks instead of claiming both sides know the same failure reason.

## Next checkpoint

Running list: F37 defect fixed (broader partial) → S01 verified → S02 implemented → S03 implemented → S04 hardening/research/design complete, production MLS deferred → S05 committed `137ab7a` → **S06 approved protection batch implemented/tested, uncommitted**. F06 remains partial with the limits above; target rollup stays **6 implemented / 22 partial / 9 missing / 0 broken**. Existing-feature baseline stays 12 implemented / 4 partial.

Prepare [S07 compatibility review](s07-compatibility-handoff.md); do not implement it automatically. Request commit/next-task approval. No push, merge, publication or installer release.

## Native API references

Caller-available space (including user quotas), 64-bit values and failure semantics follow [Microsoft GetDiskFreeSpaceExW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-getdiskfreespaceexw). Mount-path/junction resolution follows [Microsoft GetVolumePathNameW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-getvolumepathnamew). These API references do not establish behavior for an untested filesystem or packaged installation.
