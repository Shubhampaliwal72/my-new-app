# M02 / F09 — shared author edits: design for approval

2026-11-18. **Original design proposal retained; subsequently approved and implemented in development source.** See [exact implementation, tests and remaining limits](m02-shared-edit-results.md). The proposal below records the approved scope, not a claim of release or hardware qualification. Owner initially approved committing M01 and preparing this design. M01 is local desktop `dev` commit **`792cc1f906f20adbe81484a21c3159fb0010338e`**. No push, main update, installer, release, website edit or installed-profile access. Do not start M03 or silently change encryption/trust.

## 1. Verified current implementation

| Current source | Evidence and consequence |
|---|---|
| [local editor](../frontend/src/features/messaging/LocalMessageEditor.tsx), [menu](../frontend/src/features/messaging/MessageActions.tsx), [local helpers](../frontend/src/features/messaging/localMessages.ts) | Edit for me is a separate dialog/HTTP operation; display override wins over original text. It does not send a LAN edit. Preserve this feature. |
| [local storage](../backend-go/internal/storage/local_edits.go), [local views](../backend-go/internal/domain/local_message.go) | Only own delivered/read text, no attachments, explicit expected local revision, stored LocalEdits overlay; original body/delivery remains. The local revision is not a shared author revision. |
| [local API](../backend-go/internal/httpapi/local_messages.go), [app facade](../backend-go/internal/app/local_messages.go) | Existing PUT is explicitly local. A shared action must have a distinct request path/service method. Local routes remain inside existing token/origin protection. |
| [direct model](../backend-go/internal/domain/message.go), [group model](../backend-go/internal/domain/group.go) | `editedAt` exists, but no shared author-edit operation/revision/replay model. Direct records carry device IDs; GroupMessage has sender endpoint/name, not immutable per-message author device identity. Current group roster/address cannot prove historical authorship after replacement/rejoin. |
| [receive](../backend-go/internal/messaging/receive.go), [transport](../backend-go/internal/transport/receive.go) | Inbound editedAt is cleared. Ordinary data accepts conversation frames and ACKs after memory insertion, not disk durability. Unknown ordinary message kinds can reach normal storage; do not tunnel EDIT through the existing data fallback. |
| [identity admission](../backend-go/internal/security/manager.go), [TLS](../backend-go/internal/security/tls.go) | Exact paired device keys/TLS 1.3 admit application traffic. Current ALPNs do not include an edit protocol. New edit support must extend the same pinned-key/current-approval guard, not bypass it. |
| [control framing](../backend-go/internal/security/control.go), [clear control](../backend-go/internal/security/clear.go) | Pairing/clear framing is length-prefixed and capped at **16,384 bytes**. A permitted 20,000-character edit can exceed that. Do not raise existing pairing/clear caps globally or reinterpret clear payloads. |
| [instances](../backend-go/internal/storage/clear_state.go), [direct storage](../backend-go/internal/storage/messages.go), [encoding](../backend-go/internal/protocol/tcp.go) | HistoryInstance is receiver-local, and LAN serialization strips it. An edit cannot use that local marker as a shared original ID. Reused message IDs after a clear require an independent occurrence binding. |
| [snapshot](../backend-go/internal/storage/snapshot.go), [transaction](../backend-go/internal/storage/history_transaction.go), [clear apply](../backend-go/internal/storage/clear_transaction.go) | History schema **4**, one JSON snapshot, deep-copy/write-before-live-apply transaction. Every copy/apply/clear/delete path must retain or invalidate new edit state consistently. Adding fields without a version bump lets older writers discard them. |
| [frontend merges](../frontend/src/features/messaging/messages.ts), [group merges](../frontend/src/features/groups/types.ts) | Existing local overlays/tombstones and delivery statuses survive merges. No shared revision comparison; a stale history/socket snapshot could overwrite new author text unless this is explicitly added. |

F09 remains PARTIAL: local editing exists; the following is proposed shared behavior, not a claim of current support. Baseline audit is retained, not repeated.

## 2. Product semantics and authorization

Recommend **author-only text edits** for direct messages and groups. A group creator cannot edit another member's text. No file replacement, caption/attachment edit, forwarded edit, reaction, shared delete or central service. Self Station keeps its existing behavior.

Only an original retained on the author's PC, outgoing, delivered/read, non-deleted, plain text and carrying verified new origin metadata is eligible. For groups, require at least one original remote recipient and delivery of the original to all original recipients before offering shared edit; pending/partial originals remain handled by existing sending/retry and Edit for me. This conservative first version avoids sending an edit to a member that has not received the original or claiming confirmation for an empty audience.

Bind the operation to the original author device key and **exact original recipient keys**. Direct scope is the two device IDs, not IP/name/alias. Group scope includes group ID, original owner's key, original signed membership snapshot, original author/member join generation, message ID and occurrence nonce. Require the author/recipient to remain approved, active members of the current signed group with the same join generations. New members and rejoined/replacement devices do not receive edits for history they were not originally entitled to receive. Left/removed/closed/hidden groups refuse new shared edits. Membership changes pause incompatible pending deliveries; never widen their audience automatically.

For each newly reviewed group edit, freeze the intersection of original recipients and currently eligible members. Show excluded/removed recipients distinctly; they are not counted as updated. Once queued, that revision's manifest cannot silently shrink, grow or retarget to achieve confirmation. A later membership change requires explicit review/new intent; it is not an implicit change to an in-flight operation.

The authenticated socket's device must equal the stored original author and request sender; request recipient must equal the local key. Recheck current pairing generation, target, original existence/type, group scope and expected local revision within commit authorization. Names, renderer-supplied outgoing flags, timestamps and current address lookup never authorize edits. Revocation/reset and edits serialize before/after one another; an already committed change cannot be recalled from another device.

## 3. Exact original identity and compatibility

**Proposed optional original metadata**: `editOrigin: {version: 1, nonce: <128-bit random lowercase hex>}` on newly created ordinary text messages, including the group message carried inside its envelope. Generate once with the existing Go standard-library randomness, preserve across retries and capture the authenticated immutable author/scope on receipt. Store that provenance separately from display text. This is a proposed wire extension and needs approval even though base text semantics stay unchanged.

Use a deterministic SHA-256 fingerprint over a versioned typed encoding of scope, verified author, message ID, origin nonce, original raw body, original timestamp, reply reference and original group membership evidence where applicable. Never hash local display overrides or mutable delivery/read status. This fingerprint checks consistency; **it is not a signature or authentication substitute**. Authentication remains the existing direct paired TLS session. No custom encryption or MLS.

Store the original group's verified signed membership snapshot once per digest/revision and reference it from eligible original metadata. Persist the original actor key from admitted transport, not an IP-derived author later. Group metadata must remain tied to the original audience even if outer routing/membership revisions change. Duplicated base frames cannot replace an existing original's nonce/provenance/body. A base retry rebound to a replacement key keeps existing messaging behavior but must not silently gain new edit authority; inconsistent/rebound provenance remains ineligible for shared editing.

**Historical messages remain readable/replyable and editable locally. Do not synthesize shared edit eligibility from old IDs, timestamps, current roster, local Clear instances or a newly generated nonce.** New-origin metadata absent/unsupported/unverifiable means shared edit is unavailable. This applies to old queued messages and originals received by clients that ignored the extension. A future separate reviewed historical-binding protocol would be required to broaden this safely.

Normal text/data protocol version 3 and `lymora-data/4` may stay unchanged only if mandatory archived-reader/fixture checks demonstrate the optional metadata is ignored harmlessly by supported older clients. This is **a proposed compatibility strategy, not a test result**. Unknown-field behavior is documented by [Go encoding/json](https://pkg.go.dev/encoding/json#Unmarshal); that alone does not certify old Lymora binaries or forwarded/queued paths. If those checks fail, stop and present a coordinated base-wire version design; do not silently ship a different rollout.

## 4. Dedicated edit transport and control model

Propose exactly one new TLS ALPN, **`lymora-edit/1`**, with the existing explicit pairing, key pinning, current-generation guard, TLS 1.3, connection readiness, deadlines and shutdown tracking. Extend the TLS trust check and Accept purpose allowlist explicitly for edits. No raw/plaintext, old data-frame EDIT, clear-channel multiplexing, weak pairing, relayed edit or downgrade fallback. Basic current text/files/groups/clear keep their current protocols.

After normal guarded readiness, use an edit-specific length-prefixed strict JSON frame with a proposed **256 KiB** maximum (including JSON escaping and metadata). Keep existing 16 KiB security/clear framing unchanged. Validate exact case-sensitive known keys, required types, duplicate keys, UTF-8, body non-whitespace/20,000-character constraints, bounded identifiers/depth, version, canonical decimal revision strings and frame length before allocation/dispatch. Reject trailing JSON values inside the frame and unsupported edit versions; process one edit exchange per connection, then close rather than interpreting extra bytes as another operation. Reuse only the bounded framing pattern; do not increase unrelated parsers' limits. Test worst-case escaped text and maximum signed group metadata against the encoded limit before queue acceptance.

Proposed request fields: kind `author-edit`, version 1, immutable operation ID, sender/recipient device IDs, current delivery pairing generation, direct/group scope, original message ID/nonce/fingerprint, author revision, original/current group evidence where needed, and **complete replacement text**. No renderer-provided private key, certificate or signing algorithm. Keep payload hash and immutable operation identity separately from the mutable local retry envelope.

Replies echo request identity/scope/revision/hash and one bounded outcome: `applied`, `already-applied`, `superseded`, `unavailable`, `scope-changed`, `conflict`, `unsupported` or `rejected`. Only applied/already-applied with the exact expected revision/hash and durable receiver result confirms that recipient. A generic handshake error/EOF is **Not confirmed**, not proof of an old build. Cache no unauthenticated discovery capability as permission. ALPN's purpose follows [RFC 7301](https://www.rfc-editor.org/rfc/rfc7301.html); existing Lymora callbacks can return generic TLS failures, so do not infer unsupported from every alert.

## 5. Revisions, concurrent forms and offline delivery

Each original has one author key/writer. The author's backend uses `expectedAuthorRevision` compare-and-swap for editor saves. Store revisions as canonical decimal uint64 strings on new wire/local API views to avoid JavaScript precision loss; refuse exhaustion rather than wrapping. Clock values are display information, not ordering/authorization.

Every revision is a full replacement against the immutable original fingerprint. Persist the new local author overlay and frozen per-recipient delivery intent **before sending or acknowledging local queue acceptance**. Retain the initial original body separately; shared edits never change its fingerprint, IDs, timestamps, quote reference, delivery/read state or attachment metadata.

Receiver rule for an existing eligible original: higher author revision applies atomically; equal revision/equal payload hash is idempotent; equal revision/different hash is conflict; lower revision is superseded and cannot replace newer text. This lets revision 3 arrive before 2 without buffering missing revisions. It assumes one uncompromised author key, not a distributed consensus/CRDT or protection against cloned profiles.

Use a separate durable edit outbox, not the ordinary text/file 30/120-second outbox. Bound each original/recipient to its latest desired full revision and at most one immutable in-flight snapshot. A newer user-authorized revision may explicitly supersede older unsent intent after its durable commit; do not accumulate an unbounded list of obsolete bodies. An obsolete send/ACK cannot mark a newer desired revision confirmed; match current operation/revision/hash before updating results. A timeout/restart/reconnect retries the latest desired snapshot idempotently while current author/scope/generation remains valid. Re-pairing/reset/member changes pause the exact original intent for explicit review; do not use the direct-message replacement-key rebind as edit permission.

Proposed first-version bounds: 64 active original-message edit jobs, at most one active send per paired device, no more than four edit sends concurrently, 256 KiB frame maximum, one latest receive state per retained eligible original and compact invalidation records for cleared/deleted origins. Group jobs contain only the existing maximum 31 remote recipients. Refuse new jobs before altering text if admission/storage is full. Capacity pressure must not evict unacknowledged work or anti-replay state; explicit supersession by a newer author edit is a different recorded operation. No automatic pruning until a retention proof/design is approved; growing tombstones are a documented R02 cost. Use existing lifecycle/cancellation/backoff patterns, but do not claim these bounds solve all malicious-peer rate limits.

If an edit arrives before its original exists, reply unavailable and **do not create or buffer a chat message**. The sender retains an unconfirmed edit; ordinary original delivery/retry remains independently reviewed. A receiver that lost or deleted its original cannot be made whole by an edit alone. After original confirmation loss, an exact retry may be required; never silently re-send an original that might have been intentionally cleared.

## 6. Proposed schema 5 and crash recovery

Recommend one schema bump to **5**, with a versioned shared-edit state in the existing JSON snapshot. Keep messages/groups, clear state/epochs/operations, local overlays/tombstones, trust, settings, schedules and attachments intact. No SQLite/sidecar journal or private-key migration.

Candidate state contains verified origin metadata and signed membership references, latest author/receiver revision/hash/operation identity, fixed recipient manifests/current pairing generation, per-recipient queued/confirmed results and invalidated origin markers. Existing messages migrate with **no shared eligibility**, not guessed authorship. Candidate validation rejects missing/invalid counters, dangling group evidence, mixed original fingerprints, malformed pending payloads and inconsistent cancellation records.

Migration: inspect/validate original schema first; preserve exact bytes exclusively as `messengerdb.json.before-shared-edits-v5.bak`; verify existing backup equality rather than overwriting conflicting evidence; create/validate a complete independent candidate; write/sync/close/replace using the current checked snapshot path; apply live memory only after commit. Failures keep originals/backups and stop initialization/writes. Older schema-4 readers must refuse schema 5 before a writer starts. Migration tests must use actual archived reader code on disposable copies. No installed-profile operation is authorized by this design.

Both author acceptance and receiver applied-ACK require one history transaction containing original/provenance, revision/hash, overlay and outbox/high-water state. Local notifications/UI publication follows commit. ACK loss permits already-applied retry after restart. Pre-replacement failures leave old live/disk state; uncertain post-replacement failures block writes and require reopen/recovery instead of stale rollback or success. Do not promise atomic cross-PC edits or universal power-loss durability from process fixtures alone.

Ordinary message delivery keeps its current memory-ACK contract; M02 must not quietly claim that all original sends are disk-durable. Before an edit is queued/applied, its full original/provenance must be included in the same durable candidate. If a receiver lost an original before its ordinary debounce flush, an edit alone reports unavailable and does not reconstruct or resend it. Broader original-delivery durability is separate existing reliability work.

All snapshot clone/load/validation/apply paths must copy the new state. In particular, current clear/group transaction apply functions assign selected fields only; leaving new state out would let a later flush resurrect stale work or discard high-water records. Clear/Delete for me/group deletion must invalidate the **exact occurrence**, cancel its pending edit jobs, retain replay protection, and not touch newer/reused-ID occurrences. Incoming edit after deletion never recreates text. Acknowledgements for canceled jobs update no deleted bubble. Original base-frame replay must not re-enable invalidated edit provenance.

Use the existing lock discipline, not a second storage writer. Proposed order: service/group sequencing lock → security authorization lock → LocalActionsMu → FlushMu → historyMu → header locks → Store.Mu. Revalidate expected membership revision in the transaction; never call lock-taking security helpers recursively inside the callback or acquire security locks while holding Store.Mu. Do no network/IPC under these locks. Review the complete lock graph and inject revocation/membership races before acceptance; this ordering is a design, not a verified new implementation.

Whole-profile rollback/cloned identities can restore older counters and authorization. Snapshot versioning/random nonces do not provide an external anti-rollback anchor. Recovery preserves all versions/copies; no blind automatic resend after inconsistent restored state. Do not claim rollback resistance or compromise recovery beyond the existing model.

## 7. UI and read-model compatibility

Preserve **Edit for me** and its existing route/dialog/CAS/revision. Add a distinct **Edit for everyone** action/dialog only when backend eligibility is known. The shared editor starts from the latest shared author text, **not a private local correction**, and uses expected author revision; a conflict keeps the user's unsaved draft.

Read views expose original body plus shared author overlay and existing local overlay separately. Display precedence: explicit local override → latest shared author text → original body. Never delete a local override because another author revision arrives. Keep the existing Use original text action literal; if offering Use latest shared text, add it as a separate explicit choice. Show Edited for me distinctly from Edited/shared-update status. Author edit time is not a delivery receipt.

Use truthful per-revision Pending, Confirmed, Not confirmed, Paused/incompatible and partial-group counts. “Confirmed by all intended devices” requires the exact latest revision/hash acknowledged by every fixed eligible recipient; it never means simultaneous deletion/editing, seen/read, disk encryption or future synchronization with a new member. Preserve the original message's read/delivery indicators separately. An author may see the queued new text locally while others still have the old revision; say so.

`messageText`, direct/group merge/history hydration, reply previews, copy text, search and local-edit restore need a common revision-aware read model. Stale snapshots/socket responses cannot overwrite a higher shared revision or revive deleted content. Preserve current local edit revision, M01 original navigation and composer drafts. Shared edit does not change message position or rebuild quote IDs. Notifications that already showed older text are not recalled.

## 8. Threats and limits

| Threat | Proposed gate / residual limit |
|---|---|
| Paired non-author, spoofed name/endpoint, malicious renderer | Match admitted key to immutable stored author and exact scope; revalidate in backend. Renderer eligibility is presentation only. |
| Changed/revoked key or stale pairing | Refuse/pause before commit; original recipient is never retargeted. Same-key re-pair requires explicit review, not background rebinding. |
| Group owner/member abuse, removal/rejoin | Author-only plus original audience and current signed membership/join-generation intersection. Offline clients can only enforce membership revisions they have learned; no instantaneous global revocation claim. |
| Duplicate/delayed/reordered edit or ACK | Persistent original nonce, exact operation hash, author revision high-water and current desired-revision comparison. No clock ordering. |
| Old edit versus clear/delete/reused ID | Exact occurrence invalidation and transaction serialization; no message creation from edit; old base replay cannot regain edit eligibility. |
| Crash/failed save/ACK loss | Single checked history transaction and durable reply semantics; uncertain writes block stale writer; idempotent reconnect. Actual hardware/storage durability requires manual qualification. |
| Unsupported peer/version or corrupt schema | No edit fallback; retain base communication where independently supported; older history reader fails closed on schema 5. |
| Huge/malformed payload or flooding | Separate bounded frame/strict duplicate-key parser, admission limits and no unbounded orphan-event buffer. Existing broader F06 rate/fairness limitations remain. |
| Compromised author, copied profile, restored old state | A genuine author key can change its own messages; no protection from compromised endpoints, malicious author equivocation across recipients, old screenshots/backups or undetectable full rollback. No consensus/E2EE/immutability guarantee. |

## 9. Proposed file boundaries and implementation stages

These new names are planned files, not files created by this design:

| Layer | Proposed changes |
|---|---|
| Domain | Add `internal/domain/shared_edit.go` and narrow ports for validated requests/results, origin/revision/outbox state. Extend existing direct/group models only with approved optional origin metadata; shared/local read overlays remain separate from ordinary LAN body. |
| Security | Add `internal/security/edit.go` / `edit_wire.go`; extend `identity.go`, `tls.go` and manager lifecycle for the new guarded purpose. Reuse existing identity/pairing admission; leave `control.go`'s pairing/clear cap untouched. No storage/httpapi service imports. |
| Storage | Add small shared-origin/edit/outbox/migration modules; update `store.go`, `snapshot.go`, `load.go`, history validation/transaction and all clear/group/local-delete clone/apply/invalidation paths. Keep one JSON writer and schema guard. |
| Application/composition | Add shared-edit methods through narrow domain interfaces in `internal/app`; orchestrate delivery/authorization in `internal/messaging`. Wire callbacks/workers only in `cmd/messenger`, with owned cancellation/join and no detached perpetual worker. |
| Local API | New distinct guarded `/api/message-edits` request/query contract in `httpapi`; preserve `/api/local-messages`. Validate IDs/revision/eligibility server-side and use current token/origin middleware. |
| Frontend | Separate shared editor/action/API; extend message/group guards, revision-aware merges and `messageText` read model. Reuse existing STOMP/local history notifications and dialogs; no duplicate status poller or socket. Keep ReplyQuote/M01, local editor and tombstones. |
| Tests/docs | Add storage fault/restart/migration, protocol/parser, actual paired command fixtures, UI semantic/renderer cases and versioned compatibility fixtures; update progress/security/recovery/manual docs with exact results. |

Stages after approval:

1. **Origin and schema foundation:** prove optional-field compatibility; implement verified provenance, immutable occurrence identity, schema-5 backup/validation/transaction cloning/invalidation tests. No shared menu enabled.
2. **Direct authenticated edit:** isolated edit ALPN/framing/authorization, durable apply/outbox/ACK and current-key/non-author tests. Keep existing pairing/clear caps unchanged.
3. **Offline and ordering:** higher/equal/lower revisions, lost ACK, restart, stale ACK, bounded coalescing/admission and paused generation changes. Require original retention; no automatic reconstruction.
4. **Groups:** preserved original signed audience, pinned historical author key, current revision/join checks, partial results, membership conflicts and no edits to new/replacement members.
5. **Existing UI integration:** separate local/shared action, pending/confirmed states, revision-aware merges/search/quotes and local override preservation. Existing M01 and local-action regressions must pass.
6. **Verification/checkpoint:** run the [acceptance matrix](m02-shared-edit-verification-plan.md), all affected Go/Electron/frontend/security/storage/build checks and existing versioning checks; fix introduced failures, document unrelated D01 fixture separately. Stop for commit/next-task approval; no push/release/M03.

Complexity is moderate-to-high across protocol, JSON durability, authorization and UI merge semantics. The editor is the small part; historical identity, clear/delete races and durable ordering are the primary risks. Keep modules within current architecture/import boundaries and production Go files under 300 lines; standard library/current dependencies only. If a proposed compatibility or durability gate fails, stop and explain the changed design before expanding scope.

## 10. Decisions requested for approval

Approve this M02-only design before implementation:

1. Dedicated proposed `lymora-edit/1` channel and optional immutable origin metadata; preserve base data/clear/pairing behavior, with a stop if older-reader compatibility is not proven.
2. Schema 5 with exact-byte migration backup, verified origin/revision/outbox/invalidation state; **historical/unprovable originals remain local-edit-only**.
3. Author-only edits to the exact original/current eligible audience, full replacement revisions, durable per-recipient confirmation, preserved local overrides and no simultaneous/all-version claim.
4. Proposed queue/frame/concurrency bounds above, staged tests and one M02 completion checkpoint. No production MLS, shared delete, push, installer or release.
