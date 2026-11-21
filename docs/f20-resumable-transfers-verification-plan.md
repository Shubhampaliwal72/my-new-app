# F20 verification and acceptance plan

2026-11-20. These are acceptance criteria, not claims that resume has been implemented. Use isolated `t.TempDir()` profiles, disposable paired identities, loopback peers and explicit test data directories only.

## Required automated tests after implementation

| Area | Scenarios | Required result |
|---|---|---|
| Basic transport | Empty, one-byte, exact-chunk, final-short-chunk, >25 MiB, folder ZIP, direct and group | Exact size/hash; correct conversation; one delivered message; bounded memory |
| Disconnect | Before OPEN, mid-header, mid-chunk, after file sync, before/after checkpoint ACK, lost final ACK | Resume only from a verified durable prefix; lost ACK does not duplicate history |
| Network savings | Interrupt after several committed chunks, reconnect and count binary payload bytes | Second attempt sends remaining bytes rather than the complete original; assert actual byte counters |
| Restart | Restart sender, receiver, both, and reopen test profiles without original in-memory reservations | Matching descriptor recovered; Interrupted state until explicit Resume; no source re-upload required if retained source exists |
| Framing | Unknown version/kind, malformed/oversized header, invalid/overflow decimal offset, oversized chunk, overlap/gap, conflicting duplicate | No uncontrolled allocation, no offset advancement, no publication |
| Identity | Unpaired/revoked/blocked/replaced key, pairing-generation change, same IP/name with another key | No bytes/offset disclosure or attachment access; no silent rebind or fallback |
| Groups | Wrong recipient, invalid owner signature, invitation not accepted, stale revision, member removal during stream, partial recipient completion | Per-recipient progress, exact signed scope; removed/changed membership blocks subsequent data and final history insertion |
| Controls | Duplicate/replayed/out-of-order pause/resume/cancel; simultaneous participants; pause versus chunk; cancel versus final commit | Monotonic operation state; sender cannot clear receiver pause; terminal cancellation never revived |
| Clear/delete | Clear or shared withdrawal during receive, lost ACK then message removal, reused public message ID | Old transfer cannot resurrect removed history or replace a new occurrence |
| Data corruption | Changed source, mutated prefix, wrong chunk hash, bad final hash, short partial, extra uncheckpointed tail | No false checkpoint/delivery; preserve ambiguous bytes for recovery |
| Disk/resources | Low space, failed volume probe, concurrent jobs, restart accounting, retained-count/quota/terminal-capacity bounds | Admission before READY; no overbooking or silent metadata eviction; clear UI guidance |
| Path/cleanup | Traversal metadata, symlink/reparse path, unknown orphan, existing collision, shared attachment ID | Opaque paths only; no unrelated file deletion/replacement; owned cleanup survives crash |
| Publication | Crash/fault around file sync, manifest replace, publication intent, data rename, sidecar publish, history commit and final ACK | Idempotent recovery; exact bytes or preserved recovery error; DELIVERED only after verified publication/history |
| Migration | Schema 8 exact-byte backup, conflicting/unreadable backup, malformed/future schema, failed replace, old reader | Preserve source; no destructive writer after failure; old reader refuses schema 9 |
| Lifecycle | Stop while transfer active, block during stream, repeated restart, connection exhaustion | Workers/connections close; active budgets released; long file does not monopolize pairing handshake slots |
| Compatibility | Updated/updated, updated/old, explicit V1 selection, text-only peer, network failure during negotiation | No raw bytes to unsupported peers; no automatic insecure/version fallback; ordinary text/files still work |
| UI | Actual direct/group pause/resume/cancel, reopen conversation, restart, status refresh, keyboard, light/dark | Scope-correct actions, no stuck buttons, no claim of confirmed remote cancel/delivery without ACK |

Fault hooks must surround real writes and replacement boundaries. Add subprocess stop/reopen tests; these simulate abrupt exit, not physical power removal. A full test run should include current pin/reaction/edit/delete/clear and file-folder regressions.

## Commands for the implementation stage

From `backend-go`: `go test ./... -count=1 -timeout=180s`, focused verbose F20 tests, `go vet ./...`, and `go build ./...`. Use a supported race-detector toolchain if available and report unavailable CGO/compiler prerequisites explicitly.

From the repository: `npm.cmd run lint`, `npm.cmd run typecheck:frontend-tests`, `npm.cmd run test:frontend`, `npm.cmd run test:composer`, `npm.cmd run build:frontend`, `npm.cmd run test:desktop`, `npm.cmd run test:electron-renderer`, and `npm.cmd run test:local-access`. Add a focused F20 renderer scenario using isolated fixtures. Run existing artifact/installer checks if packaging files change; never claim an old artifact contains the new code. End with `git diff --check`.

## Physical checks still required

On disposable Windows profiles on two real PCs: transfer a large deterministic file/folder, disconnect LAN mid-stream, restart each app, resume and verify hashes and actual remaining bytes; pause on each side and verify the other side cannot override it; cancel before/after final receipt; remove/block a peer mid-transfer; test sleep/wake and low-disk behavior; repeat with a third group member and a compatible older client. Test packaged upgrades with copied fixtures, not installed real histories. Record OS/build, file size, byte counts, elapsed time and exact outcomes.

No physical, packaged, power-loss, race-detector, performance or F20 functionality result is claimed by the design checkpoint.

## Executed baseline verification, 2026-11-20

Command from `backend-go`:

```powershell
go test ./internal/storage ./internal/transport ./internal/integration ./cmd/messenger -run 'Test(File|Attachment|RawFile|Inbound|CompletedInbound|CancellingIncoming|AuthenticatedFile|UnknownFile|TextOnlyPeer|SecureMessagingFiles|InteractiveRetryWindow|RestartPreserves|ConcurrentFileBudget|NativeAvailableSpace)' -count=1 -v -timeout=180s
```

PASS: 18 top-level existing tests (plus their subtests), across storage (6), transport (3), integration (5), and command composition (4). This covers reservations/admission, low space/owned cleanup, no-overwrite failures, restart/orphan preservation, progress/cancel boundaries, large-file streaming, secure file checksum/truncation, protected pairing/revocation, unknown-version refusal, and retry-window behavior. Fixtures used temporary profiles and loopback endpoints. Go required access to its normal build cache; no installed profile was used.

PASS: `git diff --check`; all 56 local Markdown references across the current progress and F20 documents resolve. Only three documentation files changed. No runtime source changed, so the previously recorded F15 full Go/frontend/Electron checks are not represented as rerun here. F20-specific acceptance cases above remain unimplemented/unrun.
