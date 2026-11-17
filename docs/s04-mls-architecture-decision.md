# S04 MLS architecture decision: defer production integration

Date: **2026-11-17**. Design-only follow-up to the [feasibility report](s04-mls-feasibility-report.md). Tested research committed locally on `dev` as **`f9761057b5f6982870798aec73ed1ddc86f88072`**; production hardening remains **`a70c7c8`**. Neither was pushed in this task. This document is a conditional architecture proposal, not an enabled feature, reviewed wire specification or implementation approval.

## Decision and immediate scope

**Defer production MLS. Retain existing authenticated TLS groups, signed original-owner membership and explicit S02 pairing.** The extra identity policy, sequencing, secret storage, crash recovery, attachment and packaging work is substantial for today's directly connected groups of up to 32 devices. Prototype cryptographic performance is adequate; correctness and operating cost are the blockers.

The owner explicitly instructed deferral if complexity is substantial. Apply that condition now: close this design task, keep MLS research isolated and put **S05 trust/security controls next in the queue**. The same request says to stop after this report before further implementation, so S05 has a handoff plan only. No weeks-long integration effort, new protocol, database migration or S05 implementation starts automatically.

Reopen MLS only for a concrete requirement such as payload protection across untrusted store-and-forward relays or a separately reviewed application group-ratchet threat model. TLS already protects current device-to-device transport; MLS is not a prerequisite for honestly documenting that behavior.

## Current evidence, unchanged

| Boundary | Source evidence |
|---|---|
| Stable installation identity | `electron/src/deviceIdentity.ts`; owned Go startup handoff in `electron/src/main.ts`; `backend-go/internal/security/identity.go` |
| Explicit local pairing/approval generation | `security/trust_policy.go::approved/ApprovalToken/ScheduleReviewed`, `store.go`; version-2 trust records |
| TLS admission/actor binding | `security/tls.go`, `manager.go::CheckIncoming`, `groups.go::GroupActor` |
| Original-owner signatures and membership revisions | `security/groups.go::SignGroup/ValidateGroup`; `messaging/group_management.go::ManageGroup/reviseGroup` |
| Checked single-history-file commit | `storage/history_transaction.go`, `snapshot_write.go`, `replace_history_windows.go`; schema 4 |
| Existing-path group hardening | [S04 results](s04-group-security-results.md), `a70c7c8` |
| Isolated MLS evidence | `research/s04-mls/`: 16 Rust + 4 Go scenarios, restart/kill experiments, one public vector and measured Windows helper |

No current shared MLS epoch key exists in production. Current history/attachments remain plaintext at rest. The baseline audit is retained; this decision does not relabel F04 as fully implemented or certify current security.

## Conditional future architecture

Preserve Go as the application authorization and durable-transaction authority. Use a separately packaged, Go-owned OpenMLS helper as the evaluated candidate, not a renderer module. OpenMLS supplies protocol cryptography; Lymora supplies credential validation, owner policy and delivery. The [MLS architecture](https://www.rfc-editor.org/rfc/rfc9750.html) leaves application integration responsibilities; it does not require a cloud service.

```mermaid
flowchart LR
  UI[Existing renderer and typed local API] --> Go[Go authorization and group coordinator]
  Go <--> MLS[Owned OpenMLS helper: candidate state only]
  Go <--> Store[Single authoritative protected group commit unit]
  Go <--> LAN[Existing approved TLS LAN transport]
  Store --> View[Rebuildable history view]
```

This diagram describes a future candidate only. No APIs, file paths, protocol numbers or schema versions are allocated. The helper would inherit only anonymous owned pipes, bounded requests and necessary process resources. Go must verify helper path/build identity and protocol version and handle death/timeouts. Raw key material must never reach the renderer, URLs, argv, environment or logs. Go/helper share a trusted endpoint boundary; this is not protection against same-user malware or a process sandbox.

## 1. MLS identity and consent binding

Proposed policy, requiring separate wire/credential review:

1. Preserve the stable Ed25519 installation key and its existing `device-v1-` derivation. A peer name, IP address, MLS BasicCredential string or newly supplied public key is never a trust root.
2. Go resolves every remote identity against its **current locally paired record**: saved public key derives the same device ID, verification is paired, the record is not revoked and its approval generation is current. Never auto-import the owner's trust into another member's pairing store. All intended members must satisfy existing local group policy before admission.
3. Generate a fresh MLS leaf signing key and HPKE join material for the group instance. A constrained existing-identity signer authorizes a versioned leaf-binding record containing application purpose, group-instance ID, stable device ID/key, MLS leaf signature key/algorithm and binding generation. Encode deterministically using a reviewed standard codec; do not sign arbitrary renderer strings or copy the installation seed to Rust.
4. The leaf credential carries that device-signed binding. Go verifies it against the pinned installation key and checks it exactly matches the signature key validated by MLS. Neither MLS signature validity nor the device attestation by itself grants membership. Include credential/binding digests in the owner-authorized roster. Required credential representation/capability handling must be qualified against the provider and other implementations.
5. A separate, expiring one-use join-consent record binds the **final KeyPackage reference**, group instance, owner key, invitation nonce and expected roster revision. This avoids putting a KeyPackage hash inside a credential that is itself part of that package. Only a locally accepted invitation can produce join consent. The owner may queue an offline Welcome only after that consent is durably recorded and the referenced package is valid/unconsumed.
6. Pairing generations are **local authorization guards**, not a group-wide value. Do not publish private pairing tokens or assume every member shares one token. Persist the locally reviewed generations with pending operations; revalidate before commit and dispatch. Re-pairing the same device pauses old work for explicit review; an identity change requires a new paired key and owner remove/add, never retargeting an old invitation or queued message.

Application messages would bind group instance, accepted membership-head digest, content type and message ID through provider-authenticated metadata. The verified MLS sender/credential must match the authorized sender, not merely the connection that delivered bytes. Version/capability negotiation and any relay sender distinction require an explicit future review. No production device-binding certificate or signing API has been implemented by the prototype.

## 2. Owner authorization

| Action | Proposed authority and admission rule |
|---|---|
| Create | Local device creates a new group instance and immutable original-owner identity; remote peers cannot create it on another installation without consent |
| Invite/add | Owner only; exact paired device key + fresh package + explicit invitee consent + expected current revision |
| Remove/close/rename | Original owner only; authenticate exact intended delta; exclude replacement/unknown keys; no implicit owner transfer |
| Change membership/advance authoritative control epoch | Original owner is the sole committer/sequencer; validate all staged proposals against its authorized decision before merge |
| Refresh a member leaf key | Member can request its own authenticated Update; owner sequences/commits it. No permission to add/remove others or replace the owner |
| Leave | Member may stop local sending and submit an authenticated self-leave request. Owner commits removal; show pending until confirmed, not globally completed |
| Ordinary message/file | Current authorized member with valid credential, accepted epoch and current local pairing policy; files need separate complete payload protection |
| Lost/blocked owner | Pause privileged changes; preserve local history. No election, timestamp-based owner replacement or automatic rekey. Explicitly create/reinvite into a new group if the original owner cannot recover |

MLS permits valid member commits beyond this owner model. Therefore the adapter must inspect verified staged commits/proposals **before** merging. Reject direct non-owner commits, unapproved external joins/commits, unsupported proposal types and all roster/key changes without an exact owner decision. Do not weaken the rule merely because OpenMLS cryptographic validation succeeds. The provider's [staged-processing API](https://book.openmls.tech/user_manual/processing.html) supports policy inspection; the production adapter still needs tests proving no tentative write escapes.

Owner serialization makes administration unavailable while the owner is offline. Current-epoch messaging may continue only while provider state and local authorization permit it; pending update/commit state can pause sends. Recovery after a key compromise is not instantaneous and may wait for the owner. This availability tradeoff is intentional, not hidden behind an always-successful indicator.

## 3. Membership ordering and conflict rules

Keep distinct counters: **application control revision**, **MLS epoch**, and **local durable generation**. A rename may change application metadata without a new cryptographic epoch; a key update may advance an epoch without changing the roster. A close action is terminal application policy and must not rely on the owner committing its own removal.

Each owner-authorized transition binds a unique operation ID, group instance, previous decision digest, expected control revision/MLS epoch, exact action/roster/bindings, and the digest of the **actual serialized MLS commit** when one exists. Generate/validate the MLS commit first, then sign the authorization for those bytes. Do not introduce a circular commitment by placing that final authorization's digest inside the very commit it signs. Any metadata included in MLS itself must have a separately defined acyclic encoding. This is an application authorization-envelope proposal, not a new cryptographic primitive or an approved wire format.

| Arrival/condition | Deterministic proposed result |
|---|---|
| Next expected revision, exact predecessor and valid owner/MLS data | Validate staged transition and consent; commit atomically, then publish/acknowledge |
| Same operation/revision/digest already applied | Return saved outcome; never reapply or rotate twice |
| Same operation ID or revision with different digest | Mark conflict, preserve both bounded evidence records; pause group sending/control changes |
| Older already superseded transition | Reject as stale or return retained result; never change current state |
| Future revision/epoch with missing predecessor | Bounded buffer/request missing authenticated chain; do not advance by trusting the largest counter |
| Two simultaneous administrative requests | Owner serializes under one group lock; first accepted expected revision wins, second gets stale-state outcome and needs renewed review |
| Owner produces two signed children of one predecessor | Equivocation/fork, not an honest tie. Freeze once detectable; no lexical-hash, arrival-time or timestamp winner |
| Non-owner valid MLS commit | Reject as unauthorized even if the provider could merge it |
| Old-epoch application after accepted transition | Conservative rejection; do not restore old epoch keys to improve delivery |

Retain bounded operation outcomes and commit-chain references across restart. Newest messages must not be retroactively included in destructive controls. S03's direct clear ledger and scopes remain intact; new group actions need their own explicit scope/transaction review rather than silently reusing or bypassing that service.

No pure offline scheme can promise every partition sees the same owner decision immediately. Signed predecessor chains detect conflicting histories when compared; they do not prevent a malicious owner from temporarily isolating two partitions. Full consensus/quorum or always-online witnesses are not part of this proposal. Limits for chain retention, queued bytes and future-message buffering must be measured and reviewed before implementation; exceeding them pauses recovery, never deletes history to make room silently.

## 4. Durable key/history storage

### Alternatives and selected conditional direction

| Storage approach | Decision |
|---|---|
| Put raw/DPAPI-wrapped MLS secrets into every ordinary history snapshot/backup | Reject: retains consumed secrets and creates unsafe restore expectations |
| Independently replace history JSON and a key file | Reject: two individually atomic replacements do not form one transaction |
| Adopt SQLite/another database | Not authorized; would need a separate migration and storage decision |
| Dedicated, single authoritative protected commit unit for each future MLS group | Candidate for design qualification only; retains JSON serialization but is a significant new storage boundary |

The candidate unit contains, together: provider state, stable group/owner/credential references, control head/epoch, local generation, exact pending ciphertext/outcomes, dedup state, accepted group history and scoped local actions. OS-protect/authenticate the complete logical unit so an attacker cannot mix a provider blob from one generation with application state from another. The Go-owned bridge may need sensitive serialization in trusted process memory; prohibit log/renderer exposure and review buffer copies explicitly. Use established OS/provider protection, not a new encryption scheme.

Existing direct/v1-group history stays authoritative in schema-4 JSON. For a **new opt-in MLS group only**, the protected unit is authoritative; an existing-style history view would be a generation-tagged, rebuildable projection, not a second independently writable source of truth. This requires storage/API work and is not approved just because the format is JSON. Full-history rewrites may be too expensive at scale; compaction/incremental designs would need another correctness review. No performance claim from the small protocol prototype covers this storage design.

### Proposed transaction sequence

1. Serialize operations per group and acquire the current local authorization snapshot. Validate expected generation, current pairing, owner/roster/epoch and payload bounds. Process all provider mutations in an isolated candidate storage overlay; no live ratchet or history publication yet.
2. Validate the candidate as one unit. Sender advance **and exact ciphertext outbox** are included; receiver advance **and accepted plaintext/dedup/outcome** are included. Administrative decisions and sequence outcomes participate in the same unit. Recheck authorization before accepting the candidate; trust changes invalidate unfinished work.
3. Seal the complete candidate using the reviewed OS-protection adapter. Write a new same-volume temporary file, check complete writes, flush and close. Never write unprotected private state to temporary files or use the prototype's manual snapshots as this transaction.
4. Replace the authoritative unit with checked OS primitives and all required durability barriers. Treat any uncertainty after possible replacement as a blocked state: no old-generation flush, resend, ACK or automatic rollback. Windows [buffer flushing](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers) and [replacement semantics](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew) need explicit fault tests; API success is not a power-loss certificate for drive firmware.
5. Only after confirmed commit may the helper publish its new live state and the coordinator dispatch saved ciphertext, show durable completion or send a persistence ACK. If the helper dies after disk commit, reload the committed unit; do not re-run encryption from a remembered earlier generation.
6. On restart, authenticate and validate the committed unit and its references. Rebuild projections from it. Corrupt/future/missing or conflicting state blocks MLS startup/sends and preserves bytes. No empty key store, silent reset or automatic "last good" active ratchet recovery. A valid unacknowledged ciphertext can be retransmitted exactly; changed recipients/plaintext require a new explicitly authorized operation.

This is an invariant/transaction proposal, **not a proven crash-safe implementation**. Integration must prove isolation of provider-internal writes, serialization copies, file replacement failures, projection rebuild and every ACK/publication boundary. Existing `historyTransaction` handles one current history snapshot; it cannot be reused unchanged as a two-store transaction or as proof that this candidate is safe.

### Rollback, deletion and backups: unresolved hard limits

Authenticated generations detect corruption and inconsistent partial restores, but **a complete valid older profile can restore both the state and its counters**. Current-user DPAPI is not a monotonic trusted anchor. Complete malicious rollback cannot be guaranteed detectable with only local rollbackable files. TPM-backed monotonic/witness-based designs would impose new platform/availability requirements and need separate research; no such capability is assumed.

The [OpenMLS persistence contract](https://book.openmls.tech/user_manual/persistence.html) requires attention to deleted key material and trusted stored state. Replace/delete operations, journals, sealed old generations, system backups and crash dumps can retain keys. A reusable wrapping key plus old encrypted snapshots does not prove erasure. Do not claim physical secure deletion or full forward secrecy against restored endpoint backups. A reviewed per-generation key/deletion design is still an open gate, not solved by this single-unit proposal.

Ordinary user-facing history exports/backups must omit active ratchet state; any private-state recovery copy needs an explicit, restrictive policy and cannot silently resume a past ratchet. Keep messages readable locally where valid history survives; active participation after lost/incompatible MLS state requires fresh owner-approved rejoin. Historical plaintext on an endpoint remains exposed if that endpoint is compromised regardless of discarded transport keys.

**Result:** the request to prevent *all* rollback cannot be met under current constraints. The design promises only fail-closed handling of detectable corruption/mismatches once implemented and tested. This unresolved storage/erasure boundary is a principal reason for deferral.

## 5. Offline recovery

- A disconnected member retains its last accepted state and pending exact ciphertext. Reconnect authenticates the same paired installation key and compares group instance, control head and epoch over the approved transport.
- Replay retained owner-authorized transitions from the exact known predecessor, validating each before merge. Accept duplicate outcomes idempotently; buffer bounded future traffic until gaps close. Another paired current member may carry original authenticated control bytes, but cannot replace the original author or invent a missing state. Initial implementation can restrict recovery delivery to the owner to simplify policy.
- Missing required chain, key corruption, expired/unavailable join material or detected fork pauses active participation. Preserve history; require owner-reviewed fresh leaf/package/consent and rejoin. Do not copy an old live key store from another PC or reset sequence counters.
- Removal learned on reconnect makes the device inactive. Fresh rejoin grants only current authorized epochs; previously received messages remain local. A key-replaced device is a new principal, not an address alias. A blocked identity remains blocked locally even if a remote roster includes it.
- Owner offline/lost means administrative recovery may be unavailable. Explain that fact; do not silently elect another owner or claim synchronized revocation. Instant global deletion/removal is not a guarantee.

## 6. Compatibility, migration and rollback procedures

**Coexistence:** current TLS groups and hypothetical MLS groups are separate explicit modes/instances. A new client may keep using existing TLS groups with truthful labeling. An MLS group's operation must not be copied into a legacy path on failure. Require identity-bound capability confirmation from all intended members before creating the new instance. An older client can still use compatible existing functionality but cannot join an unsupported MLS group; show upgrade-required, not a successful send. No production capability, version or UI is added now.

**Migration safeguards:** prefer an explicit new MLS group referencing the old transcript read-only, rather than converting active keys/history in place. Preserve old IDs, signed membership, clear ledgers, local overlays, attachments, stable identity and pairing. Do not export past plaintext to newly admitted members. Preparation uses generated/copied fixtures; future real migration needs a closed-app preservation plan and separate owner approval. Validate a complete candidate before publication and preserve exact original legacy bytes without adding new ratchet state to legacy backups. Partial preparation grants no membership and must not start a writer against failed storage.

**Safe rollback policy:** before MLS activation/network publication, cancel an unpublished candidate and retain the unchanged old group. After any MLS publication, do **not** restore an earlier active ratchet, downgrade that group to TLS or reinterpret ciphertext as legacy traffic. Disable further MLS sending and preserve evidence/history; recover committed current state if validated, or explicitly rejoin/create a fresh instance. An older executable must not write a newer profile; software rollback is not ratchet rollback. There is no implemented one-click reversible migration.

Mixed-mode attachment sending, edits, replies, schedules, retries and group deletion require explicit tests before an all-group-content encryption claim. Current file handling is preserved during deferral; it is not evidence of future MLS file protection.

## 7. Threat model and claim boundaries

| Threat | Intended boundary if a future implementation passes its gates | Limit |
|---|---|---|
| LAN spoofing/tampering | Existing paired TLS admission plus verified MLS ciphertext/sender | Discovery/name/address is untrusted; users must genuinely compare pairing codes |
| Credential/key substitution | Exact stable-key/leaf/group binding, current local pairing and explicit consent | Compromised stable owner/device keys can authorize harmful actions; no certified human identity |
| Ordinary member privilege escalation | Owner authorization over exact transition; inspect staged content before durable merge | MLS validation alone is insufficient; malicious original owner is trusted for administration |
| Duplicate/delayed/out-of-order operations | Persisted outcomes, exact predecessor checks, scoped actions and bounded queues | Intentional fresh authorized resends and new valid destructive actions are different from protocol replay |
| Conflicting owner histories | Compare signed predecessor heads and freeze detectable forks | No instantaneous partition-wide consensus or guaranteed availability |
| Removed member | No new epoch secrets after accepted removal; fresh consent for rejoin | Uninformed offline senders and saved/past plaintext cannot be recalled |
| Process crash/corrupt storage | Joint commit boundary, fail-closed restart, immutable pending ciphertext | Not yet implemented/proven; hardware power failure tests required |
| Complete profile rollback | Detect only inconsistencies with independent retained evidence | Local files/DPAPI alone cannot guarantee prevention; explicit unsatisfied requirement |
| Endpoint/same-user malware/backup theft | Minimize key exposure; OS protection and bounded IPC | No protection while attacker controls an authorized endpoint; no broad at-rest/history secrecy claim |
| Untrusted future relay | MLS payload protection could add value beyond per-hop TLS | Relay mode, metadata exposure, offline quotas and file coverage not implemented |

The MLS standard describes conditional group-key security; [RFC 9420](https://www.rfc-editor.org/rfc/rfc9420.html) is not proof of a particular application's guarantees. Production today must still be described as paired TLS with signed membership, not MLS-based group E2EE. No independent integration certification, full rollback prevention, secure deletion or post-compromise recovery is claimed here.

## 8. Dependency, licensing and packaging gates

OpenMLS 0.9.2 is the **research** candidate, not a forever-approved production pin. The committed lockfile and [feasibility dependency review](s04-mls-feasibility-report.md#dependency-and-security-review) record 194 external package entries including build/other-target records. Preserve exact versions/checksums and reproduce from a controlled offline cache; recheck upstream maintenance/advisories before any new qualification.

- OpenMLS is MIT; the evaluated graph also includes MPL-2.0 HPKE components and other licenses. Review exact distributed artifacts/notices/source obligations, not just the top-level license.
- Known graph risks include `crypto-bigint` 0.5.5, `libcrux-kem` 0.0.9 and unmaintained `proc-macro-error2` 2.0.1. The prototype used suite 1, but that is not a complete vulnerability reachability analysis. Resolve/update/minimize or explicitly review each exception; no blanket "unused" waiver.
- OpenMLS has published audit history and subsequent security fixes; that does not audit this bridge, protected-store implementation or Lymora policy. Prior advisories, including [removed-state behavior](https://github.com/openmls/openmls/security/advisories/GHSA-94v4-rg25-x625), demonstrate why lifecycle/regression and mixed-version review remain necessary.
- The Windows x64 helper compiled with Rust/MSVC and an existing Go 1.25 parent. Production would add native build provenance, architecture-specific packaging, license notices, binary integrity/version checks, updater inclusion and child shutdown/recovery. Test a clean installed Windows machine, not only this developer toolchain.
- No need for runtime internet service; dependency downloads are a build activity. No runtime dependency, toolchain or installer settings change is approved now. Do not weaken backend architecture tests to hide a new import or add a database without separate approval.

## 9. Required acceptance and failure matrix

All future tests use disposable identities/profiles first. The following are requirements, **not new passing results**; the committed prototype passes only the narrower cases in its report.

| Gate | Required cases and pass criteria |
|---|---|
| Identity/consent | Substituted stable key, leaf, group instance, package, owner and binding generation rejected; expired/reused nonce/package refused; pending/legacy/blocked/re-paired devices do not auto-enroll; no seed leaves existing owner boundary |
| Role and sequencing | Non-owner add/remove/commit/external join rejected before any visible mutation; valid own update follows owner sequencing; simultaneous expected-revision requests have one winner; signed forks freeze; close never reopens |
| Atomicity/power loss | Inject short write, disk full, denied access, flush/close/replacement/final-barrier errors, helper death and process kill at every candidate/commit/ACK/dispatch boundary; either valid old unpublished state or valid new committed state, otherwise blocked; no false durable ACK or ratchet reuse |
| Storage integrity/rollback | Corrupt/future/missing/partially restored units, mixed generation history/provider state, duplicate authoritative units, OS protection failure and whole-profile rollback; preserve all bytes/history; explicitly report undetectable complete rollback rather than fake a pass |
| Removal/rejoin | Offline removed client and malicious replacement key cannot enter a newly accepted epoch; newer messages unaffected by delayed actions; fresh rejoin gets no old epoch secrets; past local history retained |
| Offline/order/reconnect | Multiple missed commits, duplicate/reordered controls, lost predecessor, queue-limit exhaustion, owner outage, reconnection after restart/re-pair and permanently lost state; bounded work and truthful pending/recovery outcomes |
| Provider/IPC/supply chain | Published full vectors, independently run cross-provider interop, malformed-input fuzzing, mutation isolation on rejected messages, signer/credential inspection, binary/version mismatch, helper timeout, logs/crash-dump exposure review, license/advisory inventory |
| Product/version/migration | Old/new peers, group mode confusion, all actual message/file/edit/reply/schedule/retry paths, exact-byte legacy preservation, failed preparation, unsupported schema/installer downgrade, both themes/accessibility and truthful indicators |
| Physical release gate | Packaged three-PC Windows pilot with restarts/offline/remove/rejoin and controlled hardware interruption; no production rollout before independent security review and explicit release approval |

Application acceptance also requires agreed message/file/queue limits and measured history-size performance. No TLS fallback is a successful recovery result for an MLS group. No test should access installed data or relax original-key pairing rules to get a green result.

## 10. Complexity and conditional roadmap

Engineering judgment, not a quotation or schedule: **high complexity, roughly 8–14 full-time engineer-weeks plus external review/coordination**, assuming one engineer familiar with this codebase and the evaluated helper direction. Identity/authorization and sequencing are medium-to-high complexity; protected transactional storage/deletion/recovery is very high; file coverage, migration, packaging and adversarial testing are each substantial. Requiring reliable complete-profile anti-rollback or a different storage engine can increase scope or make the current constraints infeasible. Cryptographic prototype timings do not reduce those risks.

This is a decision estimate to explain **deferral**, not authorization to spend those weeks.

| Phase, only if explicitly reopened | Acceptance gate before proceeding |
|---|---|
| A. Product/security decision and bounded design | Named user requirement justifies benefit over TLS; agree owner availability, historical access and rollback limits; resolve or reject storage proposal and dependency risks |
| B. Storage/identity qualification | Test-only joint commit store and leaf-binding/owner policy pass vectors, faults and independent design review; no UI or real migration |
| C. Disabled development integration | Separate approved implementation; all payload/file/control paths and mixed-version denial tested with synthetic groups; no automatic activation |
| D. Opt-in migration and packaged pilot | Validated copy-first plan, exact-byte preservation, physical Windows tests, recovery runbook, no old-ratchet restore; independent security review |
| E. Release decision | Explicit owner approval, honest claim/UI review, installer/dependency evidence and operating support plan; never silent enablement |

Unresolved decisions: reliable key erasure with recoverable crash state; handling full-profile rollback; exact credential/authorization encoding and provider capability enforcement; all-payload/file design; safe history projection/compaction; trusted bridge/OS adapter; dependency acceptance; offline chain retention limits and owner-loss operation. These are reasons **not** to approve production integration now.

## S05 handoff and verification of this design step

Continue the feature roadmap with [S05's scoped handoff](s05-trust-controls-handoff.md), preserving existing S02 work. Do not rebuild its known-device list, pending requests, code comparison, verification state or block/reset behavior on the assumption they are missing. First inspect the exact remaining gaps and choose one small implementation slice; this report does not implement it.

This follow-up changes documentation only. Check local links, source references, `git diff --check`, and compare all product/research sources against `f976105`. Prior runtime evidence remains 16 Rust scenarios, 4 Go bridge tests, Clippy/format/vet and full production Go tests; no new runtime run is claimed for architecture prose. No installed profile, production key/trust/history, encryption, messaging, dependency or UI changed. New design documents remain uncommitted for review; no push/merge/release.

**Progress:** F37 defect fixed (broader reliability partial), S01 verified, S02 implemented, S03 implemented, S04 hardening + isolated feasibility committed; MLS production **DEFERRED** after lifecycle review. F04 stays PARTIAL with explicit scope/limits; counts remain 5 implemented, 23 partial, 9 missing, 0 broken. S05 is next, implementation not started.
