# F20 / N02: resumable file transfers — implementation proposal

2026-11-20 design snapshot; updated implementation status is **PARTIAL** in [f20-resumable-transfers-results.md](f20-resumable-transfers-results.md). The owner subsequently approved the proposed protocol, persistence, retention and cancellation choices and authorized F20 implementation. The design below remains the approved target; the results document identifies work not yet complete. No installed user data was accessed.

## Evidence and existing behavior

| Existing source | Verified behavior and missing part |
|---|---|
| `backend-go/internal/transport/attachments.go` | Dedicated file connection, authenticated V1 PROBE/READY, `io.CopyN` from byte zero, final checksum/storage ACK. No offset or chunk negotiation. |
| `backend-go/internal/transport/receive.go` | Only known direct/group V1 file offers enter the file receiver. Unknown offers get no file READY. |
| `backend-go/internal/storage/attachments.go` | Writes an owned temporary file, checks size and SHA-256, syncs, and publishes without replacing an existing attachment. Deferred cleanup removes an incomplete temporary file. Final data and JSON sidecar are separate publication steps. |
| `backend-go/internal/storage/file_resources.go`, `domain/file_policy.go` | Four active jobs, one active receive per authenticated device, future-write reservations, 256 MiB free-space margin, owned cleanup. Reservations are process-local. They do not describe retained partial files after restart. |
| `backend-go/internal/transport/service.go` | Incoming progress and Stop apply only to an active connection. No durable pause/cancel record. Stop refuses when all announced bytes have arrived. |
| `backend-go/internal/messaging/outbox.go`, `retry_window.go` | Direct files use the existing 120-second retry window; ordinary group envelopes currently expire after 30 seconds. No resume-specific persistent lifecycle. Preserve ordinary messaging policy; transfer retries need a separate policy. |
| `backend-go/internal/security/{tls,manager}.go` | Pinned TLS 1.3, mutual readiness, paired identities, revocation-aware connections and queued pairing bindings. Streaming a new protocol inside the present Accept handler must not hold a handshake admission slot for the entire transfer. |
| `backend-go/internal/messaging/group_attachments.go` | Local invitation consent, active group, exact signed revision, sender, recipient and attachment metadata are validated. Reapply these checks on resume and before publication. |
| `frontend/src/features/messaging/{useFileSharing.ts,inboundTransfers.ts,FileDropZone.tsx,AttachmentCard.tsx}` | Existing upload queue, incoming progress and attachment UI are reusable. Uploading to the local backend is distinct from remote receipt. There are no durable pause/resume controls. |

No full audit was repeated. Existing JSON persistence, history, identities and attachment files remain the baseline. The original document's SQLite assumptions are superseded by the adopted master and verified code.

## Approval boundary

The adopted master prompt, section 2 / STEP 2, says: **“Request approval before security-sensitive, destructive, or incompatible changes.”** STEP 6 also requires presenting architectural/security decisions before coding. The original feature instructions require reviewed versioned transport/checkpoints for F20. General authorization to start F20 permits this inspection, design and baseline testing; the new wire protocol, durable cancellation semantics and schema migration need approval of this concrete proposal.

## Proposed user experience

- Keep the existing attachment card and compact conversation transfer queue. Add Sending/Receiving, Paused by you, Paused by the other device, Interrupted, Checking file, Completed, Cancelled, and Needs review states.
- Show bytes confirmed by the receiver separately from bytes sent/uploaded. A full progress bar during verification is not a delivery receipt.
- Pause preserves the verified prefix. Resume continues only when both participants permit it and current identity/group checks pass. Sender cannot override a receiver's pause.
- Cancel terminates this exact transfer and prevents its automatic revival. Confirm before discarding its local partial bytes. A recipient who already received a complete file keeps that file; cancellation is not recall.
- On restart, show recoverable jobs as Interrupted and require explicit Resume. Ordinary short network interruption can retry within the existing attempt window; expiry leaves an explicitly resumable job. This does not extend ordinary text-message queue policy (F21).
- Older paired clients retain the current secure whole-file option. If resumable mode is unavailable, explain the limitation and offer an explicit **Send from beginning** choice. Never automatically change a resumed job into a different transfer mode or a plaintext connection.

## 1. Versioned transport, using existing authentication

Add a dedicated `lymora-file/2` ALPN on the existing LAN listener, authenticated through the same pinned TLS 1.3 policy and pairing-generation checks. This is application framing over existing TLS, not a new encryption protocol. Keep V1 reception and already queued V1 sends working.

The security manager admits and registers the guarded connection; the transport owns streaming and shutdown. Release handshake admission before long streaming, then acquire the existing bounded file-job slot. Add no extra listeners, services or internet dependencies.

Use bounded typed OPEN/STATUS, CHUNK, CHECKPOINT, PAUSE/RESUME/CANCEL and FINISH/DELIVERED frames. Control headers are at most 64 KiB; each chunk is at most 1 MiB with a bounded buffer. Read exact declared payload lengths, reject unknown fields/kinds and oversized, negative, skipped or overlapping offsets. Represent wire offsets/counters as canonical decimal strings, parse to checked integers, and avoid JavaScript precision loss.

An immutable transfer descriptor binds:

- Random transfer ID, sender and recipient cryptographic IDs, exact pairing generation and direction.
- Stable message ID and an occurrence identifier; a reused public message ID cannot reopen a cancelled/cleared transfer.
- Conversation identity; for groups, group ID, signed membership revision and this exact recipient. Each recipient has an independent checkpoint and outcome.
- Attachment ID, canonical display metadata, total byte length and full SHA-256.

Store the descriptor before sending an offer. Retries reuse it unchanged. IP addresses are routing hints. An authenticated reply must echo the descriptor identity and request nonce; never apply an offset or control response to another attempt. Receipt of a frame does not grant membership or pairing.

Revalidate saved pairing and group authority on OPEN/STATUS, before each durable checkpoint/control change, and at final publication. Block/reset/key change or membership change pauses the job for review. A newly paired identity receives no old partial progress. Do not transparently retarget queued bytes to a replacement device or an added group member.

## 2. Chunk integrity and recovery

Send contiguous chunks with offset, length and SHA-256. Receiver checks the expected offset/length/digest before advancing its saved prefix. A duplicate chunk can be acknowledged only when its already committed bytes/digest match. A conflicting duplicate, skipped range or wrong descriptor is rejected without replacing the prefix.

For each checkpoint: write verified bytes, sync the partial file, atomically persist and sync the small checkpoint, then return the committed offset and prefix digest. A checkpoint is never acknowledged ahead of durable bytes. On reconnect, re-read/hash the committed prefix and compare it with the sender's corresponding source prefix before continuing. Revalidate the sender's source file; never trust its size alone.

Startup verifies the owned manifest, binding, file type, checkpoint offset, lengths and prefix hash. Extra uncheckpointed trailing bytes may be discarded only for a validated application-owned partial belonging to this exact transfer. Missing/short files, invalid manifests, mismatched hashes, symlinks/reparse paths or unknown versions require recovery; preserve them and never advertise their offsets. Do not scan/delete unrelated files.

At EOF, hash the entire assembled file and compare the immutable full digest. Until that succeeds, expose no download, thumbnail, original message or successful delivery status. Zero-byte files follow the same finalization rules without a data chunk.

Prefix revalidation costs disk I/O after restart. Measure it with large fixtures; do not promise constant-time restart or reuse unverifiable serialized hash state.

## 3. Persistence and safe publication

Propose history schema **9**, with exact-byte `messengerdb.json.before-resumable-transfers-v9.bak`, validated migration from the current schema 8, and the existing F37 failed-load/write guards. Keep JSON; introduce no database migration. Existing identities, pairing records, messages, pins, reactions, edit/delete/clear ledgers, attachments and settings must survive byte-preserving backup and validated migration.

Use two storage layers with explicit ordering:

1. The history snapshot contains transfer intent/binding, lifecycle revision, participant pause flags, terminal cancellations, final delivery outcome and relationship to the exact message occurrence. Lifecycle changes use the existing checked history transaction.
2. An owned transfer staging directory contains the partial bytes and a versioned bounded checkpoint (offset, prefix digest, descriptor digest and attempt generation). Chunk checkpoints use a small atomic manifest; do not rewrite all chat history per chunk. A checkpoint can never create or revive a transfer absent from the active history ledger.

Corrupt history follows F37 and blocks startup writes. A corrupt per-transfer manifest blocks only that transfer with recovery guidance; preserve all bytes and keep unrelated valid conversations usable. Rebuild disk accounting from validated owned partials and actual free space. Acquire fresh reservations before accepting further bytes; do not reload stale in-memory reservations.

Publication requires an idempotent state machine because data, sidecar and history are separate files:

1. Fully verify and sync staged bytes/metadata; persist a publication intent for the exact attachment and message occurrence.
2. Publish to opaque final paths on the same volume without replacing an existing unrelated file. Existing identical content is accepted only after verification; ambiguous collisions stop for recovery.
3. Under the existing admission/history ordering, recheck cancellation, clear/withdrawal barriers, pairing, group revision and active recipient scope. Commit the message insertion and completed transfer outcome together.
4. Only then return DELIVERED. A lost ACK is resolved by STATUS against the durable result, never by re-inserting the message.

A crash after data rename but before sidecar/history commit must be recoverable from the owned publication intent and verified bytes. Do not weaken `SaveAttachment`'s refusal to overwrite unknown files. Extract only the necessary reusable finalization helper. If cancellation/deletion wins the final transaction, do not insert a message; retain an owned cleanup intent for any newly published but unreferenced blob. Never delete a pre-existing or shared attachment. Restart retries owned cleanup only after validating that intent and path containment.

A post-replacement durability error blocks further writes and reports no success, as with existing history transactions. Power-loss durability remains subject to actual filesystem/device behavior; fault injection is not a physical power-cut certification.

## 4. Pause, cancel, ordering and retention policy

Use independently ordered per-participant control counters, durable operation IDs and exact transfer binding. Each participant can set/clear only its own pause flag; either flag prevents transfer. Persist local intent before closing the stream or sending the control, then persist remote confirmation separately. Repeated and delayed controls cannot undo a newer pause/cancel. Cancellation is terminal for this transfer ID after restart; explicit new sending creates a new ID and generation.

Serialize checkpoint publication and final commit against local/remote controls. If final delivery committed first, cancellation reports Already delivered and does not remove that history/file. If cancellation committed first, no late worker or ACK may mark it delivered. An unconfirmed remote cancellation remains visibly unconfirmed; it does not promise erasure on the other device.

Proposed initial storage limits, subject to approval:

- Preserve four active jobs / one active receive per device / 256 MiB free-space margin.
- At most 64 incomplete retained transfers per profile and two per remote device.
- Visible, configurable **8 GiB resume-storage budget** for retained plus reserved partial bytes, separate from completed attachments. A larger file requires increasing that budget or explicitly selecting existing whole-file mode. This is not a restored 25 MiB file limit or a hidden automatic fallback.
- Retain paused/interrupted partials until explicit user discard; no age-based background deletion in this slice.
- Bound terminal metadata (initially 4,096 records). At capacity, stop accepting new resumable transfers with actionable guidance; never evict replay/cancel protection silently. A safe archival policy is later work if this limit is reached.

Only cancel/discard removes exact application-owned partials after a durable terminal decision. Never remove original selected files, existing downloads, shared attachment blobs, history or identity keys. No guaranteed protection against same-user malware or deliberate whole-profile rollback is claimed.

## 5. Compatibility and rollback

New/new clients negotiate V2 explicitly. New/old clients keep current secure V1 behavior when chosen, with no resume claim. Unknown V2 requests never get READY, offsets or bytes. Network errors and authorization failures are not interpreted as permission to switch versions. Update compatibility guidance and tests without changing normal text/group protocol semantics or pairing policy.

Schema 8 readers must reject schema 9 without writing it. A migration backup is not a current restore point once new messages arrive. Rollback means using a compatible build with preserved copies or a separately reviewed converter, never decrementing schema values or reconnecting an old snapshot with stale pending work. Older builds must not be run against the active migrated profile.

## Implementation stages and file boundaries

| Stage | Main files/modules | Acceptance gate |
|---|---|---|
| A. Typed state/storage | New `domain/resumable_transfer.go`; new storage ledger/checkpoint/finalization files; `storage/{load,snapshot,history_transaction,store}.go` | Schema-8 backup, preservation, isolated fault/restart/capacity tests; no listener exposure yet |
| B. Authenticated streaming | New security file admission and transport chunk/state-machine files; `security/{tls,manager}.go`, `transport/{attachments,service,receive}.go`, `cmd/messenger/wire.go` | Paired direct/group interrupted-transfer tests; no handshake-slot starvation or memory-sized file buffers |
| C. Scheduling/control | `messaging/{attachments,group_attachments,outbox}.go` and new transfer worker; lifecycle hooks for clear/delete/group changes | Durable per-recipient pause/resume/cancel; old workers cannot revive terminal jobs; ordinary queue policy unchanged |
| D. Local API/UI | New protected transfer handlers/client/types; existing attachment/queue components and settings tokens | Real state-driven controls, keyboard access, both themes, accurate byte/ACK labels and storage-limit guidance |
| E. Qualification | Storage/security/transport/composition tests, frontend/Electron smoke, recovery/compatibility docs | Full matrix in the companion verification plan; exact results and manual limits recorded |

Estimated complexity: high. The hard parts are publication across files/history, cancellation versus completion, and crash-safe group/identity scope checks. Implement and test these stages within F20; stop if evidence requires changing the approved policy. F21 and F34 remain separate tasks. See the [test matrix and executed baseline results](f20-resumable-transfers-verification-plan.md).

## Historical approval gate — satisfied

The owner approved this dedicated V2 protocol, schema-9 lifecycle plus owned checkpoints, explicit older-client whole-file mode, independent pause flags/terminal cancellation, and visible retention limits, then authorized F20 implementation. F20 remains partial as reported in the results document. Do not treat the design approval as authorization to commit, push, release, or move to another feature.
