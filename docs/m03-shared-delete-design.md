# M03 / F10 — Delete for everyone: design for approval

2026-11-18. M02 is committed on local desktop `dev` as **`029d73bb362562de357c0dbbdc7c53a5282db8bf`**. This document began as the M03 design proposal. The owner approved the scoped implementation on 2026-11-19; implementation and verification status is recorded in [M03 results](m03-shared-delete-results.md) and [feature progress](feature-progress.md). No push, main update, website work, installed-profile access or release.

The adopted master instructions require approval before security-sensitive, destructive or incompatible changes and presenting an architectural/security design before coding. Remote deletion, persistent terminal records and a schema change need that gate. This proposal does not authorize M04 or change pairing/encryption policy. [Progress](feature-progress.md), [required tests](m03-shared-delete-verification-plan.md).

## 1. Verified starting point

| Existing source | What it establishes |
|---|---|
| [Direct local deletion](../backend-go/internal/storage/local_direct_delete.go), [group local deletion](../backend-go/internal/storage/local_group_delete.go) | Delete for me removes the local row/private overlay, persists an ID-scoped local tombstone and invalidates shared edits in one checked history transaction. Group base delivery envelopes intentionally remain. This is not remote recall. Preserve the existing local action. |
| [Message menu](../frontend/src/features/messaging/MessageActions.tsx), [direct merge](../frontend/src/features/messaging/messages.ts) | The menu offers Delete for me, not Delete for everyone. Current local `deletedAt` handling clears content, but its timestamp/public-ID model is not an authenticated occurrence-specific shared tombstone. |
| [Shared originals](../backend-go/internal/storage/shared_origins.go) | M02 invalidation retains only fingerprint, peer, revision and `Invalidated`. It discards original author/audience/body/targets. It prevents edits but cannot independently authorize a later remote withdrawal or track its confirmations. |
| [Origin admission](../backend-go/internal/messaging/edit_origin.go), [direct send](../backend-go/internal/messaging/accept.go), [group send](../backend-go/internal/messaging/groups.go) | New plain text has a random occurrence nonce and provenance reconstructed from the authenticated author/recipient or signed group snapshot. Files do not get this provenance. Historic messages cannot safely gain shared authority by guessing from names, addresses, IDs or today's roster. |
| [Dedicated edit channel](../backend-go/internal/security/edit.go), [edit domain](../backend-go/internal/domain/shared_edit.go) | Existing pinned TLS/current-pairing authorization, bounded jobs and exact request/reply binding are reusable patterns. Deletion has terminal semantics and must remain a separate purpose, not a special edit body or legacy clear. |
| [History transaction](../backend-go/internal/storage/history_transaction.go), [load](../backend-go/internal/storage/load.go), [snapshot write](../backend-go/internal/storage/snapshot_write.go) | Schema **5**, checked candidate write before live apply, one writer and failed-load/uncertain-write guards. New fields need a version bump so schema-5 writers refuse rather than discard them. |
| [Scoped clear](../backend-go/internal/storage/clear_transaction.go) | S03 authorizes a conversation's prepared receiver-local instance set. Those instances are not shared original identities. Do not implement per-message author recall by issuing a clear. |
| [Display model](../backend-go/internal/domain/local_message.go), [gallery](../frontend/src/features/messaging/MediaGallery.tsx), [group workspace](../frontend/src/features/groups/GroupWorkspace.tsx) | Private correction currently precedes shared edit/raw text. A terminal shared withdrawal must take precedence over all of them, including quotes, search, copy, gallery and stale renderer caches. |

F10 stays **PARTIAL**. The immutable baseline audit is not repeated or changed. Focused existing regression results are recorded in the verification plan; they do not prove the proposed protocol.

## 2. Proposed product scope

Add **author-only withdrawal of one exact message occurrence** in direct conversations and signed groups. Preserve Delete for me. Group ownership does not grant permission to delete another author's message. No server, internet service, custom cryptography, MLS, timed retention policy, remote filesystem deletion or administrative recall.

Eligible originals must be retained on the author's PC, outgoing and delivered/read, with provable origin and at least one original recipient. Require group original delivery to every original remote recipient, as M02 does. Pending/failed/unsent messages and Self Station keep their existing local operations. Do not impose an arbitrary clock-based recall window; proof, retained state and present authorization determine eligibility.

Proposed coverage is proven M02 text plus **newly provenance-bound file/folder attachment messages**. Historical/unprovable text and attachment messages remain Delete for me only. Attachment withdrawal removes the message's reference/preview from supported clients; it **cannot recall downloaded or copied files**, erase backups/screenshots/notifications or guarantee secure erasure. It must not remove physical user files or another message's attachment. F10 acceptance must report these boundaries, not claim universal retroactive recall.

Show an explicit confirmation dialog using the current shared text or attachment name, intended audience and exclusions. A private correction must not be transmitted as author text. The reviewed action binds the exact fingerprint, current author-edit revision and audience revision; a changed message/audience requires review again. Commit failure leaves the dialog's content and current history intact. A committed local withdrawal is terminal even if remote delivery is unconfirmed; cancellation cannot restore it on other devices.

## 3. Original identity and authorization

For text, preserve M02's existing nonce/fingerprint byte encoding unchanged. Do not mutate or recompute old fingerprints using a new optional field. Introduce a separate versioned verified-origin descriptor for new attachments, binding the actual admitted author, recipient or original signed group evidence, nonce, message ID, timestamp, reply, original body and validated attachment ID/name/type/size/SHA-256. Existing optional absent checksum stays explicitly absent; do not claim content verification it does not provide. Attachment file bytes are not part of control frames. Attachment metadata does not make attachments editable through M02.

Provenance is constructed at authenticated admission, never accepted from a LAN-supplied local provenance object or renderer `outgoing` flag. The receiver must have the exact original or its previously committed terminal proof. A missing original without that proof returns unavailable; no orphan buffering, conversation creation, guessed authority or original re-delivery to make deletion work. A previous local deletion/clear's M02 hash-only invalidation does not meet this proof requirement.

At commit, require the TLS peer to equal the stored original author, request recipient to equal the local cryptographic identity, exact conversation/occurrence binding and current approved pairing generation. Group requests also require trusted original owner evidence, current signed group revision, original/current membership intersection and unchanged author/recipient join generations. Original author and recipient must still be eligible members. Removed, replacement, new or rejoined devices are excluded, not silently targeted. A blocked/unpaired/key-changed contact fails the current guard even for a duplicate request.

Freeze each reviewed recipient manifest. Later group membership or pairing changes pause incompatible deliveries rather than retargeting or shrinking them to manufacture confirmation. An explicit review can authorize a new delivery attempt for still-eligible original recipients, preserving prior attempt outcomes and the terminal original decision. It cannot widen the original audience or revive a revoked pairing generation. Offline membership knowledge has the same limits as existing TLS groups; no instant global revocation claim.

## 4. Dedicated authenticated control channel

Propose **`lymora-delete/1`** on the existing pinned TLS 1.3 transport. Keep base protocol 3, `lymora-data/4`, pairing, clear and edit purposes unchanged. Unsupported clients fail closed with Not confirmed/compatibility guidance; never send a deletion through an ordinary message, edit, clear or plaintext fallback. Lack of an ALPN negotiation does not prove the peer's exact version.

Version-1 request fields: kind `author-delete`, version, random operation ID, reviewed attempt ID, sender/recipient device keys, pairing generation, original fingerprint, scope/conversation ID and reviewed group revision (zero for direct). Only fixed-size hashes/keys, bounded IDs and counters go on the wire, not text, filenames, signed rosters or attachment data. Proposed length-prefix limit **16 KiB**, verified against maximum valid encoded fields. Use strict exact-field parsing: reject duplicates including escaped keys, unknown/case variants, null/missing/wrong types, malformed UTF-8, excessive nesting and trailing data. Represent cross-JavaScript counters as canonical decimal strings where applicable.

The reply echoes the complete request and a bounded outcome: applied, already-applied, unavailable, scope-changed, unsupported or rejected. Only matching applied/already-applied confirms the exact reviewed attempt/recipient. A timeout, transport ACK or memory insertion is not durable confirmation. Recheck pairing/current scope on both apply and confirmation. Rate/concurrency/frame limits must be enforced before expensive processing; no LAN I/O under storage/security locks.

## 5. Terminal state, ordering and offline reconciliation

Use a distinct per-original **terminal withdrawal ledger**, not `deletedAt` or an edit revision. Persist the already-verified fingerprint, minimal immutable occurrence/author/scope/audience proof, operation and reviewed-attempt outcomes. Keep the signed group evidence reference needed to recheck scope, without retaining original text or attachment content merely to retry a withdrawal. The fingerprint remains the identity committed while the original existed; after content removal it is not recomputed from incomplete data. Local history is trusted only within the existing profile threat model, not treated as signed proof against an attacker with profile-write access.

The author's acceptance transaction records terminal state and the fixed durable outbox, strips raw/private/shared body and active attachment reference, cancels only that occurrence's obsolete edit jobs and suppresses obsolete base delivery retries. The receiver commits the terminal ledger and equivalent content removal before returning applied. Keep a content-free placeholder's order/time/identity; do not move it to the bottom or reset unrelated delivery/read state. Terminal state dominates every old/future edit, retry, history response and renderer cache entry for that occurrence, regardless of edit revision or event arrival time.

An exact duplicate after restart is idempotent, with current authorization checked before already-applied. Another nonce with the same public ID is a different original and cannot be deleted by this operation. Public IDs remain UI references, not permission. Older requests, delayed ACKs and out-of-order edit events cannot delete newer occurrences, resurrect content or confirm a different attempt. Adapt ID-based frontend merges to compare occurrence identity before applying terminal state; an old tombstone cannot blank a replacement row.

One irreversible withdrawal decision per original; reviewed delivery attempts have immutable manifests. Retry with the same request after a lost ACK. Keep at most one runtime send per device, four overall and 64 active original jobs, reusing existing lifecycle/backoff patterns. Admission refusal happens before the local destructive change. No ordinary-message expiry, silent tombstone pruning or dropping unresolved intents. Refuse further shared operations safely if durable resource bounds cannot be met; history-scale/retention work is separate from M03.

Later Delete for me or Clear Chat may hide the placeholder but **must not silently cancel an already-authorized shared withdrawal or its confirmation history**. Retain its minimal independent ledger/outbox and expose reviewable statuses through a small existing-conversation-tools dialog, including when the bubble is hidden. No new global navigation tab. If that policy is not approved, stop and redesign it rather than losing offline reconciliation. Clear operations on other occurrences remain governed by their own fixed scope.

## 6. Storage and safe recovery

Propose history **schema 6** with exclusive exact-byte backup **`messengerdb.json.before-shared-deletes-v6.bak`**. Validate schema-5 input, candidate origin/terminal/outbox relationships and full migrated snapshot before replacement or writer startup. Missing backup capacity, conflicting backup, malformed fields, write failure or unsupported schema preserves original bytes and prevents destructive writes. Retain existing identities, trust, groups, all unrelated messages/attachments, local edits, schedules, clear state and M02 state. Do not invent proof for legacy rows.

Extend the single candidate transaction, clone/load/snapshot/apply/clear paths and all debounced/shutdown writes together. There is no second JSON writer, new database or partial write of the deletion ledger. Preserve lock order: service sequencing, current security authorization, local action/writer/history locks, header locks, store lock. Checked write/sync/close/replace precedes memory publication/ACK. An uncertain replacement blocks further stale writes until reopen; no rollback from stale memory.

Prove an archived schema-5 reader refuses schema 6 without changing bytes. A downgrade cannot run against the migrated profile. Operator recovery: close all instances, preserve the entire profile and use a compatible executable or an explicitly chosen verified pre-migration backup; restoring a backup loses subsequent state and can revive withdrawn content. Never automatically restore an older backup or claim external profile rollback prevention. Tests use disposable profiles only.

## 7. UI and honest reporting

Reuse the existing menu, dialog, notification and theme components. Add Delete for everyone only where the backend proves eligibility. Keep separate Delete for me. Use content-free “You deleted this message” / “Message removed by its author” placeholders. Stop reply jumps into removed content and clear quoted snippets, search hits, copy text, gallery references and renderer caches consistently. Keep unrelated drafts, scrolling, attachments, replies and private corrections untouched. Previously displayed or externally copied content cannot be retracted.

Show **Pending**, **Confirmed**, **Not confirmed** or **Paused**, with confirmed/intended counts and exclusions for groups. Confirmed means the supported intended devices returned a durable matching confirmation, not simultaneous erasure, reading or deletion by excluded/offline legacy devices. Display the last known per-attempt result; no optimistic remote success. Keep status/review available after locally hiding a withdrawn bubble.

## 8. Implementation order after approval

1. Domain/strict codec and invariant tests; prove optional attachment origin compatibility without changing existing text fingerprints or M02 eligibility.
2. Schema-6 exact-byte migration, terminal ledger/outbox and single-writer fault/restart tests; archived schema-5 refusal gate.
3. Actual paired delete channel, author/group authorization, fixed-audience scheduler and replay/edit/clear race tests.
4. Protected local API with review CAS, terminal views/merges, confirmation/status/review UI and cache/search/quote/gallery tests.
5. Full relevant Go/frontend/Electron/native/build regressions; document exact passes, failures and manual release limits. Stop before M04, commit/push/main update or packaging unless separately authorized.

Expected complexity: moderate to high across existing storage/protocol/UI boundaries. The principal risks are incomplete content invalidation, accepting legacy identity guesses, scope changes during offline retry and unsafe old-writer downgrade. No new security guarantee is accepted solely from this design. See the executable acceptance plan before considering F10 complete.

## Approval record

**Approved by the owner on 2026-11-19.** Scope: author-only proven text/new attachment messages; dedicated authenticated delete purpose without fallback; terminal schema-6 ledger and exact-byte migration; durable fixed-audience reconciliation surviving local hiding; honest confirmations and no downloaded-file erasure. Historical/unprovable messages remain local-delete-only. See the results report for implemented behavior and remaining validation gaps.
