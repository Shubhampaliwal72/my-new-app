# S02 — Explicit Device Pairing: design for approval

**Status: the owner approved all three policy/migration choices and S02 implementation on 2026-11-16.** The design below records that approved proposal; implementation and verification results are in `feature-progress.md`. S01 tests/progress were committed locally on `main` as `abbd11a`. This covers S02/F02 and only the UI, persistence and compatibility changes necessary to enforce pairing. It does not implement broader F05/F07 features, group encryption, a new database or any website changes.

## Current evidence and precise gap

| Existing code | Actual behavior |
|---|---|
| `internal/security/pairing.go`, `pairing_state.go` | `StartPair`, `Confirm`, `Cancel`, transcript comparison, two-minute expiry, both signatures and durable trust exchange already exist. `StartConnect` records the initiator's approval immediately; it does not require that user to compare fingerprints. Reuse these foundations after review, rather than building another pairing engine. |
| `internal/security/control.go` | Protected local `/api/security` exposes sessions, fingerprints, candidates and pairing actions. It is inside the existing local token/origin boundary. |
| `internal/security/automatic.go`, `store.go` | `DeviceFor` can call `learnDevice`; first contact saves a key without user approval. There is no durable distinction between an automatically learned key and a mutually approved one. |
| `internal/security/tls.go`, `manager.go` | Production `Dial/Accept` use `lymora-direct/1`; `automaticExchange` can save new keys before admitting application frames. `guard` directly checks the contact map. A React-only restriction or changing `Trusted` alone would leave bypasses. |
| `internal/security/groups.go` | `GroupReady` calls `learnExpectedDevice` for missing member keys. A signed member identity currently permits automatic key learning; it must not bypass a future explicit pairing policy. |
| `frontend/src/features/security/{api.ts,SecurityCenter.tsx}` | The active UI exposes known keys and block/reset actions. Its types discard session/fingerprint status; there is no normal pending-request/compare/approve workflow. |

Previous status: **PARTIAL**. Current implementation status remains **PARTIAL**; design alone does not complete pairing.

Baseline verification: `go test ./internal/security -count=1 -v -timeout=120s` passed all **20** existing tests. Both explicit-pairing and automatic-first-contact tests pass: this proves the two paths coexist, not that production already requires pairing. The approval-gated behavior below has not been implemented or tested.

## Recommended experience

1. A discovered device remains visible without becoming trusted. Opening its chat keeps saved history readable. Unknown/legacy devices show **Review device** rather than silently sending.
2. An explicit **Pair device** action opens the existing shared Dialog. Both PCs show the device name as unverified, a consistently grouped comparison code from the existing transcript, and full fingerprints in details. Compare the code directly with the other person through an independently trusted channel before confirming. Requesting a connection alone does not mark a device verified.
3. Both sides explicitly confirm the current comparison. Show **Waiting for the other PC** while pending. No message/file/group/control traffic is accepted until the local policy and mutual exchange have completed.
4. Incoming requests expose **Compare and approve**, **Decline**, and **Block device**. Decline cancels that request without silently approving it later. Block persists for that public-key identity and closes its connections. A changed/new key remains a different identity; a local block cannot prevent a malicious device generating new identities, so request limits still matter.
5. On success, save approval before showing **Paired**. Subsequent connections verify the saved key without prompting again. Distinguish mutual approval from independently comparing codes; any verification notice must describe the actual completed checks.
6. Expired/cancelled/failed requests show one actionable status and permit a fresh explicit attempt. Pending handshakes expire after the existing two minutes and are cancelled on restart; no expiry or restart ever grants approval. Persist approvals, blocks and revoked/reset states, not live network sockets.

Use current Dialog, buttons, notifications, theme tokens and keyboard/focus patterns. Put requests/devices in existing Privacy/Device privacy and a compact conversation action/status. Present one request at a time with a visible queue/count; no repeated modal steals. Extend the existing security provider/status polling with bounded refresh while pairing is active and cleanup on unmount. Preserve one STOMP connection; polling must never start pairing or grant trust.

## Authorization model

Keep verification state separate from block/revoke state. Proposed durable verification values are `legacy-unverified` and `paired`; unknown/pending requests are bounded transient sessions. Retain comparison confirmation metadata only after success; no private seed is added to trust records.

| State | History/discovery | Pairing controls | Application traffic |
|---|---|---|---|
| Unknown / pending | Visible/readable locally | Explicit bounded request/review; cancellation/expiry | Denied |
| Existing key, legacy-unverified | Preserve key, conversation links and history | Re-approve the same pinned key; never relink a changed key implicitly | Denied until approved |
| Paired, not blocked | Existing history and routing | Details/revoke/block | Allowed only with pinned-key TLS and existing receiver authorization |
| Blocked / revoked | History remains readable | Explicit unblock/review only; remote requests cannot clear a block | Denied; active connections closed |
| Reset old key | Preserve blocked old identity/history | Explicit new pairing and chosen conversation link | Denied until replacement approved; no background retargeting |

Unblocking must not fabricate fingerprint verification or silently approve a legacy key. Preserve prior valid pairing metadata only when its key/policy remains valid; reset/revoke-trust requires a new pairing. Keep block and revoke-trust distinctions clear in the existing UI.

Enforce the policy centrally in Go, then cover every admission/use path: `DeviceFor`, `Bind/BindRetry/CheckBound`, `Dial`, `Accept`, `guard`, `CheckIncoming`, automatic learning, and group key acquisition. Discovery/probes may exchange only existing bounded discovery metadata, never messages/files or trust decisions. Signatures, display names, IP addresses and group membership alone do not approve a peer. The `OnVerified` callback must no longer run for an unapproved route/key.

Pending peers cannot send text, typing/read/delivery events, attachments, group invitations/updates/messages or remote CLEAR_CHAT. Previously delivered local history remains available. After approval, preserve existing per-feature authorization; pairing is not permission to rewrite another sender's messages or administer a group.

## Safe trust migration — requires explicit approval

The current `trust-v1.json` has no reliable provenance field. Even a formerly manually paired record cannot be distinguished from TOFU solely from that file. **Do not infer verified identity from its existence.**

Recommendation:

- Keep the filename/location and identity files stable, but introduce a **version-2 trust-file format** carrying verification metadata. This is separate from schema-3 `messengerdb.json`; history, attachments, schedules, groups and private identity are not migrated or deleted.
- Validate the entire v1 file and retain its exact bytes in an exclusive, checked `trust-v1.json.before-explicit-pairing-v2.bak` before writing v2 atomically. Never replace an existing backup; invalid/unreadable/future trust data or backup failure stops security startup without replacing the original.
- Retain every public key, fingerprint, block/revocation flag and conversation link. Mark all previously accepted v1 keys `legacy-unverified`. Show why review is required; block/revoke/reset records remain restrictive. No automatic "approve all" and no silent promotion based on old sessions or IP/name.
- Require re-approval of the same retained key on both PCs. If a key changes, keep the old conversation binding protected and require the existing explicit reset/link flow plus fresh pairing. Background retry must never rebind a queued recipient to a new key.
- Pending sends/schedules stay identity-bound and visible. Prevent automatic transmission during re-verification; after pairing, require an explicit retry/resume for pre-migration pending work rather than unexpectedly replaying it. Preserve stored timestamps/expiry and existing delivery status semantics. Document group members requiring review without silently changing group membership.
- A migration error never starts an empty trust store. Test repeat/restart behavior and partial-write/backup failures using fixtures, without operating on installed profiles.

**User-visible tradeoff:** existing offices will need to re-approve saved devices. Some queued work and group conversations will pause until required devices are reviewed. This intentional change needs approval before implementation.

## Compatibility and rollback decision

Recommendation: coordinate upgrades on both PCs. Use versioned TLS policy identifiers (proposed `lymora-pair/2` and `lymora-data/4`) so older automatic-trust builds cannot satisfy the new policy by speaking the old application ALPN. Reuse TLS 1.3, existing Ed25519 keys and the current pairing transcript/signature construction after protocol review; do not introduce a cipher, new crypto dependency or group E2EE scheme.

The application message-envelope version can remain **3** if its encoding is unchanged; the versioned ALPN advertises the changed admission policy separately. Pairing hello/capability checks must identify the new policy and bind the exchange to its negotiated version, keys, nonces and roles. The exact wire changes must be recorded and tested before rollout, not inferred from labels. Do not advertise the new protocols until the implementation passes.

Reject old `lymora-direct/1`, old data admission, unsupported pairing capabilities and plaintext/TLS downgrades on production application paths, even for a previously saved key. Provide "Update Lymora on both PCs" guidance. Retain harmless discovery separately where safe. Do not add a hidden auto-trust compatibility switch or silently fall back.

Older code's existing `file.Version != 1` check will refuse the proposed v2 trust file. Do not restore v1 trust merely to bypass that check. Downgrading the binary or deliberately restoring a pre-migration snapshot can restore its old TOFU policy; new code cannot control an older executable. Any rollback must be a separately reviewed, closed-app, copy-preserving operation. Keep the backup as recovery evidence, not an automatic downgrade button.

## Pairing correctness work to complete after approval

- Reuse request deduplication and add per-key arbitration once TLS identifies the peer. Simultaneous requests must converge on one active transcript/dialog; choose a deterministic winning session when both requests are in flight. A decision for a cancelled/old transcript cannot authorize the winner automatically.
- Review the existing acknowledgement failure path. A stale failed attempt must not revoke a newer successfully paired session. Serialize commits by peer/session revision; after interrupted confirmation, fail closed and allow explicit re-pair without deleting history.
- A blocked peer must be refused on the pairing path too; `finishPair` must not silently clear persisted blocking. Permit explicit local unblocking/review only.
- Bind confirmation to the actual TLS key/transcript and an explicit conversation selection. No display-name-based or arbitrary auto-linking of an unrelated conversation.
- Keep request-count, source-rate, frame-size and expiry bounds. Block pending unknown keys using their presented public identity without treating that record as approved. Never let repeated requests exhaust durable storage or create unbounded dialogs.

## Files/modules expected to change after approval

- Go security: `store.go`, `manager.go`, `tls.go`, `automatic.go`, `pairing.go`, `pairing_state.go`, `control.go`, `groups.go`, `routing.go`; keep shared policy checks small rather than duplicating predicates.
- Go composition/domain/transport callers only where necessary to surface typed pending/compatibility states and preserve identity-bound queued work. Inspect receiving CLEAR_CHAT and group paths as security gates; do not add new destructive actions.
- React: `features/security/api.ts`, `SecurityCenter.tsx`, existing security styles and conversation/header/composer integration; shared Dialog/notifications stay in use. Status comes from the backend, not client-only flags.
- Tests: security/pairing/migration/adversarial fixtures, protected production composition, pending direct/group/file/control negative cases, API/renderer interactions and frontend build checks. Update existing automatic-trust success expectations explicitly to new refusal tests; do not silently remove coverage.
- Docs: current security policy, protocol/office-upgrade guidance, recovery and feature progress. No website changes or release publication.

## Acceptance tests and release boundaries

1. Two unknown PCs cannot send application traffic; each approval alone is insufficient. Both code confirmations and durable mutual completion permit pinned TLS communication.
2. Decline, block, expiry, restart, simultaneous requests, repeated clicks, stale confirmations and interrupted acknowledgements cannot grant trust or revoke a later valid pairing incorrectly.
3. Forged/replayed proofs, swapped keys/roles/nonces, changed conversation links, blocked keys, TLS 1.2/plaintext and old automatic ALPN attempts fail closed.
4. Migration preserves exact v1 backup bytes and every history/key/link/block record; future/corrupt/read-locked files and write/sync/rename/backup failures do not reset state. Repeat migration/restart does not approve legacy keys. Old reader refuses the version-2 file.
5. Direct/group/schedule/retry/file and remote-clear paths cannot bypass policy through automatic learning, pre-existing member IDs, old pooled connections or UI omission. Saved history stays readable; pre-migration work needs explicit retry/resume.
6. Shared UI shows correct pending/waiting/paired/error states; comparison codes/fingerprints are keyboard accessible; errors and expiry restore focus; light/dark/small-window/reduced-motion behavior remains usable. No seed/private key in API/logs/notice text.
7. Run relevant Go tests/vet/build, frontend/desktop type/tests, security/native/renderer checks and production frontend build. Track the existing unrelated versioning fixture failure rather than hiding it. Physical two-PC and packaged office-upgrade checks remain separate manual gates.

No independent cryptographic certification or group E2EE claim follows from these tests. The current production trust model remains unchanged while this document awaits approval.

## Approval requested

Approve or adjust these three choices before S02 implementation:

1. Require explicit mutual code confirmation for every new device, with unknown/pending devices restricted to pairing/discovery controls.
2. Preserve all existing identities/history/links but require re-approval of all v1 saved keys, with pre-migration queued work paused for explicit retry/resume.
3. Coordinate upgrades, introduce the version-2 trust format and versioned pairing/application ALPN policy, and refuse older automatic-trust clients without fallback.

After approval, implement **S02 only**, test and document it, then stop for permission before S03. Approval of this design does not authorize releases, pushes, real-profile recovery or additional roadmap tasks.
