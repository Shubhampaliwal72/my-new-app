# Next task: S06 / F06 — local interfaces and attachments

**2026-11-18 checkpoint:** the owner approved this plan and committing S05. S05 is committed locally as `137ab7a`; the selected S06 batch is implemented/tested, uncommitted. See [S06 results](s06-attachment-protection-results.md) for exact behavior and broader F06 limits. The proposal below is retained as the pre-implementation plan; its old waiting gate is historical. S07 is not authorized by this plan.

Prepared 2026-11-18 after S05. **Proposal only; not implemented.** Follow the owner's task-by-task checkpoint before starting this feature. Preserve current offline architecture, TLS/pairing, history, file protocol and large-file support. Do not restore the obsolete 25 MiB cap.

## Reused evidence and concrete remaining gaps

- `backend-go/internal/httpapi/local_access.go` checks loopback hosts, origins and the per-launch bearer token; Electron's `localAccess.ts`/IPC validation and the native local-access suite already exist. S05 re-verification passed. Extend failure coverage where gaps are reproduced; do not rebuild those guards.
- `domain/attachment.go::Validate` bounds identifiers/name/type/hash metadata and rejects negative sizes. It has no total disk/resource budget.
- `internal/storage/attachments.go::SaveAttachment` streams to owned temporary files, checks SHA-256, syncs and cleans up its temporary paths on normal failure. Aggregate quotas, concurrent reservations, post-crash orphan handling and comprehensive disk-exhaustion behavior are not established.
- `internal/httpapi/folders.go::uploadFolder` bounds paths to 4096 bytes and rejects traversal/duplicate paths. `seen` and file count can grow without an application bound; path depth and total temporary ZIP bytes have no application quota. Entries are streamed and never extracted here; preserve that behavior.
- `internal/transport/attachments.go` authenticates the existing channel, validates offers, checks group authorization, uses readiness/acknowledgements and streaming deadlines. A deadline alone does not reserve disk or bound aggregate incoming work.

## Proposed ordered implementation

1. **Folder input bounds and cleanup first.** One reusable policy at frontend review and authoritative Go ingestion, counting actual entries/path segments. Proposed starting defaults for review: 10,000 files per folder, 32 path segments, with clear errors and boundary tests. Validate cancellation, malformed multipart, duplicate/case-colliding paths and interrupted ZIP writes. Never delete final attachments or unrelated temporary files.
2. **Disk/admission budget.** Define a shared per-volume reservation owner for incoming attachments and temporary folder archives. Measure actual available disk on Windows, include simultaneous work, reject safely before allocation, and release only the operation's reservation on cancellation/error. Proposed starting values for review: four concurrent file jobs globally, one incoming job per paired device, 256 MiB free-space reserve. These are proposed product defaults, not existing guarantees or an imposed size cap; test usefulness for current large files before adopting. Disk checks cannot prevent another OS process from consuming space, so handle write failures too.
3. **Failure UI and recovery.** Surface exact limit/storage errors through existing transfer cards and attachment review, preserve queued message identity, and keep checksum/path/paired-recipient checks. A startup orphan policy needs a proof that each file belongs exclusively to an interrupted operation; no generic age-based deletion of users' files. Preserve incomplete/ambiguous evidence when ownership cannot be established.
4. **Regression and documented rollout.** Test direct/group files, zero-byte/large-file fixtures, quota boundaries, concurrent jobs, malformed input, cancellation, full-disk/fault fixtures and restart. Recheck local HTTP/WebSocket/IPC origin/token protections and ordinary messaging. Document physical multi-PC, packaged-upgrade and actual low-disk limitations separately.

## Acceptance and approval boundary

Agree the resource defaults/override policy before changing existing successful-transfer behavior. Implement incrementally within S06 and stop if new protocol/schema changes or destructive cleanup are needed. No new trust policy, MLS, migration, automatic installer update, release or website work. F06 stays PARTIAL until the selected protection slice and its limitations are verified; do not equate one limits patch with comprehensive DoS resistance.
