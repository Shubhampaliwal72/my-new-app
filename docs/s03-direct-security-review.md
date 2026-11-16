# S03 / F03 — authenticated direct-message and file security review

Date: 2026-11-16. S02 was committed locally as `a5decfe` before this work. The owner authorized starting S03. This checkpoint adds verification, not a new encryption system, trust policy, runtime UI or migration. **F03 remains PARTIAL** until the application-control replay boundary below has an approved resolution. No S04 work, push or release is authorized by this checkpoint.

## Existing production implementation preserved

| Requirement | Source evidence | Fresh or retained verification |
|---|---|---|
| TLS 1.3, no plaintext downgrade | `internal/security/tls.go::tlsConfig/Accept`, `internal/transport/secure.go`; production `cmd/messenger/security.go` injects the manager | Existing plaintext/TLS-1.2 rejection and secure production composition tests, rerun in the full Go suite |
| Device-key possession and human-approved first contact | Ed25519 certificate verification in `identity.go::certificateKey`; S02 mutual transcript approval and exact key pins | S02 pairing/adversarial tests rerun; new admission matrix rejects no certificate, no ALPN, legacy and ambiguous ALPN |
| Sender/recipient/version binding | `manager.go::CheckIncoming` precedes all application dispatch in `transport/receive.go`; authenticated fields have `json:"-"` tags | New real transport tests refuse forged sender, wrong recipient and missing/old/future versions; forged JSON-only authenticated fields and display/address aliases cannot redirect conversation ownership |
| TLS confidentiality/integrity/replay | Go `crypto/tls`, exactly TLS 1.3, session tickets disabled | Existing raw-byte confidentiality test rerun; new below-TLS record mutation and same/new-session ciphertext replay tests actively reject injected records, without relying on a timeout |
| Retained-key reconnection and revocation | Approved contacts reload from trust version 2; guarded sockets recheck saved approval | New test reloads both managers with the same original identities/trust files, establishes a fresh TLS-1.3 session without pairing again, retains conversation binding and refuses frames after revocation |
| Changed identities and queued-recipient continuity | `manager.go::Bind/BindRetry/CheckBound`, pinned TLS verification and `routing.go` | Existing key-replacement, misleading-route and production reset/pair/explicit-retry tests rerun |
| Streamed file integrity | `transport/attachments.go`, `storage/attachments.go`; SHA256 and exact declared byte count before delivery ACK | Existing production successful transfers rerun; new real receiver tests reject changed checksum/truncated bytes, wait for actual storage completion and verify no downloadable attachment/history/temp residue; a subsequent valid transfer succeeds |
| Retry idempotence while history/tombstones retained | `storage/messages.go::InsertMemory`, local deletion records and strict conversation scope | New production duplicate re-ACK cannot replace original text; new persistence reload test proves ID/tombstone isolation between conversations and rejects retained duplicates after restart |
| Remote clear authorization and current cache | `transport/receive.go::CLEAR_CHAT`, `messaging/dedup.go` | New real transport test proves clear scope follows the TLS actor despite spoofed aliases, and an immediate duplicate does not erase later messages |

Paths above are beneath `backend-go/`. Tests use generated identities, temporary directories and loopback sockets only. Manager/store reload tests are not actual packaged process upgrade/restart evidence.

## Remaining gap: application-control replay after restart or eviction

This boundary follows directly from inspected production source:

- `transport/receive.go` accepts `CLEAR_CHAT` only after current TLS sender/recipient/version verification. It keys duplicate suppression by `clear:<authenticated-device-id>:<request-id>` and invokes `ClearMessages` only on the first live-cache observation.
- `messaging/dedup.go::NewDeduplicator/MarkSeen` creates an in-memory ring; `config/timings.go` sets its default capacity to 1,000. Entries disappear with receiver restart or ring eviction. They are not part of persisted history.
- `storage/history.go::ClearMessages` removes current chat content without persisting the clear request ID or an authenticated action revision. Retained message-ID/tombstone dedup does not establish a durable clear-action ledger.

Consequently the source does **not** guarantee that an already-approved endpoint resubmitting a previously valid clear action after cache loss cannot clear later content. The new test certifies only the live-cache behavior; it does not simulate and claim to fix the cross-restart defect. This is distinct from a network attacker replaying ciphertext: the new TLS tests reject that attack. It also does not imply that unpaired devices can clear chats, or that an intended recipient can be prevented from issuing a fresh authorized request.

Normal message retry dedup also depends on retained history/tombstones. Clearing a chat removes ordinary stored message IDs; it is not a permanent replay archive. No universal exactly-once or permanent anti-replay claim is made. Receipts are conversation-scoped monotonic status changes; typing remains transient. New shared destructive events must not inherit the live-cache pattern as a durable authorization mechanism.

## Proposed next S03 slice — requires approval before implementation

Keep the existing TLS/pairing implementation and complete durable destructive-control authorization, coordinated with the mandatory X04 clear-chat review:

1. Specify a versioned authenticated control envelope and a per-device/conversation durable ordering/idempotency model. Define legitimate retries, simultaneous operations, out-of-order delivery, key reset/re-pair and restart semantics. A bounded cache or expiring ledger alone must not silently re-admit evicted stale destructive requests.
2. Persist the accepted action/revision and its history mutation atomically using existing JSON persistence. Reject on persistence failure and preserve originals/backups. Review whether a new schema is needed and obtain explicit approval for the migration; do not append unchecked fields that old readers silently discard.
3. Gate mixed-version behavior explicitly. Refuse unsupported destructive controls with actionable feedback; do not introduce plaintext or implicit trust fallback. Review any necessary ALPN/envelope bump and coordinated-upgrade impact before coding.
4. Preserve the existing confirmation UI, identity pins, block decisions, local history semantics and offline operation. Never process an old clear request against a replacement device's conversation by rebinding it silently.
5. Acceptance tests: authenticated correct-conversation clear; immediate and post-restart/post-eviction duplicate; later messages preserved on replay; payload/ID conflicts; simultaneous/reordered controls; persistence failure and recovery; changed/blocked keys; version mismatch; original data survives failed initialization.

This is a design scope, not approval of its security/storage decisions. Present concrete wire/state/migration choices before implementing them. S04 group security stays queued after this F03 gap is resolved or explicitly deferred by the owner.

## Verification and limits

- `go vet ./...` and `go build ./...`: PASS.
- `go test -p 1 ./... -count=1 -timeout=180s`: PASS all packages, including existing history-safety, key-recovery, protected direct/group/file and integration regressions.
- Six new TLS/admission/file/storage tests passed three consecutive runs. The subsequently added live-clear-scope test passed three runs separately. The full suite ran before that last test addition; its package subsequently compiled and passed with the added test.
- Seven new top-level tests, four new test files. No production dependency, protocol, executable, installer or application version changed in S03. Development artifacts already built for S02 remain current because this slice changes only tests/docs.
- Frontend, renderer, Electron-native and installer checks from S02 are retained evidence, not claimed as rerun for unchanged production/UI code. The existing versioning fixture mismatch (17/18, expects 1.0.0 versus actual 1.0.1) remains D01 work.
- `CGO_ENABLED=0`; race detector not run. No physical-PC, actual packaged upgrade/reinstall, VPN/firewall, large-office scale or independent cryptographic audit is claimed. No installed user profile was opened or changed. History and attachments remain unencrypted at rest.

**Next decision:** commit this S03 verification checkpoint and approve the concrete durable-control design work, or explicitly defer the gap. F03 is not promoted to implemented merely because transport tests pass.
