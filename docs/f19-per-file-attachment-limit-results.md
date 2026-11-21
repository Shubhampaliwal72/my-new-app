# F19 — optional per-file attachment limit

**Status: PARTIAL.** This slice adds a user-configurable per-file limit; it is not a total attachment-storage quota. The default remains `0` (no app-level per-file cap), and the existing free-space reserve/admission checks still apply. Existing saved attachments are never changed or removed.

## Behavior

- Settings → General → Attachment storage exposes an integer MiB limit from 0 through 1 TiB. The help text explains the unlimited value, scope, and that existing attachments remain unchanged.
- The limit is persisted separately in `attachment-policy.json`, not in the message-history schema. Writes use a same-directory temporary file, flush, and atomic replacement. Invalid or future policy data causes storage initialization to fail closed while preserving its bytes and before the history writer starts.
- Local uploads and ordinary inbound files check the complete file size before bytes are accepted. The inbound whole-file handler refuses an over-limit offer before sending `READY`.
- Resumable incoming transfers check before creating a new transfer record and again when opening a saved receive checkpoint. A policy change is refused while file jobs are active.
- Unknown-size streamed writers apply the cap cumulatively as bytes are admitted. HTTP reports configured-limit refusals as 413.
- Zero preserves current unlimited-by-file-size behavior; this feature does not impose an arbitrary default or restore a former fixed file-size cap.

## Safety and limits

This is a **per-file** setting, not a retained-storage quota. It does not calculate a lifetime or aggregate byte cap, clean unreferenced files, or change physical free-space admission. Resumable checkpoint retention continues to use its separate transfer budget. A cap can prevent an incoming transfer larger than the current value from resuming until the user raises or removes the cap. The setting is local-only and does not alter LAN protocol fields, identities, trust, message history, or update behavior.

## Verification

- Storage tests cover exact-limit acceptance, over-limit rejection for known sizes, cumulative rejection for unknown-size streams, persistence across restart, refusal to change the limit during an active job, and preservation/fail-closed startup for unsupported policy data.
- HTTP tests cover local-token authentication, valid update, invalid values, and conflict during an active job.
- Transport regression verifies an over-limit incoming file is rejected before `READY` and the resource job closes without publishing a message.
- PASS: full Go `go test ./...`, `go vet ./...`, and `go build ./...`; frontend lint and test typecheck; 105/105 frontend tests; composer suite; frontend production build; and `git diff --check`.
- The frontend build retains the existing advisory for a JavaScript chunk slightly above 500 kB. No renderer launch or physical two-device test was performed for this change.

No installed profile, real user history, identity, trust record, or real attachment was used by these tests. F19 remains PARTIAL pending a deliberate total-retention policy, broader physical/packaged qualification, and independent review; this change does not claim those gaps are solved.
