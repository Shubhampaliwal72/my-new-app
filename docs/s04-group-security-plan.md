# S04 secure groups — scoped implementation plan

Date: 2026-11-17. Baseline is the existing feature audit, not a repeat audit. S03 is committed/pushed as `ec8f4a7` on both desktop branches. The owner authorized starting S04 today. Work only in the desktop repository; no release, push, real-profile operation or S05 work is authorized by this request.

## Evidence and preserved behavior

| S04 requirement | Current code/evidence | Action |
|---|---|---|
| Verified owner | `security/groups.go::ValidateGroup` verifies the owner Ed25519 signature/key-derived ID and requires its saved explicit S02 approval | Preserve; add focused negative identity/signature coverage |
| Authenticated membership | `GroupActor`, TLS `CheckIncoming`, `GroupReady`, `group_receive.go`, `group_attachments.go` bind sender and recipient to signed device IDs | Preserve; test unauthorized/removed actors and attachment admission |
| Signed revisions | `SignGroup`, `receiveGroupControl`, `secureInvitation`: pinned original owner, monotonic revision, same-revision conflict checks | Preserve wire format and owner role; regression coverage |
| Removal/rejoin | Signed removal, stored inactive state, queued-message invalidation, durable notifications, `JoinedRevision` rejection of pre-rejoin leave, explicit re-invitation consent | Verify existing behavior; document asynchronous revocation boundary |
| Persistence/recovery | Group consent and management currently expose mutated state before checked flush and restore an old whole record on failure | Reuse S03's staged history transaction so failure cannot discard concurrent messages/delivery updates or expose tentative consent/revision |
| Creation/invitation publication | New owner record and invitation retries previously used debounced memory updates before dispatch | Commit owner metadata and invitation outbox before sending; a failed save must not create an orphan invitation |
| Explicit retry | Group message/control retry updates status/revision but retains the old pairing generation | Refresh only after explicit review, bound to the original member key and current approval; never automatically rebind old work or retarget a replacement device |
| Group key lifecycle | Current groups use per-recipient pinned TLS 1.3 fan-out, not a shared application group key/ratchet | Record the review and remaining design choices. Do not invent/distribute epoch keys or claim group E2EE |

## Implementation sequence

1. Add deterministic temporary-fixture regressions reproducing tentative consent/revision visibility and lost concurrent history on failed group commits. Add real paired-composition regression for explicit retry after re-pairing.
2. Extract the existing S03 candidate/checked-replacement lock boundary into one shared internal helper. Keep the clear wrapper's semantics/metadata intact. Group creation, consent, invitation retry and membership changes stage owned snapshots and publish only after successful replacement. Preserve current history schema 4, trust format 2, identity files, history, local edits/tombstones, attachments/settings and original grouping API.
3. Rebind only explicitly retried group envelopes through existing key-binding policy. Require the original signed member key; refuse replacement/blocked/unapproved targets. Persist reviewed status/token together before enqueue. Preserve message/control IDs, bytes and revision semantics. Unchanged background retry remains denied for stale pairing generations.
4. Test group signature/owner, current actors, removals, rejoin consent, stale controls, file admission, restart/recovery, all I/O failure stages and S03 regressions. Run Go vet/build/full tests, frontend checks/build, Electron/security/renderer checks and report unrelated baseline failures separately.
5. Update progress/results and stop. Do not commit/push or start the next task without approval.

## Security boundaries requiring a future reviewed decision

- A member that has applied a removal revision refuses old membership traffic and stops fan-out to that removed identity. An offline device cannot know an owner revision it has not received. Current UI already reports pending updates and describes this asynchronous behavior; do not claim instantaneous revocation across every disconnected PC.
- Bytes/history previously received by an intended member cannot be recalled. Already admitted in-flight transfers are distinct from future sends under an applied revision. Current work does not certify a global distributed revocation boundary.
- TLS uses per-connection session keys; there is no application group epoch secret to rotate. A shared group encryption/ratchet protocol would change wire format, key storage, membership transitions, crash recovery and mixed-version rules. It requires an explicitly reviewed design before implementation.
- Pairing proves an approved device key, not an independently certified human identity. Same-user malware, a malicious intended recipient, deliberate local profile rollback, physical LAN/packaged/power-loss behavior and independent cryptographic review remain outside automated proof.

F04 starts PARTIAL. Existing signatures and transport must not be rebuilt or renamed as a new E2EE implementation. Record exactly which hardening slice passes and leave unimplemented key-protocol work partial.
