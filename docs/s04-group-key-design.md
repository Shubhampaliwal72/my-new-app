# S04: group-key lifecycle review proposal

**Latest status:** the owner approved isolated qualification only. The [feasibility report](s04-mls-feasibility-report.md) records completed Windows/OpenMLS and Go bridge experiments. Production integration remains unapproved and is not recommended until the documented policy, storage and dependency gates are resolved. The proposal below is the pre-prototype design record, not a description of enabled functionality.

**Subsequent design decision:** research is committed as `f976105`; the separately approved [architecture review](s04-mls-architecture-decision.md) is complete. Production MLS is **DEFERRED** because complexity is substantial. Retain current authenticated TLS groups; proceed next to the documented S05 handoff only after the required implementation approval. Earlier approval requests below remain historical.

Date: 2026-11-17. Code checkpoint: `a70c7c87ae970438e50d1009b83a6c329dbb3470` on local `dev`, not pushed. **Design only: no new protocol, dependency, key store or migration is enabled.** F04 remains PARTIAL; S05 has not started. The owner approved committing the tested hardening and preparing this proposal. Production cryptographic changes still require a reviewed design under the original implementation instructions.

## Recommendation and decision

Preserve the current signed-membership and paired-TLS implementation. For the remaining application-layer group-key requirement, first qualify an established Messaging Layer Security (MLS) implementation in a disposable prototype. Do not implement a custom shared-key protocol or advertise group E2EE on the strength of this document.

MLS is standardized by [RFC 9420](https://www.rfc-editor.org/rfc/rfc9420.html). This is a protocol candidate, not evidence that Lymora implements its properties. The following identity, ownership, offline delivery, persistence and UI rules are proposed **Lymora application policy**, subject to prototype results and separate production approval. Authentication and delivery remain application integration responsibilities; [RFC 9750](https://www.rfc-editor.org/rfc/rfc9750.html) discusses that architecture.

| Option | Consequence | Recommendation |
|---|---|---|
| Keep current per-recipient TLS and signed revisions | No new dependency or key migration; no shared epoch/ratchet lifecycle | Preserve current operation; document the remaining F04 requirement honestly |
| Qualify an MLS provider | Standard group-key foundation; still needs safe identity binding, offline ordering, storage and Windows integration | Next step: isolated feasibility work only |
| Invent a shared AES key, rotation messages or custom ratchet | New cryptographic protocol with unreviewed replay, membership and recovery behavior | Do not implement |

## Code evidence and constraints

| Existing boundary | Evidence | Preserve or address |
|---|---|---|
| Stable Ed25519 device identity | `electron/src/deviceIdentity.ts`, `backend-go/internal/security/identity.go` | Preserve the original identity and explicit pairing; never regenerate it to fix group state |
| Owner-signed group membership | `backend-go/internal/security/groups.go` | Original owner authority and member device keys remain application authorization policy |
| Owner-controlled revisions, consent and rejoin | `backend-go/internal/messaging/group_management.go`, `groups.go` | No implicit acceptance or replacement-key retargeting |
| Per-recipient TLS 1.3 | `backend-go/internal/security/tls.go` | Keep pinned authenticated LAN transport; no plaintext or legacy downgrade |
| Durable management and reviewed retries | `storage/history_transaction.go`, `storage/group_management.go`, `messaging/group_retry.go` | Retain the tested `a70c7c8` boundaries |
| Current history and attachments contain plaintext | `storage/snapshot.go`, `domain/group.go`, existing attachment storage | New transport/group encryption does not encrypt or erase already saved content |
| History schema 4, trust format 2, group security 1, envelope 3 | Existing domain/storage/security implementation | No version changes in this proposal |
| Go 1.25, no external Go modules; dependency architecture checks | `backend-go/go.mod`, `internal/architecture/dependencies_test.go` | A non-Go provider is an architectural change, not a drop-in dependency; do not weaken tests to conceal it |

The current history transaction safely replaces one history snapshot. It does not automatically provide a transaction across an MLS key store, message history and an outbox. A new provider cannot simply write key state independently and then reuse that transaction as proof of crash safety.

## Provider feasibility: not yet selected

| Candidate | Primary evidence checked | Qualification needed |
|---|---|---|
| OpenMLS | [Project book](https://book.openmls.tech/): Rust implementation with configurable crypto/storage providers; Windows x64 MSVC is a tested target | First prototype candidate, not an approved Lymora dependency or security certification |
| mls-rs | [Project README](https://github.com/awslabs/mls-rs/blob/main/README.md): Rust implementation and storage integration; explicitly reports no full third-party security audit | Alternative; document audit and integration limitations before selection |
| cisco/go-mls | [Official repository](https://github.com/cisco/go-mls) is archived | Do not assume it is a maintained RFC-9420 drop-in for the existing Go backend |

Sources checked on 2026-11-17. No provider was installed or qualified. No conclusion is made that all Go implementations are unsuitable. Pin exact versions, licenses, transitive dependencies and relevant advisories during qualification; do not select a moving default branch.

Rust integration choices include a native library, an owned helper process, or a WASM runtime. Each adds a build/runtime boundary. The prototype must compare Windows toolchain, packaging, secret exposure, IPC/FFI failure behavior and testability before recommending one. `cargo` and `rustc` were not found on the current shell PATH; no installation was attempted. Go retains application authorization; React must never receive group secrets. Do not move the application database to SQLite or enable a second production runtime under prototype approval.

## Proposed lifecycle and application rules

1. **Identity and invitation.** Bind the MLS credential and leaf keys to the already approved device identity using the provider's supported authenticated mechanisms. Do not copy the installation seed into another runtime by default. Qualify either a constrained signer integration or a separately generated, identity-certified leaf credential. Fresh join material must be scoped, validated and consumed once. Local invitation consent is required before joining; no remote command can silently enroll a device. Changing identity still requires explicit pairing and an owner-authorized remove/add.
2. **Ownership and ordering.** Preserve original-owner membership authority. Membership changes follow an owner-serialized sequence. Application revision and cryptographic epoch are distinct: authenticate their association, group identifier, intended roster and accepted predecessor using a reviewed MLS context/extension or authenticated application mechanism. Do not trust an unauthenticated outer JSON field. If the selected provider cannot enforce the mapping and role policy, stop qualification.
3. **Ordinary operation.** The owner need not be online for members to exchange messages under their currently accepted epoch. Membership changes wait for owner authorization. Deliver authenticated protocol traffic directly over approved LAN connections, with bounded retransmission and durable ordering. No cloud/account service is required at runtime. Missing predecessors pause processing; peers do not invent a new epoch to recover.
4. **Add.** Authorize the exact device key, obtain consent and create the provider-defined transition. New members receive current authorized state, not old epoch secrets or automatic history export. Existing locally stored messages remain untouched.
5. **Remove or close.** Persist the transition before sending new-epoch content. Removed devices receive no new epoch secrets. Track which remaining devices have acknowledged the transition; show pending/not-confirmed states accurately. A disconnected device cannot know a change it has not received. Do not promise simultaneous global revocation or recall of previously received/in-flight content.
6. **Delayed traffic and conflicts.** Proposed conservative policy: after accepting a removal transition, reject earlier-epoch application messages rather than silently accepting delayed old membership traffic. This may reject a legitimate delayed message; surface that outcome. Set measured bounds for skipped generations, retained epochs, payloads and pending commits. Conflicting transitions stop group sending pending resolution; never choose by timestamp or silently transfer ownership.
7. **Rejoin and retries.** Rejoin uses fresh join material and new consent. Never revive removed membership or deliver old epoch secrets. Retransmit committed ciphertext unchanged where permitted. Re-encrypting an old queued plaintext for a changed roster requires explicit review of its recipients; do not silently expand the audience. Pairing approval does not itself authorize sharing group history.
8. **Files and other group actions.** Define application protection for attachment bytes and their authenticated metadata, as well as message/edit/control payloads, before any all-group-content encryption claim. TLS-only attachment transfer is not evidence that a new MLS application layer protects files. Keep working v1 file handling; do not partially upgrade a group while silently bypassing the selected protection for attachments. Large-file streaming design is a separate reviewed integration detail, not permission for unrelated features.

## Persistence, backups and recovery: feasibility gate

[OpenMLS storage guidance](https://book.openmls.tech/user_manual/persistence.html) requires deleting consumed key material without retaining copies and protecting trusted persisted state. Putting live ratchet secrets into every JSON history snapshot, migration backup or debug log would defeat that storage requirement. OS sealing alone also does not make an old state non-replayable.

The proposed integration must satisfy all of these before production coding:

- Keep provider secrets in a separately protected store, outside ordinary history exports and exact-byte legacy backups. History may reference an opaque group-state generation, never contain the secret blob. Preserve existing plaintext-history semantics without claiming encryption at rest for messages.
- Commit the sender's advanced key state and exact ciphertext outbox before any network publication. A crash must not permit key/nonce-state reuse or retry with an expanded recipient scope.
- Commit receiver key progress together with the accepted message/dedup outcome before claiming durable acceptance. Do not acknowledge persistence merely because in-memory decryption succeeded.
- Demonstrate an explicit transaction/recovery protocol for the protected store plus JSON history. Generation references or a journal are candidates, not a proven two-file atomic commit. Fault injection must cover every write, flush, replacement and process-exit boundary. Uncertain state stops encryption and returns recovery guidance instead of rolling back a ratchet or starting empty.
- Include provider-internal writes, staging files, transaction journals and retained generations in the old-key deletion review. A design that keeps previous encrypted generations together with a reusable wrapping key has not solved key retention. Define and verify cryptographic erasure where feasible, and document limits from OS storage, SSDs and external backups; do not promise physical secure deletion.
- Do not export active ratchet state as a portable profile backup. Restored historical content can remain readable locally; joining current encrypted traffic after an incompatible restore requires an authorized fresh group context/re-invitation. Never discard messages or stable identities to recover.
- Intentional rollback of an entire closed profile is not reliably detectable without an independent trusted monotonic anchor. Ordinary generation counters and Windows OS sealing do not provide that guarantee. State the limitation and reject detectable mismatches; do not claim full rollback resistance.

If safe key persistence cannot coexist with the required JSON architecture, report the tradeoff and obtain a new decision. Do not quietly introduce SQLite, disable exact-byte history preservation, or retain old secrets while advertising forward secrecy. Local malicious recipients, compromised endpoints, availability attacks and saved plaintext remain outside stronger protection claims.

## Compatibility and future migration proposal

- Keep existing groups/history operational as current versioned groups. A future encrypted mode requires an explicit coordinated upgrade of every intended member and capability checks bound to approved identities. Never infer capabilities from unauthenticated discovery alone.
- Do not send new encrypted content through legacy group requests or fall back to v1 when negotiation fails. Unsupported members receive an accurate upgrade-required outcome, not false delivery success.
- Prepare migration against copies: preserve exact original history bytes, validate a complete candidate, and fail closed on any unsupported schema, key-store or commit failure. Never mutate actual installed profiles during development.
- A migration may add metadata but must not rotate installation identities, alter pairing approvals, delete messages/files or rewrite existing group history into fabricated encrypted records. Closed/removed/hidden states remain respected.
- Wire identifiers, history schema changes and the final bridge/storage format are deliberately not allocated yet. Those decisions depend on the prototype and require a separate concrete production design approval.

## Next task proposed for approval: disposable MLS qualification

Scope: synthetic identities and generated fixture groups in a dedicated test-only prototype directory. No real profiles, production imports, LAN listeners, settings changes, installers or releases. Dependency download/build tooling, if needed, is development-only and must be reported; no silent system toolchain installation. Runtime operation must work with the internet disconnected after dependencies are built.

| Gate | Required evidence |
|---|---|
| Provider correctness | Published vectors and available independent implementation interoperability tests; record exact versions and any omissions |
| Existing identity compatibility | Key-to-credential binding with generated Ed25519 fixtures, proof that the renderer never receives secrets, and a supported signer/certified-leaf path |
| Three-member lifecycle | Create, consent, add, text, remove, offline catch-up, close and rejoin; verify recipients and historical access |
| Adversarial behavior | Modified credentials/rosters/ciphertext, unauthorized commits, duplicates, replay, delayed messages, missing predecessors, forks and excessive skipped generations |
| Crash safety | Restart/process-exit and I/O faults around sender state/outbox and receiver state/history commits; no secret reuse, duplicate acceptance or destructive reset |
| Key retention and recovery | Inspect synthetic persisted artifacts/backups/journals, missing/corrupt/future state, mismatched generation and old-profile restoration; document unavoidable limits |
| Native Windows feasibility | Reproducible fixture build, bridge options, crash/timeout handling, bounded memory/latency and explicit offline run |
| Supply chain and review | Pinned dependency/license inventory, advisory check and documented audit gaps; no claim that passing tests substitutes for independent review |

Deliver a PASS/FAIL/NOT TESTED matrix and recommend a provider, bridge and storage approach. If a gate fails, stop and explain; do not replace MLS with custom crypto. A successful prototype leads to a concrete production integration/migration proposal for separate approval, not automatic enablement. S05 remains out of scope.

## Verification and approval state

The tested hardening is committed as `a70c7c8`; [S04 results](s04-group-security-results.md) contain the full commands and limitations. This follow-up changes documentation only. No new runtime tests or protocol guarantees are claimed. Run `git diff --check` and check local links/source references before handing back the proposal.

**Historical approval request, now granted for research only:** proceed only with the disposable MLS qualification described above. Results are linked at the top. That approval did not authorize a production provider, a new production runtime, a schema/wire change, a migration, a push or a release.
