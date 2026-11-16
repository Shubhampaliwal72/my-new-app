# S03 / F03 — approved durable clear-chat design

Status: **All four foundations and the fixed-scope prepare/commit amendment were explicitly approved by the owner on 2026-11-16.** The subsequent "yes do it" authorizes implementing that amendment. Current source implements only S03; see [implementation and verification](s03-durable-clear-results.md). The draft below is retained as design history: wherever it describes application-time clearing or an approval still pending, the [scope amendment](s03-clear-scope-preflight.md) and implementation record supersede it. Transport verification commit is `597dc13`; implementation remains uncommitted. No push, release or installed-profile access occurred.

## 1. Scope and verified starting point

Complete the remaining F03 application-control replay boundary for direct **Clear for both devices**, coordinated with X04. Preserve TLS 1.3, S02 pairing, original device identities, offline operation, JSON persistence, existing confirmation dialog and ordinary message/file/group behavior. Do not implement S04, shared individual-message deletion, a general offline event system or a new cryptographic primitive.

Inspected paths:

- `backend-go/internal/app/messages.go::ClearMessages`: asks the sender to queue a clear, then clears locally. Queue acceptance is not proof of remote completion.
- `backend-go/internal/messaging/accept.go::acceptMessage/deliverClear`: clear controls are transient, excluded from chat/outbox rows and retried in their peer lane for the existing 30-second window. They currently do not survive a process restart.
- `backend-go/internal/transport/receive.go`: verifies the TLS sender/recipient/version before clear dispatch; duplicate suppression uses `clear:<authenticated-key>:<request-id>`.
- `backend-go/internal/messaging/dedup.go`: the 1,000-entry default duplicate ring is in memory. There is no persisted clear revision.
- `backend-go/internal/storage/history.go::ClearMessages`: deletes conversation messages/local edits and publishes, with a deferred save rather than a checked atomic clear/action commit.
- `backend-go/internal/storage/{persistence,load,local_edits,group_management}.go`: checked temporary-file write/sync/close/rename, failed-load guard, explicit schema checks and existing serialized commit patterns can be reused. These patterns alone do not make concurrent clear mutation/rollback safe.
- `frontend/src/features/messaging/{ClearChatDialog,useMessageActions}.tsx/ts`: defaults to local-only confirmation; the current caller clears its view after the HTTP request. Keep the design and distinguish pending remote work from a confirmed result.

## 2. Recommended protocol boundary

Introduce **`lymora-control/1`**, a dedicated paired TLS-1.3 ALPN for this bounded control exchange. Reuse current certificate pinning, connection guards, bounded admission and encrypted readiness checks. It is not an unauthenticated listener or HTTP API on the LAN.

Keep ordinary `lymora-data/4`, pairing `lymora-pair/2`, discovery `lymora-discovery/1`, trust format 2 and ordinary message envelope 3. Explicitly refuse `CLEAR_CHAT` on the data ALPN in the new implementation, so sending an old-format clear cannot bypass the new ledger. Other data frames keep their existing behavior. The dedicated control parser accepts only the versioned clear request and its bounded acknowledgement; it cannot dispatch text, files or group commands.

New and S02-only PCs may still exchange ordinary paired messages/files. **Clear for both requires the update on both PCs.** A new sender must never retry a rejected control through `lymora-data/4` or an old clear frame. Show an update-required result when the control ALPN is unsupported. An old sender's old-format clear is refused by the new receiver; an already shipped old UI may still report its old queue-only status, which this patch cannot correct remotely.

Proposed request (exact field lengths/types must be validated; illustrative public IDs below are not deployable values):

```text
version = 1
kind = "clear-conversation"
requestId = 32 lowercase hex characters from crypto/rand (128 bits)
senderDeviceId / recipientDeviceId = the existing exact cryptographic device IDs
pairingId = current shared 64-hex S02 comparison/session ID
sequence = canonical decimal string for an unsigned 64-bit integer, starting at 1
```

Use the existing bounded security-control framing (maximum 16 KiB), strict required fields, no unknown fields/trailing JSON, and bounded deadlines. A canonical decimal string avoids JavaScript precision loss. No wall-clock timestamp authorizes an action. No arbitrary conversation alias supplied on the wire chooses what to clear: the existing approved key-to-conversation link does.

TLS authenticates the request. Do not add a redundant custom encryption/signature scheme. Derive a SHA256 semantic digest from a fixed canonical encoding of all fields, including kind, version, identities, pairing ID, request ID and sequence; it detects conflicting reuse and is not described as a standalone authenticator.

The bounded acknowledgement echoes version, request ID, pairing ID, sequence and semantic digest, with outcome `applied` or `already-applied`. The sender checks every field and the authenticated peer/current approval before persisting `peerConfirmed`. A typed conflict/stale/storage/version error is not a successful ACK. Do not reuse the generic data-channel `OK` as proof of a durable clear.

## 3. Durable ordering and idempotency

Store one incoming and one outgoing record per remote installation key, each scoped to the local identity and current pairing generation. Maintain records inside the same versioned history snapshot as the cleared chat. Do not put them in `Messages`, search, the ordinary outbox or the in-memory duplicate ring.

An incoming record contains the accepted high-water sequence and the latest request ID/digest. An outgoing record contains the reserved sequence, latest request ID/digest, original recipient/pairing binding and delivery state. The local profile's identity is checked before admitting loaded records; wrong-owner or malformed state must fail closed.

Receiver rules, after paired-key/current-generation verification:

| Request | Decision |
|---|---|
| Sequence greater than the saved high-water mark | Atomically clear the linked conversation and persist this sequence/ID/digest; acknowledge only after commit succeeds |
| Sequence equals high-water and ID/digest match | Return `already-applied`; do not clear anything again |
| Sequence equals high-water but ID/digest differ | Reject conflict; preserve history and ledger |
| Sequence below high-water | Reject stale; do not claim an old operation was applied if its outcome is no longer retained |
| Wrong/old pairing generation, sender/recipient, blocked key or unsupported version | Reject before mutation |

Gaps are permitted: a reserved sender sequence can be lost before network enqueue. A later larger sequence supersedes all lower ones; out-of-order older clears must never clear newly arrived content. Different sender directions are independent. The same peer's requests use the existing single delivery lane. Both directions can clear their own linked conversation without sharing or resetting each other's counters.

Records do not expire or disappear on ring eviction, local clear or normal cleanup. Retain one active row per approved remote key, bounded by the existing 4,096-contact policy; reaching a state limit rejects a new control without deleting old replay protection. Reject counter overflow; never wrap to zero. This avoids an indefinitely growing per-request ledger without relying on TTL-based forgetting.

On explicit re-pair, the new random shared pairing ID defines a new sequence namespace. Reject the old pairing ID against current trust before looking up/initializing its row. Replace an old-generation row only for the currently approved generation; never carry an old pending clear to a new generation/key, or reset counters merely because a device moved to another IP. Block/unblock of the same approval retains its replay state. Manual restoration of an older whole-profile snapshot can roll back local evidence; it is not prevented by JSON counters. Recovery guidance must require re-pairing before remote destructive actions after such a restore.

## 4. Sender admission and honest UI results

Keep local-only as the default. For both-device scope, reuse the existing confirmation UI and add a bounded status message, not another messaging dashboard.

- Generate one request ID per confirmation. Read an opaque/current outgoing revision with the dialog state; include that expected revision with the local authenticated clear request. Atomically reserve the next sequence, pin the current recipient/pairing, clear the local copy and persist the operation before any network write. No durable reservation means no enqueue and no success response.
- A local HTTP retry with the same expected revision/request ID must return its recorded outcome without allocating a new clear. If a newer operation superseded it, reject the stale expected revision. Do not silently refresh the revision and re-execute an old browser request. This also handles competing windows/double clicks without an unlimited HTTP request-ID archive.
- Use the existing authenticated loopback endpoint, extending its response with request ID, `localCleared`, `peerConfirmed` and operation state. Return a pending result (HTTP 202) while delivery is only queued; the UI must say **"Cleared on this device. Waiting for the other device."** It may show confirmed completion only after a valid control acknowledgement. Publish status through the existing local event bus, scoped to the conversation/request; no additional WebSocket connection.
- At most one pending clear per outgoing peer/generation. Existing 30-second live retries reuse the exact immutable request/sequence. Never allocate another sequence on a transport retry. If a response is lost, a receiver's `already-applied` response safely completes it without clearing later messages.
- On timeout, unsupported peer or uncertain disconnect, retain an honest `not-confirmed` state; do not claim the remote copy was kept or erased. Reopening the dialog can explicitly retry the same operation when it is still the latest current-generation operation. A new destructive operation requires fresh confirmation.
- On restart, pause an unfinished destructive operation for review; do not automatically clear the peer after a delayed application restart. On a changed key/pairing generation, refuse retry and require a new explicit confirmation. Do not add these commands to the generic message retry UI/outbox.

The two PCs do not commit simultaneously. A crash/network loss may leave one side cleared and the other unconfirmed. Report that state; do not promise rollback or distributed atomicity. A first valid clear affects the peer's content at its application point, not a snapshot of messages at the sender's earlier click. Durable duplicate prevention does not prevent a newly authorized clear by an intended recipient.

## 5. Atomic persistence and data preservation

Propose **history schema 4** with required, validated control-state metadata. Keep `messengerdb.json`, original identities, trust format 2, attachments, history IDs, local deletion records, groups and schedules. No SQLite migration. Schema 4 must reject missing/malformed control state, zero/noncanonical/overflowing counters, invalid fingerprints/IDs, inconsistent outcome records, unknown control versions and owner mismatch; it must not replace these with empty maps.

Before migrating an existing supported schema 0–3 file, validate it completely and preserve its exact bytes in **`messengerdb.json.before-durable-clear-v4.bak`** using exclusive creation, regular-file checks and checked write/sync/close. A conflicting/unreadable backup stops initialization. Complete a checked schema-4 snapshot before enabling control traffic. No backup is overwritten, no old controls are reconstructed or automatically resent, and no installed profile is migrated during development/tests. Existing failed-load writer guards remain mandatory.

The current schema-3 reader rejects future schema 4 after F37, so a build retaining that guard must stop rather than discard the replay state. This is a **same-profile rollback restriction**, even though ordinary inter-PC data transport stays compatible. Pre-F37 executables may lack that protection; new code cannot enforce safe behavior in an intentionally launched older executable. Do not run those builds against an upgraded profile. Recovery must preserve both history and security directories. A missing history with retained paired trust must not silently initialize empty replay state; stop the affected profile's initialization before starting a writer or LAN service and offer copy-preserving recovery. A genuinely new profile without retained trust can initialize empty state. An intentional restore of an older supported snapshot requires the explicit recovery/re-pair procedure above; do not advertise protection against deliberate profile rollback by the OS user.

The current pattern "mutate memory, flush, restore on error" is insufficient if concurrent writers can observe or modify the temporary state. The implementation must stage a candidate snapshot and serialize relevant direct-history reads/mutations using the existing local-action/flush locks and internal non-recursive helpers. Publish the new in-memory clear and its event only after the file commit succeeds. Concurrent arrivals must serialize before or after that commit; a failure must never discard an arrival, expose a transient clear, or restore an obsolete whole-store copy. Unrelated conversation/group state must be preserved.

Keep the existing temp-file sync/checked close/atomic replacement primitive, with a snapshot encoder that accepts the staged history/control delta. Document lock order and exercise it under concurrent receive, update, local edit, clear, save and shutdown. Do not call a flush routine that tries to re-acquire locks already held. Storage failure returns a non-success control result, no clear event and no delivery ACK. Existing filesystem/power-loss limits remain; this is not a claim of universal crash durability across hardware/filesystems.

## 6. Planned implementation locations

All paths below are planned, not modified production files in this checkpoint:

| Area | Existing modules to reuse/extend |
|---|---|
| Types and validation | `backend-go/internal/domain/{message,control}.go`; small new durable-clear types |
| Paired control admission | `backend-go/internal/security/{identity,tls,manager}.go`; a focused control-channel helper |
| Network request/ACK | `backend-go/internal/transport/{receive,secure,send}.go`; separate bounded control transport |
| Sender lifecycle | `backend-go/internal/messaging/{accept,receive,service}.go`; a focused clear-command service, not conversation rows |
| State/transaction/migration | `backend-go/internal/storage/{store,load,persistence,history,local_edits}.go`; focused durable-clear storage module and snapshot helper |
| Application/local API | `backend-go/internal/app/{messages,service}.go`, the existing HTTP messages handler and composition wiring |
| UI/API/events | Existing `ClearChatDialog`, `useMessageActions`, `messengerApi` implementation/types and existing event subscription; preserve theme and focus behavior |
| Verification/docs | Security/production composition/storage/frontend/renderer regressions; recovery, compatibility, manual plan and progress docs |

Production Go files must stay within existing architecture boundaries and the 300-line limit. Avoid exposing key seeds, raw profile contents or unnecessary control identifiers in logs/diagnostic exports. All future development tests use temporary fixtures; actual packaged/physical validation remains a separate manual gate.

## 7. Acceptance tests before asking to commit

1. Reproduce the current cross-restart/cache-eviction replay gap with disposable paired fixtures; add a regression that fails on the old code and passes on the approved implementation.
2. Correct current-key clear commits once; ordinary messages/files/groups still work; controls never become chat/search rows.
3. Duplicate after disconnect, lost ACK, restart, more than 1,000 other control IDs and normal cleanup cannot clear newer messages.
4. Lower sequence, same-sequence conflicting payload/ID, malformed/overflow counter, wrong identity/version/kind/epoch and spoofed conversation aliases cannot mutate state.
5. Simultaneous outgoing clears use independent directions. Reordered same-direction controls accept the newer revision and reject the older one. New local API attempts require the expected revision; stale HTTP retries never allocate another operation.
6. Unpaired/blocked/replaced keys and stale-generation pending operations remain denied. Same-key IP changes and ordinary restart preserve counters.
7. Sender crashes before reservation, after reservation/before enqueue, after remote commit/before ACK, and before recording ACK: no sequence reuse and no automatic destructive replay after restart.
8. Atomic receiver failure tests cover backup conflict, unreadable/future/invalid history, write/sync/close/rename failures, concurrent message arrival/local edits and restart recovery; original files and uncommitted UI state are preserved. Fault injection does not stand in for actual power-loss testing.
9. New control with old peer fails without fallback; old-format clear to new peer fails without deletion. Ordinary paired data still works between these versions. Schema-3 executable rejects upgraded schema-4 fixtures without changing bytes.
10. Default local-only UI remains; pending/confirmed/not-confirmed/paused/update-required copy is truthful, keyboard/focus/reduced-motion behavior remains, rapid clicks and request retry are safe.
11. Run Go tests/vet/build, frontend lint/type/tests/build, Electron and renderer/security checks, installer/version checks relevant to affected paths. Report the existing D01 versioning fixture failure independently; do not change the actual application version to satisfy it. Physical-PC/packaged rollout remains explicitly unverified until performed.

## 8. Owner decisions requested

Approve these concrete choices together, or identify changes:

1. **Dedicated paired `lymora-control/1`, no legacy-clear fallback.** Both PCs need the update for both-device clear; ordinary paired data transport remains on its current ALPN.
2. **Persistent per-key/per-pairing sequence high-water state**, exact duplicate re-ACK, stale/conflicting rejection, revision-checked local requests and paused unfinished destructive work after restart.
3. **Copy-preserving history schema 4**, checked migration backup, stricter missing-history recovery with retained trust, and rollback refusal in builds retaining F37's future-schema guard. Private identity and trust format remain unchanged; pre-F37 executables must not be used on upgraded profiles.
4. **Honest asynchronous UI results:** local clear plus pending peer result, confirmed only after durable peer ACK, explicit review/retry for uncertainty. No promise of simultaneous two-PC deletion.

After approval: implement **this S03 clear-control slice only**, run the acceptance checks, update progress, then ask whether to commit or proceed. Do not implement S04 automatically.
