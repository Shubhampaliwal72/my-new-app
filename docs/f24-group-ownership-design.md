# F24 — Group ownership and delegated administration design

Status: approved design. Ownership transfer implementation and results are appended below; delegated roles remain deferred.

## Current behavior and constraint

An active group has one original creator. `security.Manager.SignGroup` only permits that creator to sign membership revisions, and `ValidateGroup` requires the signed owner identity to be a current member. Management requests bind the revision the user reviewed; the receiving side requires the control sender to be the pinned owner device. The group definition signature covers its revision and membership. Offline members receive durable, authenticated controls when they reconnect. These checks are intentional authorization boundaries, not UI restrictions that can be removed independently.

Relevant implementation: `backend-go/internal/security/groups.go`, `backend-go/internal/domain/group_evidence.go`, `backend-go/internal/messaging/group_management.go`, and `docs/GROUP_ADMINISTRATION.md`.

## Proposed scope

Implement ownership transfer first; defer delegated roles to a separate design. A single owner keeps the authorization model small and avoids ambiguous combinations of owner, moderator, and membership rights. Transfer is an explicit, online, two-party operation from the current owner to one already-active group member. It does not change device pairing, trust decisions, message encryption, or group membership by itself.

The transfer is bound to the immutable group ID, current signed revision, previous owner user/device/key, successor user/device/key, and the exact target revision. The current owner signs authorization. The successor signs acceptance with the private key corresponding to the already-paired device identity. The successor must be a member at the reviewed revision. The current owner remains a regular member after transfer unless a later, separately reviewed membership revision removes them.

## Transition evidence and revision ordering

Add a versioned ownership-transition certificate to the signed group evidence. It contains the group ID, prior revision, target revision, prior owner identity and public key, successor identity and public key, and both signatures. The resulting group definition is then signed by the successor. All signatures use a domain-separated canonical encoding; signatures cover every field, including protocol version and revisions.

Receivers accept a transfer only if:

1. The incoming group has the expected immutable group ID and exactly the next revision.
2. The locally stored definition is the transition's exact prior revision and identifies the prior owner.
3. The prior owner signature verifies against the locally stored owner key and the authenticated TLS sender is that owner device.
4. The successor acceptance verifies against the successor device key already bound to that member by the existing pairing/trust state.
5. The successor is an active member in the prior definition; neither identity is substituted by a name or IP address.
6. The successor-signed resulting definition and transition evidence agree on membership, successor, revision, and immutable group metadata.
7. No competing transition or later revision has already been accepted.

After acceptance, the new owner alone can authorize later revisions. Duplicate delivery of the same certificate is idempotent. A duplicate revision with different bytes, a conflicting successor, stale prior revision, gap, invalid signature, unknown key, or out-of-order control is rejected and retained for diagnostics without changing group state. The client does not guess a winner or merge two owners.

The transition certificate is retained with group history so an offline member can validate the authority change after reconnect. Each subsequent transfer links to the current revision and owner key; the retained sequence forms a verifiable chain from the member's last accepted owner state. Missing revisions are requested from a currently trusted group member through the existing authenticated LAN channel, but a member must validate each link in order. No cloud service or plaintext fallback is introduced.

## Persistence and crash safety

Persist the successor-signed group definition, transition certificate, and durable per-recipient control notices atomically through the existing storage transaction boundary before showing “Transfer pending.” Acknowledgement is per recipient and only follows durable application. On restart, resend the exact persisted certificate bytes; do not regenerate signatures or infer success from a TCP connection. A recipient commits the new definition and processed transition ID in one atomic history update before acknowledging. Repeated events return the prior result.

Failure before durable publication leaves the prior owner and group revision unchanged. Failure after publication leaves a durable pending transition that can be retried. A recipient that cannot validate the complete chain keeps the last valid group state and displays a specific unresolved update state; it does not accept messages under an unvalidated owner revision.

## Compatibility and security limits

This requires a new explicit secure-group evidence version. Older clients do not understand the transfer certificate and must reject the new ownership revision without changing local state. They must not accept a fallback definition signed as if the original owner still controlled it. UI must identify mixed-version recipients and explain that transfer remains pending for those devices. Transfer should be disabled until all intended participants advertise support, unless the owner explicitly proceeds with a visible per-device compatibility warning; no silent downgrade is allowed.

This mechanism proves authorization by keys already accepted through current Lymora pairing. It does not make first contact independently verified, improve first-use trust, prevent a compromised paired device from exercising its authority, erase data held by removed devices, or provide end-to-end group encryption. No new security claim should be displayed.

Delegated roles are deferred. They would require a separate capability model defining exact powers, revocation, role revision ordering, offline authorization, and interaction with the single-owner transition. The existing creator-only model remains in force until that design is approved and implemented.

## Required tests before production implementation is considered complete

- Valid transfer with both owner authorization and successor acceptance.
- Wrong group, stale/future revision, wrong successor, non-member successor, changed membership bytes, and key substitution.
- Missing, malformed, replayed, duplicated, delayed, and out-of-order transition controls.
- Two conflicting transfers from the same prior revision and concurrent owner actions; exactly one revision may be accepted.
- Offline member catch-up through multiple sequential transfer certificates after restart.
- Removed/blocked/re-paired successor and owner identity mismatch.
- Crash before durable publication, after publication, during recipient apply, and before acknowledgement; restart must preserve the last valid state and retry exact bytes.
- Mixed-version peers: unsupported clients retain existing state, show pending/unsupported status, and never trigger a legacy fallback.
- Existing rename/add/remove/leave/close flows continue to pass unchanged.
- Storage migration failure preserves exact original bytes and starts no destructive writer.

## Implementation estimate and decision

Ownership transfer is a medium-to-large change because it crosses signed domain evidence, revision validation, durable fanout, offline recovery, compatibility reporting, UI confirmation, and restart/failure tests. Delegated roles are a separate large change and are not included. Implement only after explicit approval of this certificate model and the mixed-version behavior. The conservative alternative is to keep the current model: the creator closes the group, and a new group is created when administration must move. That option has lower code and migration risk but does not preserve a group's identity/history across an owner departure.

Recommendation: approve ownership transfer only if preserving the same group across creator departure is a concrete user need; otherwise retain the simpler existing creator-only design. Defer delegated roles either way.

## F24 implementation result — two-party group ownership transfer

Approved implementation completed on 2026-11-21. The current owner can offer a handoff to an existing paired member; only that member can accept with their paired device key. Acceptance publishes the exact successor-signed next group definition with domain-separated, ordered ownership evidence. The prior owner remains a member and loses management authority. The shared `Group` and durable transfer controls are persisted through the existing atomic group-state transaction before acknowledgement. Pending offers, exact queued controls, and canceled/declined operation IDs survive storage reload; cancellation history fails closed at its 4,096-entry bound. Ownership proof chains are capped at 64 transfers.

Receivers bind the owner authorization and successor acceptance to the group ID, saved device IDs/keys, reviewed revision, and frozen resulting membership. They reject changed or conflicting histories, replayed stale transfers that would overwrite newer state, unauthorized senders, and old-format signature fallback. Offline members can validate the complete signed chain from their saved owner state when a later update arrives. The UI distinguishes a pending offer, queued acceptance, and completed transfer; it supports accept, decline, and cancel. Delegated roles remain deferred.

Regression coverage: valid transfer and successor administration; previous-owner authority removal; replay after newer revision; two successive transfers; offline catch-up over both transitions; pending-offer reload on owner and successor; cancel/decline tombstone persistence; delayed canceled-offer replay rejection; and ownership evidence rejected as legacy evidence. These tests use temporary fixtures and loopback peers; no installed profiles, trust records, production keys, or chat histories were accessed.

Verification on 2026-11-21:

- PASS: focused ownership Go regressions, including reload, offline catch-up, replay, cancellation, and decline.
- PASS: `go vet ./...`, `go build ./...`, and Go architecture checks (the 300-line source-file limit is preserved by splitting group management/control code).
- PARTIAL: full `go test ./...` ran all packages but failed `TestGroupControlRetryRefreshesOnlyExplicitlyReviewedOriginalKey` in the separate group-control retry path; that test also fails when run alone. A separate `go test ./internal/...` run hit `TestManualPeerRemainsOfflineUntilTCPProbeSucceeds`; rerunning that test alone passed. The F24-focused tests pass. These unrelated failures need separate investigation.
- PASS: frontend suite, 110/110; application `npm run lint`; frontend production build (1,797 modules; existing >500 kB chunk advisory remains).
- BLOCKED: `npm run typecheck:frontend-tests` reports three existing callback return-type mismatches in `frontend/tests/peer-diagnostics.test.ts`; application lint/typecheck succeeds. No peer-diagnostics implementation was changed for F24.
- NOT RUN: physical multi-PC and old-installed-binary interoperability, actual power-loss interruption, Go race detector, and packaged Windows qualification.

F24 ownership transfer is implemented and automated source-level verification passes. The broader F24 administration scope remains PARTIAL because delegated roles are intentionally out of scope, and the independent full-suite failures and release qualification listed above remain open. No commit, push, merge, installer, or release was performed.
