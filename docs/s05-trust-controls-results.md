# S05 — trust and security controls

Date: 2026-11-18. Owner resumed S05 after the website task. **Previous F05: PARTIAL → new F05: IMPLEMENTED in source, automated verification complete.** Physical/packaged checks remain required. No commit, push, installer or release was performed.

## Verified scope and plan before implementation

S02 already provides the known-device list, pending requests, mutual code comparison, fingerprints, block/unblock and copy-preserving key reset through the protected `/api/security` endpoint. S03/S04 enforce current-key admission and signed group membership. Preserve those implementations, JSON schema 4, installation identities, saved history and offline operation. Production MLS remains deferred.

Missing presentation: `ConversationHeader.tsx` shows presence/typing only; `GroupSettingsDialog.tsx` shows members and management controls without pairing/membership-security details. The existing conversation notice repeats its paired-state explanation on every open. The shared poller can discard a refresh requested while a prior request is in flight; verify and prevent an older response from republishing stale approval after a local action.

Implement one shared, read-only interpretation of saved pairing state and expose it in the conversation header, existing non-message notice and group details. Distinguish loading/unavailable, unknown, pending, expired/failed, legacy, reset, blocked and paired states. Never infer trust from discovery names, online presence or a different key at the same address. Group checks must use the signed member device ID. Reuse existing dialogs/actions and semantic tokens; show paired-state guidance only for empty conversations, while warnings stay visible. Explain saved approval separately from an active TLS session, and local plaintext history separately from transport protection.

No new API, cryptography, trust policy, protocol, persistence format, migration, dependency, website change, installer or release. No installed user data is accessed. Unit fixtures and the existing isolated Electron renderer harness will cover state transitions, selected targets, group roster/key changes, focus, narrow layout and both themes. Run relevant Go security/integration tests, frontend type/lint/tests/build, Electron and existing verification commands. Document exact outcomes and outstanding physical/packaged checks before asking about the next task.

## Implemented behavior and exact files

| Files | Change |
|---|---|
| `frontend/src/features/security/securitySummary.ts` | Shared saved-approval interpretation; exact signed member-key matching; loading/error/unknown/pending/expired/failed/legacy/reset/blocked/changed/paired distinctions. Discovery names and presence never promote approval. |
| `frontend/src/features/security/ConversationSecurity.tsx`, `frontend/src/features/messaging/ConversationHeader.tsx` | Compact shield/text action into the existing Device privacy dialog. Semantic colors, native button/keyboard access; icon-only label at narrower widths retains its accessible name and tooltip. Paired means saved key approval, not a live socket. |
| `frontend/src/features/security/DeviceSecurityProvider.tsx`, `api.ts` | Retain one non-overlapping 1.5-second poller and existing endpoint/actions. Successful mutations invalidate cached approval and previous requests; busy refreshes queue a new read. Visibility return refreshes status. Expired requests do not trigger active-request notifications. Centered warnings remain; the shorter paired-state notice is limited to empty conversations. |
| `frontend/src/features/messaging/ConversationWorkspace.tsx` | Supply actual conversation emptiness to the notice without changing backend authorization, composer/file gating or history. No notice is persisted as a message. |
| `frontend/src/features/security/SecurityCenter.tsx`, `PairingRequests.tsx` | Target by conversation or exact device ID; restrict target-specific code requests so another peer's comparison is not shown. General Privacy retains the complete list. Show the saved approval timestamp and clarify its meaning. Expired requests cannot retain active comparison controls. Preserve block/unblock/reset confirmation and old-key evidence. |
| `frontend/src/features/security/GroupSecurityDetails.tsx`, `frontend/src/features/groups/GroupSettingsDialog.tsx` | Existing group settings gains signed revision, per-member saved approval and transport/history limits. A replacement paired at the same address cannot approve the signed original member. Device review replaces the group dialog, avoiding two active focus traps. No aggregate secure badge. |
| `frontend/src/features/groups/GroupWorkspace.tsx` | Replace the stale automatic-connections invitation copy with explicit pairing guidance. Membership consent/send behavior unchanged. |
| `frontend/src/features/security/styles.css` | Existing semantic tokens, compact header status and bounded group-security list; no animation, hard-coded palette or application redesign. |
| `frontend/tests/security-summary.test.ts` | Six new test groups covering summary safety, expiry/failure, original/replacement scope, native-button markup, targeted requests and honest group details. |
| `frontend/tests/trust-controls-smoke.cjs`, `security-fixture.cjs`, `electron-smoke.cjs` | Isolated S05 scenario: held pre-block response, queued post-action read, errors/recovery, target changes, native Enter activation, focus return, group identity binding, one-dialog handoff, 900/1200px and both themes. Fixture-only delayed snapshots/service errors; no real profiles. `LYMORA_S05_ONLY=1` runs the dedicated check. |
| `frontend/tests/security-smoke.cjs` | Existing paired-details check now uses the persistent header action because the large notice is intentionally absent once messages exist. Existing code-comparison/replacement/block/retry assertions preserved. |
| `docs/feature-progress.md`, `s05-trust-controls-handoff.md`, `security.md`, `security-threat-model.md`, `manual-multi-pc-test-plan.md`, this file, `s06-attachment-protection-plan.md` | Current checkpoint, exact evidence, operator guidance, manual gates and next-task proposal. Original feature audit remains unchanged. |

## Verification results

Before changes, frontend lint and all **75/75** existing frontend tests passed. Final S05 results:

| Command | Result |
|---|---|
| `go vet ./...` in `backend-go` | PASS |
| `go build ./...` in `backend-go` | PASS; no installer |
| `go test ./... -count=1 -timeout=180s` | PASS all packages, including security/pairing, storage, durable-clear, group management, HTTP and integration regressions. Production Go source unchanged. |
| `npm run lint` | PASS |
| `npm run typecheck:frontend-tests` | PASS |
| `npm run test:frontend` | PASS **81/81** (75 existing + 6 new test groups) |
| `npm run test:composer` | PASS |
| `npm run build:frontend` | PASS production Vite build |
| `npm run test:desktop` | PASS **30/30**, includes Electron TypeScript compilation |
| `node --test electron/tests/security.test.cjs` | PASS **8/8** |
| `node scripts/run-security-native.cjs` | PASS explicit actual Windows key-storage assertions on both isolated launches; plaintext seed absent. Both PASS outputs inspected, not just exit code. |
| `npm run test:local-access` | PASS, `passed:true` |
| `LYMORA_S05_ONLY=1 npm run test:electron-renderer` | PASS, `errors:[]`; actual production renderer/preload with synthetic local peers/profile |
| `npm run test:electron-renderer` | PASS full messaging/security/recovery/layout/reload regression, `errors:[]` |
| `LYMORA_GROUP_MANAGEMENT_ONLY=1 npm run test:electron-renderer` | PASS creator/member controls and both-theme regressions, `errors:[]` |
| `npm run test:installer` | PASS **3/3** temporary installer fixtures; no install |
| `npm run test:build` | PASS **43** existing archived build-014 artifacts, actual archived preload/version metadata; this old package is not a packaged S05 upgrade. |
| `npm run test:versioning` | Existing unchanged failure: **17/18**, packaging-context fixture at `test/versioning.test.cjs:209` supplies 1.0.0 while application is 1.0.1. Tracked D01 work, not a newly introduced S05 defect. |
| `git diff --check` and changed-document local link/source checks | PASS |

The first sandboxed Go run could not read the normal compiler cache. The first sandboxed Electron attempt could not launch the renderer. Both passed with normal test process/cache permissions, still using isolated profiles. The new hidden-window keyboard fixture initially omitted the native Enter text/character event; corrected its Chromium input sequence and enabled focus emulation. Native button production behavior was not changed to satisfy the harness. No timeout or assertion was relaxed.

Logs: ignored `.build/s05-*.log`. Dedicated screenshots: `.codex-backup/frontend-smoke/s05-{header,group}-{light,dark}.png`. Visual inspection confirmed readable theme colors, compact status, stable header actions and scrollable dialogs. No new scroll/animation behavior was added; existing design/theme system remains.

## Preserved behavior, limitations and next task

Final action-path review also verified an unknown signed group member: when no saved contact exists for its device ID, review uses the member's address for the existing pairing request API. This is routing only; it never approves a key or changes signed membership. The dedicated renderer case requests pairing and verifies the code-comparison control remains disabled until explicitly checked. Known members still open their exact saved-key details.

Known device trust, request comparison, fingerprints, block/unblock/revoke/reset, current-key admission, messages, attachments, history, groups, search/gallery, existing TLS/group signatures and explicit retries remain. Backend authorization remains authoritative; a UI snapshot is never a permission grant. The single poller is bounded, not instantaneous network/session attestation. No human identity certification, disk encryption, independent cryptographic review or production MLS support is claimed.

NOT VERIFIED: physical two/three-PC/offline/office/firewall scenarios, actual Windows tray/toast/sleep behavior, packaged S05 upgrade, controlled hardware power interruption, race detector and independent security review. Isolated renderer/backend tests do not substitute for those gates. Follow the new S05 section of `manual-multi-pc-test-plan.md`; do not test by altering installed user data.

Running target rollup: **6 implemented, 22 partial, 9 missing, 0 broken**. The existing-feature baseline stays **12 implemented / 4 partial**; physical E13/E14 are not silently promoted. F37 broader reliability and F04 group-key requirements remain partial; production MLS is explicitly deferred. Original audit counts are historical and not rewritten.

**Next: S06 / F06 local interface and attachment protection.** Prepared a code-evidenced plan covering folder count/depth, concurrent/disk budgets, owned temporary cleanup, failure UI and tests. Its product defaults need the next-task decision before implementation. Stop at the requested feature checkpoint; ask whether to commit S05 and proceed. Do not push or publish.
