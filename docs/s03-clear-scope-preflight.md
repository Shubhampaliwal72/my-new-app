# S03 — approved fixed-message-scope amendment

Date: 2026-11-16. This preflight identified a significant scope conflict before coding, as the owner required. The owner then explicitly approved this fixed-scope prepare/commit amendment and authorized implementation. The historical findings and original decision request below are retained; they are no longer a pending approval gate. Current behavior, test results and remaining limits are in [s03-durable-clear-results.md](s03-durable-clear-results.md). No installed profile was accessed or migrated.

## Finding

The approved draft explicitly says a first clear affects the peer's content at its application point, rather than a snapshot at the sender's earlier click. Its request contains an operation sequence but **no authorized message boundary**. The existing clear implementation in `backend-go/internal/storage/history.go::ClearMessages` deletes the current conversation contents. Operation counters alone cannot define which messages a first valid request may delete.

Example:

1. Operation 7 is confirmed while conversation messages A and B exist.
2. Its first delivery is delayed. A new message C arrives at the receiving PC.
3. The receiver's saved operation high-water mark is 6. Operation 7 is therefore fresh, and the approved draft would clear A, B **and C**.

There is no duplicate ciphertext or request in this example. TLS, pairing, a signed/digested request and a durable high-water mark do not solve its scope problem. This conflicts with the new mandatory safeguards for delayed delivery and newer-message preservation. It is a source/design finding, not a claimed runtime reproduction of a new implementation.

## Proposed amendment: prepare a fixed scope, then commit it

Keep all four approved foundations: dedicated paired `lymora-control/1`, durable ordering, copy-preserving schema 4 and truthful asynchronous UI. Extend the control exchange with a **non-destructive prepare step before final confirmation**, followed by a commit of that exact prepared scope.

- Opening/reviewing the both-device clear prepares the local scope and asks the authenticated peer to prepare its scope. Neither preparation deletes messages. The UI must not enable final both-device confirmation until the scopes are available and identified to the user. Preparation itself may be delayed; confirmation happens only after its resulting scope is ready.
- Persist a receiver-generated scope token, its semantic digest and the exact eligible local message instances. Bind these to the two installation identities, current pairing ID, operation ID/sequence and the receiver's pinned conversation link. Return only the token/digest/count, not message content. The sender's commit and receiver's ACK must bind the same scope metadata.
- Assign a receiver-owned, immutable local message-instance ID on insertion/migration and persist it in schema 4. Do not change the existing public message IDs. Never accept a peer's claimed local instance ID as authoritative. Local instance metadata must not leak into outgoing application frames or be regenerated on restart. Matching only user-controlled message IDs is insufficient if an ID is reused after a local clear.
- A commit removes only still-present instances in its manifest. Messages inserted after preparation are outside it and survive, even if the first commit is delayed. An instance already removed stays absent; a new instance with the same public message ID is not accidentally included.
- Duplicate prepare returns the original scope without recapturing newer messages. Duplicate commit returns its recorded outcome without repeating mutation. Stale, conflicting, unknown, superseded, expired or wrong-generation scope tokens fail closed. Expiry must not turn a retry into a newly captured scope under the same operation ID.
- Scope manifests and prepare/commit ordering state persist alongside history. Keep at most the current pending scope per authenticated direction/conversation, plus durable operation high-water/outcome state. Manifest size scales with eligible history; do not send the manifest as an unbounded LAN frame. Measure large-history storage/memory impact and reject unsafe resource conditions without widening deletion scope or silently truncating it.
- Persist a candidate containing only the scoped removals and its operation outcome in one checked history commit. No destructive mutation/event/ACK is published before successful persistence. Preserve local edits/tombstones and attachments outside the selected scope; clearing a chat does not imply deleting attachment bytes.
- UI and local clear events must reconcile the remaining scoped history instead of blindly emptying the conversation. The current `setMessages(...clearConversation...)` path would otherwise hide messages that correctly survived in storage. Concurrent receive/update events need regression coverage.
- If the peer is offline or cannot prepare a scope, offer local-only clear or an honest Not Confirmed outcome. Do not queue a future unbounded both-device clear. A new preparation after a lost/expired scope requires fresh user review/confirmation. After restart, unfinished destructive work remains paused; it must not automatically prepare a broader scope or apply an old operation to a replacement key.

Different PCs may hold different eligible messages. The UI must describe the prepared local and peer scopes without claiming synchronized histories or simultaneous deletion. A malicious intended recipient can still issue a genuinely new authorized operation; replay protection is not protection from every future authorized clear.

This is a significant change to the proposed request fields, state machine, migration metadata and UI confirmation flow. Implementing it requires approval of this amendment, even though the four foundations are already approved. A full counter-based receive watermark is an alternative, but it would also require persisted per-message scope metadata; timestamps or the current non-persisted sender `SeqNums` are not a safe substitute.

## Migration and crash-safety checks

The exact-byte backup, complete validation, schema-4 downgrade guard and no-writer-on-failure rules remain required. Include local message-instance identities, pending scopes and committed outcomes in validation/migration tests. A missing/corrupt scope must never be reconstructed as "clear everything now."

Test failures before/after snapshot commit, process restart, backup/rename/write/sync/close failure, lost ACK and concurrent incoming messages. Distinguish failure injection/process termination from actual hardware power interruption. The current checked file sync plus rename is not evidence of universal power-loss durability. The implementation must document the supported Windows commit/recovery assumptions and report actual results; it must not silently recover a historical snapshot that loses replay evidence and then resume destructive operations.

## Required additional acceptance cases

1. Prepare A/B; receive C; delay the first commit; only A/B are removed on each applicable scope.
2. Repeat prepare after C arrives; the same operation still refers to A/B and never expands to C.
3. Restart after preparation, after commit and before ACK; retained scope/outcome prevents a broader clear or repeated mutation.
4. Remove a prepared message locally, then insert a new instance with its old public ID; the new instance survives.
5. Deliver operations/scopes out of order, replay an old token, change payload/digest or re-pair; refuse stale/conflicting contexts without touching newer messages.
6. Fail the scoped snapshot commit with concurrent arrival/edit and verify original bytes, in-memory state, pending UI and peer-confirmation result remain truthful.
7. Frontend/local events preserve C and later messages; confirmation cannot silently authorize an unavailable or newly expanded peer scope.
8. Older versions cannot use legacy clear as a bypass; normal messages/files remain compatible under the approved data channel policy.

## Current checkpoint

F03 remains PARTIAL. Existing verification is commit `597dc13`; S02 is commit `a5decfe`. No S03 production implementation, commit, push, release, installed-data access or S04 work occurred in this preflight. Only documentation changed; `git diff --check` is the relevant check for this checkpoint. Runtime/migration tests have not been run or represented as passing for unimplemented functionality.

**Decision requested:** approve the fixed-scope prepare/commit amendment, including persisted local message-instance IDs and disabling both-device confirmation until scopes are ready, before production implementation begins.
