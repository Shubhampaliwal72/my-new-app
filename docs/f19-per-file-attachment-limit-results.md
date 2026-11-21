# F19 — per-file and aggregate attachment limits

**Status: Implemented at the automated source/fixture boundary.** The local policy now provides a configurable per-file cap and an aggregate limit for saved attachment payload bytes. Both default to `0` (unlimited), preserving existing behavior. Existing attachments are never changed or removed by setting either limit.

## Behavior

- Settings → General → Attachment storage exposes an integer MiB limit from 0 through 1 TiB. The help text explains the unlimited value, scope, and that existing attachments remain unchanged.
- The limit is persisted separately in `attachment-policy.json`, not in the message-history schema. Writes use a same-directory temporary file, flush, and atomic replacement. Invalid or future policy data causes storage initialization to fail closed while preserving its bytes and before the history writer starts.
- Local uploads and ordinary inbound files check the complete file size before bytes are accepted. The inbound whole-file handler refuses an over-limit offer before sending `READY`.
- Resumable incoming transfers check before creating a new transfer record and again when opening a saved receive checkpoint. A policy change is refused while file jobs are active.
- Unknown-size streamed writers apply the cap cumulatively as bytes are admitted. HTTP reports configured-limit refusals as 413.
- Zero preserves current unlimited-by-file-size behavior; this feature does not impose an arbitrary default or restore a former fixed file-size cap.
- Settings also exposes an optional aggregate saved-attachment limit. It counts opaque-ID payload files, including attachments no longer referenced by current messages; metadata sidecars and resumable partials are excluded. Resumable partials continue to use their separate persistent transfer budget.
- Aggregate admission accounts for saved bytes plus concurrent prepared writes. Capacity is reserved before accepting a known-size operation and committed as soon as the final payload path is published, including when later metadata publication fails. Usage is scanned on startup when the quota is enabled and when policy is changed. If recognized attachment paths are unreadable or non-regular, existing files remain untouched and new writes fail closed until usage can be reviewed.
- Lowering the aggregate limit below current usage is allowed but prevents new files until usage fits; it never deletes or silently cleans anything. An older policy sidecar (v1) loads as unlimited aggregate storage. Saving the new limit writes policy schema v2; older application builds reject that future schema on startup rather than silently ignoring the aggregate limit. Do not downgrade the app after enabling this policy; retain a backup of the profile before upgrades as usual.

## Safety and limits

The aggregate limit counts saved payload bytes, not every byte in the profile: message history, policy files, metadata, temporary workspaces, and resumable partials are outside it. Existing disk free-space admission remains a separate check and is not an OS reservation. If a quota is lowered under current usage, existing files remain available; uploads and receives that would exceed the cap are refused. These settings are local-only and do not alter LAN protocol fields, identities, trust, message history, or update behavior.

## Verification

- Storage tests cover exact-limit acceptance, over-quota refusal, concurrent quota reservation, persistence/restart accounting, lowering below usage without deletion, legacy v1 defaults, uncertain usage fail-closed behavior, refusal to change policy during active jobs, per-file checks, cumulative rejection for unknown-size streams, and preservation/fail-closed startup for unsupported policy data.
- HTTP tests cover local-token authentication, per-file and aggregate updates, invalid values, preservation of the aggregate setting when older renderers omit it, and conflict during an active job.
- Transport regression verifies an over-limit incoming file is rejected before `READY` and the resource job closes without publishing a message.
- PASS: full Go `go test ./...`, targeted storage/HTTP tests after the added legacy-policy regression, `go vet ./...`, and `go build ./...`; frontend lint and test typecheck; 106/106 frontend tests; composer suite; frontend production build; and `git diff --check`.
- The frontend build retains the existing advisory for a JavaScript chunk slightly above 500 kB. No renderer launch or physical two-device test was performed for this change.

No installed profile, real user history, identity, trust record, or real attachment was used by these tests. Packaged Windows upgrade/downgrade behavior, real low-disk and power-loss scenarios, physical multi-device transfer qualification, and independent review remain outstanding. F06 still tracks broader resource-abuse and physical qualification work; this F19 status does not claim those broader items are complete.
