# S05 handoff after MLS deferral

**2026-11-18 update:** owner approval supersedes this historical waiting gate. The scoped implementation is complete; see [S05 results](s05-trust-controls-results.md) and the latest [progress checkpoint](feature-progress.md). The proposal below is retained as the pre-implementation design, not the current task status.

Date: 2026-11-17. **Queued next, not implemented.** The owner approved S04 architecture documentation and instructed deferral of production MLS if complexity is substantial. The [decision](s04-mls-architecture-decision.md) applies that condition. The owner also explicitly required stopping after the design report before further implementation; this handoff prepares that next approval, not an automatic S05 change.

## Preserve existing S02/S03/S04 behavior

The master prompt's S05 list overlaps features already implemented after the baseline audit. Do not repeat the full feature audit or interpret old baseline gaps as current missing functionality.

| S05 requirement | Existing evidence observed for this handoff | Next action |
|---|---|---|
| Known/trusted device list and verification | `frontend/src/features/security/SecurityCenter.tsx::DevicePrivacyContent`; `api.ts::isPaired`; backend paired records | Preserve current list, original-key linkage and paired/legacy/blocked distinctions |
| Pending requests and code comparison | `PairingRequests.tsx`; shared `DeviceSecurityProvider.tsx`; backend pairing sessions | Preserve explicit comparison and mutual approval; do not create a second poller/dialog |
| Block/unblock/revoke/reset | Existing Device privacy actions, `security/control.go`, `store.go`, current-key admission | Preserve history, saved blocked keys and intentional retry; no automatic re-pair or replacement-key retargeting |
| Identity-change warnings | `messaging/MessageBubble.tsx`, `security/connectionIssue.ts`, reset guidance | Verify exact remaining presentation/recovery cases before adding anything |
| Live conversation security feedback | `ConversationPairingNotice` and send gating already exist in `ConversationWorkspace.tsx`; `ConversationHeader.tsx` currently shows presence/typing and tools | Evaluate a compact header summary using the existing shared state; do not claim all feedback is missing |
| Group details and transport explanation | `groups/GroupWorkspace.tsx` already gates invitations/inactive groups and exposes member/settings actions | Inspect full group details and tests before choosing any missing status presentation; never label TLS groups MLS/E2EE |
| Recovery guidance | Existing Privacy copy, `docs/security.md`, `history-recovery.md` and key-loss startup errors | Preserve copy-first guidance; no reset/migration to make warnings disappear |

These are source observations, not a fresh claim that every S05 requirement is verified or that the feature is complete. F05 remains PARTIAL until its own scoped verification.

## Proposed first implementation slice for approval

**One small read-only security-status presentation slice**, after inspecting the exact current header/group-details wiring and tests. Reuse the current shared security provider and existing Device privacy dialog. No trust policy, LAN protocol, key storage, schema or MLS changes.

1. Define one reusable interpretation of existing state: self, unknown/check unavailable, awaiting approval, needs re-verification, blocked/reset, paired. Keep presence and pairing separate. A paired record means locally confirmed codes/key, not proof of an active TLS socket, human identity or disk encryption.
2. If inspection confirms the gap, expose that summary in the direct conversation header with an accessible action into existing device details. Reconcile the existing notice to avoid redundant warnings; preserve keyboard access and send gating.
3. For groups, if needed after inspection, expose original-owner/signed-membership and local member-pairing status through existing details. A blocked/unknown member or stale/unavailable status must not yield an "all secure" badge. Do not confuse invitation acceptance, roster membership, device pairing and actual delivery acknowledgement.
4. Keep pairing/reset/block/retry actions on their existing authenticated paths. No newly persisted security-system messages or additional APIs unless a separately reviewed missing requirement justifies them.

If inspection shows the proposed presentation already exists elsewhere, preserve it and report the next evidenced S05 gap instead of rebuilding it. Do not expand the slice into unrelated resource quotas (S06), identity redesign or MLS work.

## Acceptance and tests for that future slice

- Unknown/loading/error, paired-but-offline, pending/expired/replaced requests, legacy-unverified, revoked/reset and changed-key states; never use green/encrypted wording for unknown state or confuse presence with authorization.
- Pairing refresh, selected-conversation changes, reset/re-pair and group roster changes update the correct UI; stale responses cannot attach the previous device's status to a new target.
- Existing backend still refuses unpaired/blocked/replacement actors and stale queued work. Show truthful user guidance without weakening those guards or losing history.
- Existing design tokens, both themes, narrow layouts, keyboard focus, screen-reader labels and current dialog navigation preserved.
- Relevant `frontend/tests/security.test.ts`, group tests and production renderer fixtures, frontend type/lint/build, Electron checks where affected and relevant Go tests. Expand to full existing checks when the actual diff warrants it; record unrelated failures separately.
- Test only isolated fixtures/profiles. After that single feature slice, report exact changes/results and stop for commit/next-feature approval as requested by the owner.

## Current checkpoint

No S05 product file was edited and no tests are claimed as newly run for this documentation. F37 defect fixed → S01 verified → S02 implemented → S03 implemented → S04 hardening and research committed locally (`a70c7c8`, `f976105`) → MLS production deferred → **S05 next, awaiting implementation approval after this report**. No push or release.
