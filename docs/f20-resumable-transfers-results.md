# F20 / N02 resumable transfers — implementation results

Updated 2026-11-21. **Status: PARTIAL.** The original implementation and follow-up checkpoints are recorded below; the latest group-race regression was included in local `dev` commit `285a1a7`. No push, merge, installer, release, or installed-profile operation occurred. The approved design is in [f20-resumable-transfers-design.md](f20-resumable-transfers-design.md), with acceptance scope in [f20-resumable-transfers-verification-plan.md](f20-resumable-transfers-verification-plan.md).

## Implemented

- Added schema-9 transfer ledger migration with exact-byte schema-8 backup, validation, restart recovery to interrupted state, and regression coverage. Invalid history/checkpoints are not silently replaced; partial transfer bytes are retained for review.
- Added immutable transfer descriptors binding the transfer, message occurrence, attachment digest, participant identities, pairing generation, and direct conversation or signed group revision/recipient.
- Added bounded `lymora-file/2` authenticated TLS transfer framing, 1 MiB chunk boundaries, per-chunk digests, durable prefix checkpoints, restart prefix rehashing, source-file revalidation, and explicit delivery acknowledgment. Existing V1 inbound/queued flows remain available; resumable failures do not silently fall back.
- Added per-participant monotonic pause/resume/cancel controls, durable local intent and remote confirmation state, idempotent completed-transfer receipts, and conversation-scoped local API/UI controls. UI labels distinguish confirmed bytes and remote control status.
- Added direct and per-recipient group bindings, signed group-scope validation while receiving, and pairing-generation revalidation at each durable receive checkpoint and before sender chunks.
- Added caps for active/retained records and byte budget accounting, plus protected local APIs and frontend controls to configure the retained-byte budget and explicitly discard a cancelled incoming partial after confirmation.
- Added an ownership marker and recovery for a verified final data-file rename interrupted before metadata-sidecar creation. Completed incoming transfers remove only their fully validated staging bytes/checkpoint after history commit; lost final acknowledgments are handled through the durable completed receipt.
- Finalization rejects late pause/cancel controls instead of letting them change an already-running publication outcome.
- Added an explicit “Send from beginning” option when TLS specifically reports that a peer does not negotiate the resumable-file ALPN. Generic network, certificate, or pairing errors do not enable it. The choice is durably stored per transfer, scoped to the original conversation/clear epoch, and offered only at zero receiver-confirmed bytes. Direct and per-recipient group transfers retain their authenticated V1 whole-file offer path; there is no automatic downgrade. Whole-file retries remain visibly distinct from resumable transfers.
- Active whole-file sends cannot be reported paused or cancelled because V1 has no resumable control stream. A failed whole-file send can be explicitly retried from byte zero; the UI does not claim byte-level resume.

## Remaining before F20 can be marked complete

- Automated tests now cover the explicit compatibility choice, zero-progress restriction, mode persistence across restart, rejection after confirmed progress, and no compatibility offer for generic TLS failures. Storage tests also race cancellation against publication and verify that concurrent transfers from distinct peers retain isolated checkpoints.
- Group history insertion and transfer completion remain separate existing persistence operations. A dedicated cancellation/publication stress regression now verifies the serialized publication gate before group insertion and final completion.
- Physical two-PC interruption/restart, real power-loss, packaged mixed-version upgrade, Go race-detector and independent security review were not run. Automated fault tests simulate filesystem failures/restarts, not hardware power removal. The Go race detector is unavailable in this environment because `CGO_ENABLED=0` and no C compiler is installed.

## Verification performed

All tests used disposable fixtures/test directories. No installed profile, identity, real key, trust record, or user history was opened or migrated.

| Check | Result |
|---|---|
| Focused Go packages: storage, transport, messaging, HTTP API, command composition | PASS after final changes, `-count=1 -timeout=240s` |
| Full backend `go test ./...` | PASS after final changes, `-count=1 -timeout=240s` |
| `go vet ./...` and `go build ./...` | PASS after final changes |
| Frontend lint/type checks | PASS after final UI additions |
| Frontend tests | PASS, 103/103 after final UI additions |
| Composer tests | PASS |
| Frontend production build | PASS after final UI additions |
| Electron renderer smoke | NOT VERIFIED in final follow-up: Electron failed before local page load (`ERR_FAILED`, GPU process exit `-1073741515`) |
| Local-access smoke | NOT VERIFIED in final follow-up: Electron failed before local page load (`ERR_FAILED`, GPU process exit `-1073741515`) |
| Electron desktop tests | PASS, isolated 30/30; one earlier concurrent run had timing-sensitive failures under resource contention |
| `git diff --check` | PASS; Git reports benign LF-to-CRLF normalization warnings |

Previous listed checks were rerun after the original resumable implementation. In the 2026-11-21 follow-up, full Go tests/vet/build passed, the focused compatibility/concurrency storage tests passed 20 repeated runs, frontend lint/typecheck and **103/103 tests** passed, and the production frontend build, composer tests, and Electron desktop tests (**30/30**) passed. Both Electron renderer and local-access smoke attempts failed before loading their local test page (`ERR_FAILED`, Electron GPU process exit `-1073741515`); this is an environment limitation, so those two checks are not recorded as passing for this follow-up. The renderer smoke would not exercise a production Go process or physical LAN even when it launches.

## Changed areas

Go domain/protocol/security/storage/transport/messaging/API wiring and tests; `frontend/src/features/messaging/FileDropZone.tsx` and `inboundTransfers.ts`; and `docs/feature-progress.md` plus the F20 design/verification/results documents. `feature-audit.md`, deployment settings, existing website code, and desktop release version were not changed.

F20 remains **PARTIAL**. The explicit older-peer "Send from beginning" choice is implemented and covered by automated tests. Remaining work is physical two-PC interruption/restart, packaged mixed-version upgrade, real power-loss behavior, race-detector qualification where a compiler is available, and independent security review. The target rollup moves from **9 implemented / 19 partial / 9 missing** to **9 implemented / 20 partial / 8 missing**; the baseline audit itself is unchanged.

## Group publication/cancellation race follow-up

2026-11-21: added `TestGroupTransferCancelRaceDoesNotInsertAfterCancellation` in `backend-go/internal/storage/transfer_ledger_test.go`. Across 100 disposable group-transfer fixtures, it races the durable `publishing` transition against an authenticated participant's cancel control and alternates the launch ordering to guarantee both durable winners are covered. If cancellation wins, the transfer remains terminal and no group history message is inserted. If publication wins, the late cancel is reported as `already-publishing`; the bound group message is inserted and `CompleteGroupTransfer` marks the transfer completed. This exercises the production ordering contract without changing protocol or persistence behavior.

PASS: focused storage race tests; full Go `./...`; `go vet ./...`; `go build ./...`. The frontend is unchanged and was not rerun. The Go race detector, actual two-PC interruption, packaged mixed-version upgrade, physical power-loss behavior, and independent security review remain outstanding. Changes were committed locally on `dev` in `285a1a7`; no push, merge, installer, release, or installed-profile operation occurred.

## Abrupt process-exit checkpoint recovery

Added `TestTransferCheckpointRecoversAfterAbruptProcessExit`. A child test process creates a disposable receive transfer, durably checkpoints a prefix, then calls `os.Exit` without closing the transfer session or persistence writer. A fresh Store reopens the same temporary profile, changes the active transfer to Interrupted, refuses implicit resume, verifies the retained prefix digest, and explicitly resumes the remaining bytes. This is an abrupt process-exit regression; it does not simulate power loss or certify filesystem/controller cache behavior.

PASS: focused subprocess test; full Go `./... -count=1 -timeout=240s`; `go vet ./...`; `go build ./...`. No production logic or frontend code changed. F20 remains PARTIAL pending physical two-PC interruption/restart, packaged mixed-version testing, actual power-loss qualification, race-detector availability, and independent review. Test uses `t.TempDir()` only; no installed profile or user data was accessed.
