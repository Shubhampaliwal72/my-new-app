# F20 / N02 resumable transfers — implementation results

Updated 2026-11-21. **Status: PARTIAL.** This is an uncommitted implementation checkpoint on local `dev`; no push, merge, installer, release, or installed-profile operation occurred. The approved design is in [f20-resumable-transfers-design.md](f20-resumable-transfers-design.md), with acceptance scope in [f20-resumable-transfers-verification-plan.md](f20-resumable-transfers-verification-plan.md).

## Implemented

- Added schema-9 transfer ledger migration with exact-byte schema-8 backup, validation, restart recovery to interrupted state, and regression coverage. Invalid history/checkpoints are not silently replaced; partial transfer bytes are retained for review.
- Added immutable transfer descriptors binding the transfer, message occurrence, attachment digest, participant identities, pairing generation, and direct conversation or signed group revision/recipient.
- Added bounded `lymora-file/2` authenticated TLS transfer framing, 1 MiB chunk boundaries, per-chunk digests, durable prefix checkpoints, restart prefix rehashing, source-file revalidation, and explicit delivery acknowledgment. Existing V1 inbound/queued flows remain available; resumable failures do not silently fall back.
- Added per-participant monotonic pause/resume/cancel controls, durable local intent and remote confirmation state, idempotent completed-transfer receipts, and conversation-scoped local API/UI controls. UI labels distinguish confirmed bytes and remote control status.
- Added direct and per-recipient group bindings, signed group-scope validation while receiving, and pairing-generation revalidation at each durable receive checkpoint and before sender chunks.
- Added caps for active/retained records and byte budget accounting, plus protected local APIs and frontend controls to configure the retained-byte budget and explicitly discard a cancelled incoming partial after confirmation.
- Added an ownership marker and recovery for a verified final data-file rename interrupted before metadata-sidecar creation. Completed incoming transfers remove only their fully validated staging bytes/checkpoint after history commit; lost final acknowledgments are handled through the durable completed receipt.
- Finalization rejects late pause/cancel controls instead of letting them change an already-running publication outcome.

## Remaining before F20 can be marked complete

- The design's explicit “Send from beginning” choice for older paired clients is not surfaced in the new UI. Resumable failures do not downgrade; already-existing legacy sends remain handled by V1.
- Group history insertion and transfer completion are separate existing persistence operations. Retries are idempotent and success is not acknowledged until both are observed, but cancellation racing the group-history insertion has not had a dedicated concurrent stress test.
- Physical two-PC interruption/restart, real power-loss, packaged mixed-version upgrade, race-detector and independent security review were not run. Automated fault tests simulate filesystem failures/restarts, not hardware power removal.

## Verification performed

All tests used disposable fixtures/test directories. No installed profile, identity, real key, trust record, or user history was opened or migrated.

| Check | Result |
|---|---|
| Focused Go packages: storage, transport, messaging, HTTP API, command composition | PASS after final changes, `-count=1 -timeout=240s` |
| Full backend `go test ./...` | PASS after final changes, `-count=1 -timeout=240s` |
| `go vet ./...` and `go build ./...` | PASS after final changes |
| Frontend lint/type checks | PASS after final UI additions |
| Frontend tests | PASS, 102/102 after final UI additions |
| Composer tests | PASS |
| Frontend production build | PASS after final UI additions |
| Electron renderer smoke | PASS, `errors:[]`, after final UI additions |
| Local-access smoke | PASS |
| Electron desktop tests | PASS, isolated 30/30; one earlier concurrent run had timing-sensitive failures under resource contention |
| `git diff --check` | PASS; Git reports benign LF-to-CRLF normalization warnings |

All listed automated checks were rerun after the final code changes. Renderer smoke uses the production renderer/preload with a test host and loopback fixtures; it does not exercise a production Go process or physical LAN.

## Changed areas

Go domain/protocol/security/storage/transport/messaging/API wiring and tests; `frontend/src/features/messaging/FileDropZone.tsx` and `inboundTransfers.ts`; and `docs/feature-progress.md` plus the F20 design/verification/results documents. `feature-audit.md`, deployment settings, existing website code, and desktop release version were not changed.

F20 remains **PARTIAL** until older-peer “Send from beginning” is surfaced and the remaining physical/concurrent qualification is completed. The target rollup moves from **9 implemented / 19 partial / 9 missing** to **9 implemented / 20 partial / 8 missing**; the baseline audit itself is unchanged.
