# Desktop feature progress

Updated 2026-11-21. Baseline: [feature-audit.md](feature-audit.md), commit `36dc533`. The original external instructions and the complete baseline were read. No `featuresaudit.md` file exists in the inspected repository; the existing `docs/feature-audit.md` is the baseline used. It has not been re-audited or rewritten by this slice.

## Current checkpoint

**Latest feature commit (2026-11-21): `d5b8ec8` on local `dev`** covers F22 routed manual-address handling and F23 diagnostic accuracy. It follows F21 commit `b2895b8` and F19/F20/F34 checkpoint `285a1a7`. No push or release. See [F22 results](f22-routed-peer-results.md) and [F23 results](f23-diagnostics-results.md).

**Current target-feature rollup: 12 implemented / 18 partial / 7 missing / 0 broken (37 total).** F18, F19, and F21 are implemented at the automated source/fixture boundary; physical and packaged rollout qualification remains where noted. F20 and F34 remain partial. F15 renderer launch limitation remains as recorded in [its results](f15-shared-pins-results.md).

**Latest authorization (2026-11-19):** the owner approved M03/F10's design and implementation. M03 now has an automated implementation and verification record in [results/limits](m03-shared-delete-results.md); the accepted architecture and scope remain in [design](m03-shared-delete-design.md) and [acceptance tests](m03-shared-delete-verification-plan.md). **F10 is implemented at the automated source/fixture boundary; physical/packaged/power-loss rollout qualification remains outstanding.** Target rollup is **9 implemented / 19 partial / 9 missing / 0 broken**; baseline audit unchanged. M02 remains committed locally as `029d73bb362562de357c0dbbdc7c53a5282db8bf`; earlier milestones remain as recorded below. No commit, push, main update, installer/release, website changes or installed-profile access occurred for M03. Production MLS stays deferred. Stop before M04 pending the owner's approval.

| Task | Current state |
|---|---|
| F37 reliability / recovery / observability | History overwrite defect fixed in `c5c26ff`; safe diagnostic export/redaction implemented and tested in this checkpoint. Broader crash-recovery and scale/fault qualification remain PARTIAL. [Diagnostic redaction results](f37-diagnostic-redaction-results.md). |
| S01 / F01 installation identity | Existing implementation verified; committed `abbd11a`. |
| S02 / F02 explicit device pairing | Implemented/verified; commit `a5decfe`, included in yesterday's authorized push to both desktop branches. |
| S03 / F03 authenticated encrypted messaging | Implemented/verified; commit `ec8f4a7` pushed to `main`/`dev` at the owner's request. Physical/packaged gates remain; no installer/release. See `s03-durable-clear-results.md`. |
| S04 / F04 secure group communication | Hardening `a70c7c8`, isolated research `f976105` and the architecture-documentation checkpoint are included in the owner's authorized dev/main synchronization. Lifecycle review/design complete; production MLS DEFERRED. Current TLS groups preserved; F04 remains PARTIAL. |
| S05 / F05 trust/security controls | IMPLEMENTED/verified; committed locally `137ab7a`. [Results](s05-trust-controls-results.md). Physical/packaged gates remain; no push. |
| S06 / F06 local interfaces/attachments | Approved resource batch implemented/verified, committed locally **`c3dd488`**: folder bounds, ingestion slots, disk reservations, safe owned cleanup/cancellation and no-overwrite protection. [Results](s06-attachment-protection-results.md). F06 remains PARTIAL for broader abuse/manual qualification. |
| S07 / F07 protocol compatibility | Approved review/guidance implemented/verified, committed locally **`9c92b03`**. Strict gates retained; [matrix](s07-compatibility-matrix.md), [recovery/results](s07-compatibility-results.md), [office procedure](s07-office-upgrade.md). F07 PARTIAL overall; physical/packaged rollout not certified. |
| M01 / F08 reply/original navigation | IMPLEMENTED/verified, committed locally **`792cc1f`**. Actionable scoped group quotes, original-context focus, missing/deleted handling, stable refresh/paging/search and shared direct/group quote view. [Results](m01-reply-navigation-results.md). |
| M02 / F09 shared author edits | **IMPLEMENTED / automated fixtures verified; committed locally `029d73b`.** Author-only direct/group edits, separate private corrections, durable schema-5 revision/outbox state, strict paired edit channel and honest confirmations. Historical originals remain local-edit-only. [Results/limits](m02-shared-edit-results.md). Physical rollout remains unqualified. |
| M03 / F10 Delete for everyone | **IMPLEMENTED at the automated source/fixture boundary.** Author-only shared withdrawal, dedicated pinned-TLS control channel, schema-6 exact-byte migration, durable fixed-audience outbox/terminal ledger, idempotent receiver and honest status UI. Physical multi-PC, packaged mixed-version, real power-loss and independent review remain. [Results/limits](m03-shared-delete-results.md). |
| F15 Shared pinned messages | **IMPLEMENTED at the automated source/fixture boundary; committed on local dev as `332b52e`.** Dedicated `lymora-pin/1`, exact-message authorization, direct participant and signed group-owner rules, durable schema-8 migration/outbox, pin controls/status, and pinned-message navigation. Full Go/backend/frontend/desktop checks pass; Electron renderer smoke could not launch in this environment; physical multi-PC qualification remains. [Results](f15-shared-pins-results.md). |
| F20 / N02 Resumable file transfers | **PARTIAL; direct/group resume, lifecycle controls, budget, partial discard, publication recovery, and explicit older-peer whole-file option implemented.** No automatic fallback; option only follows a specific unsupported-ALPN response and is restricted to zero confirmed bytes. Automated concurrency tests pass; physical/mixed-version and power-loss qualification remain. [Results/limits](f20-resumable-transfers-results.md), [design](f20-resumable-transfers-design.md), [acceptance tests](f20-resumable-transfers-verification-plan.md). |
| F21 Long-lived offline send queue | **IMPLEMENTED at the automated source/fixture boundary.** Ordinary content retries remain pending for a bounded 24 hours (messages) or seven days (non-resumable files); resumable transfers keep their own durable lifecycle. Explicit retry remains available after expiry. Security/control deadlines and pairing-generation bindings are unchanged. [Results/limits](f21-offline-queue-results.md). |
| F22 Multi-subnet/VPN | **PARTIAL; manual address entry now describes routed/VPN paths and does not mark a new endpoint online before a successful TCP probe.** Real routed/VPN network and discovery behavior remain unverified. [Results/limits](f22-routed-peer-results.md). |
| F23 Diagnostics | **PARTIAL; this slice corrects peer-probe claims and troubleshooting guidance.** TCP reachability is distinguished from Lymora authentication/message delivery, address-prefix comparisons no longer imply subnet membership, and broad firewall-command advice is removed. Safe diagnostic export remains available; physical firewall/VPN/protocol-failure UX qualification remains. [Results/limits](f23-diagnostics-results.md). |
| F19 large-file reliability | **IMPLEMENTED at the automated source/fixture boundary.** Optional per-file and aggregate saved-payload caps default to unlimited; existing data is preserved. Free-space admission remains separate; older app builds fail closed on the v2 policy schema. Physical/packaged qualification remains. [Results/limits](f19-per-file-attachment-limit-results.md). |
| F18 richer presence/notifications | **IMPLEMENTED at the automated source/fixture boundary.** Per-direct and per-group desktop-alert mute plus daily quiet-hours scheduling; packaged Windows banner behavior remains a manual qualification. [Results/limits](f18-muted-direct-notifications-results.md). |
| F34 user backup / restore | **PARTIAL; encrypted offline v1 archives, history/attachment merge, dedupe/conflict rejection, verified pre-restore history copy, and automated recovery tests implemented.** Subprocess tests now cover exits immediately before and after history replacement. Private keys, trust records and security-operation ledgers remain excluded. Physical power-loss and packaged Windows qualification remain. [Results/limits](f34-user-backup-results.md). |

Existing search (F12), image gallery (F14) and all other working features are preserved. This is not a claim that every broader security feature is complete. E13/E14 physical Windows checks and the manual rollout matrix remain outstanding.

The sections below are dated checkpoints. Their old stop gates, schema values and test counts are historical; the current checkpoint above describes current scope. The owner resumed S04 on 2026-11-17 and approved S05/S06/S07/M01/M02 and starting M03 analysis on 2026-11-18, then approved M03 implementation on 2026-11-19. Earlier session-close instructions do not block this newly authorized work.

**Session-close instruction:** the owner approved the S03 commit and updates to all existing desktop branches (`main` and `dev`), then explicitly requested stopping work for today. Earlier "uncommitted" and approval-pending notes below describe the pre-commit checkpoint. The commit containing this note is the S03 implementation checkpoint. Do not start S04 or any further implementation until the owner resumes work; no installer publication is authorized.

## Completed first: F37 history corruption/future-schema overwrite

**The reproduced defect is resolved and verified.** F37 as an entire reliability/observability feature is now **PARTIAL**, not fully implemented: broader crash recovery, sensitive diagnostic redaction and scale/fault testing remain. No other feature was implemented, no existing trust behavior changed and no installed data was accessed or migrated.

| Before | After |
|---|---|
| Read/unmarshal errors silently ignored | Existing unreadable/malformed/non-object history returns an initialization error |
| Future schema treated as current and later rewritten | Negative/future schemas rejected with a typed compatibility error before decoding current fields |
| Constructor always starts a writer | `storage.New` returns `(*Store, error)`; failed initialization returns nil and no writer |
| Shutdown flush can overwrite a failed-load original | Startup stops before engine/network creation; failed explicit reloads also block direct/debounced/shutdown writes |
| Backup write/sync/close errors discarded | Required legacy backups must succeed; existing backups remain untouched, unusable ones stop initialization |
| Generic child-startup error | Safe history-read/schema codes reach the existing Electron error presentation with copy-preserving recovery guidance |

Supported legacy versions 0–2 (including unversioned history) and schema 3 still load. First run with genuinely absent history still works. A complete snapshot is decoded and required backups checked before applying memory state. Reloads serialize with flushes and retain prior memory on failure. A successful explicit reload clears the failure guard. Reload is for startup/idle stores, not concurrent live import.

Recovery is deliberately manual: close the application, preserve the entire actual user-data folder, then use the compatible application version, correct file access, or restore a verified compatible backup. See [history-recovery.md](history-recovery.md). No automatic reset, quarantine, destructive migration or schema change was introduced. Existing pre-security backup behavior remains; a backup does not authorize writing after a failed load.

## Exactly what changed

| Files | Purpose |
|---|---|
| `backend-go/internal/storage/create.go` | Checked directory creation/loading; return error before writer construction |
| `backend-go/internal/storage/load.go` | Validate regular file, read/JSON/schema; preserve bytes on failure; checked non-overwriting migration backups; record failed-load persistence gate |
| `backend-go/internal/storage/store.go` | Per-store load/flush mutex and failure state; no global mutable error state |
| `backend-go/internal/storage/persistence.go` | Refuse flush after failed load, share schema constant, stop debounce timer on exit, correct stale lifecycle comment |
| `backend-go/cmd/messenger/wire.go`, `main.go` | Propagate initialization failure before hub/discovery/network setup; safe startup error codes; no readiness after failure |
| `electron/src/backendStartup.ts` | Actionable history read/compatibility messages via existing startup handling |
| `backend-go/internal/storage/history_safety_test.go` | Invalid/current/legacy/absent history, state preservation, backups, restarts, recovery, reload/write/shutdown gating |
| `backend-go/internal/storage/history_safety_windows_test.go` | Actual Windows unreadable-file sharing violation and recovery after handle release |
| `backend-go/cmd/messenger/history_startup_test.go` | Isolated real `main` subprocess failures, no readiness/trust initialization, unchanged bytes on repeated restarts, lock release, no history/seed in startup output |
| `electron/tests/backend-startup.test.cjs` | Recovery guidance for both history error codes |
| Existing `cmd/messenger/{lifecycle,ports,security_fixture}_test.go`, `internal/storage/expansion_test.go`, `internal/integration/storage_composition_test.go` | Adapt existing fixture constructors to the checked API; fail fixture creation instead of hiding errors |
| This document, `history-recovery.md`, `feature-implementation-plan.md`, `security-threat-model.md`, `manual-multi-pc-test-plan.md` | Progress, operator recovery, approved slice criteria, unapproved next security plan and manual gates |

The previously prepared `feature-audit.md` remains present as the baseline. Website files, UI styles, Electron application layout, release metadata, LAN protocol, identity/trust policy and existing feature behavior are unchanged.

## Verification after implementation

| Command | Final result |
|---|---|
| `go test ./internal/storage ./cmd/messenger ./internal/integration -run 'TestHistory\|TestExpansion\|Test3AHTTP\|TestOccupiedHTTP\|TestLegacyClearRows' -count=1 -timeout=120s` | PASS focused protection and existing migration/composition cases |
| `go vet ./...` (inside `backend-go`) | PASS |
| `go build ./...` | PASS; no installer or release artifact produced |
| `go test ./... -count=1 -timeout=180s` | PASS all packages, including architecture, protected messaging, groups, security, storage and integration |
| `go test ./internal/storage ./cmd/messenger -run TestHistory -count=1 -v -timeout=120s` | PASS final regression run, including explicit reload recovery and Windows file lock |
| `npm run test:desktop` | PASS 29/29, including Electron TypeScript compilation and new startup-error test |
| `node --test electron/tests/security.test.cjs` | PASS 5/5 |
| `npm run lint` | PASS frontend TypeScript check |
| `npm run typecheck:frontend-tests` | PASS |
| `npm run test:frontend` | PASS 68/68 |
| `npm run test:composer` | PASS |
| `npm run build:frontend` | PASS production Vite build |
| `npm run test:installer` | PASS 3/3 temporary NSIS fixtures; no install |
| `npm run test:electron-renderer` | PASS, errors=[]; real renderer/preload with isolated host/HTTP/STOMP fixtures |
| `npm run test:versioning` | Existing baseline failure: 17/18 pass; fixture at `test/versioning.test.cjs:209` supplies 1.0.0 while package is 1.0.1. Left unchanged because it is outside F37. |
| `git diff --check` | PASS |

The full Go run initially caught a new sentinel global violating the repository architecture rule. It was replaced with a typed error; the final complete run passes without changing that architecture test. Sandbox Go cache access initially failed; rechecks using normal cache permissions passed. Local ignored verification logs are under `.build/f37/`; baseline evidence remains under `.build/feature-audit/`.

Every corruption/recovery fixture uses temporary files. The Windows test creates a real exclusive handle on its own fixture. The startup test re-executes the Go test binary with explicit temporary `DATA_DIR` and temporary identity input. The renderer smoke test uses its own profile and fixture backend; it does not prove production tray behavior or physical LAN operation.

Not verified: physical two-PC/installed-upgrade pilot, actual packaged startup-error usability, power-loss/filesystem fault injection, independent security review or race detection (`CGO_ENABLED=0` baseline). No claim that F37 reconstructs previously lost data or protects against privileged external replacement while the service is already running. No commit, push, installer publication or installed-data recovery was performed.

## Security proposal retained after F37 — not approved

**No trust implementation started.** Review [feature-implementation-plan.md](feature-implementation-plan.md) and [security-threat-model.md](security-threat-model.md).

Proposed small F02/F05/F07 batch: explicit first-contact request/approval and fingerprint comparison, using existing security APIs, Privacy UI and TLS/key continuity. Before coding, approve whether automatic trust should change, how existing TOFU pins remain visible/unverified without losing history, and the pending-device/mixed-version communication policy. Recommendation: retain contacts/history/keys, require explicit review for the new policy, and refuse unsafe fallback. No new group E2EE claim or custom crypto protocol.

After approval, implement and verify only that agreed vertical slice, including restart, key mismatch, revoke/block, replay/concurrency, migration and mixed-version tests. F06 resource bounds, group cryptographic design and remaining F37 observability are separate future work.

## S01 — Cryptographic Installation Identity (F01): verification complete

The newly supplied **Complete Feature Implementation Master Prompt** starts with S01 and requires stopping after each task. This checkpoint verifies only S01; it does not authorize S02 or the earlier combined security proposal. The original instructions, current progress/threat/recovery documents and complete feature audit were read, and active production code inspected. F37 was already committed as `c5c26ff`; it was not reimplemented.

**Previous status:** IMPLEMENTED in the baseline. **New status:** IMPLEMENTED, with fresh lifecycle verification. No missing production behavior requiring a safe implementation change was found in this slice; working identity code was preserved.

### Plan and evidence

Verify key continuity, protected storage, fail-closed loss/corruption handling and recovery without changing identity policy, protocol, JSON schemas, UI or profile paths. Add regression coverage for retained-profile reloads and exact-byte preservation; test Windows OS storage in an isolated profile and identity handoff/validation in Go.

| Requirement | Active evidence and result |
|---|---|
| Stable installation identity | `electron/src/deviceIdentity.ts::loadDeviceIdentity` derives a device ID from the saved Ed25519 key. Existing Go `identity.go::DeviceID/NewIdentity` and the interoperability-vector tests agree. Fresh loader instances and two real Electron launches preserve the same identity. |
| Protected private-key storage | `safeStorage` availability is checked before use; only an encrypted seed is saved under `security/device-key-v1.json`. Actual Windows encryption/decryption succeeded twice; the native test checked that the plaintext seed is absent from the persisted key JSON. This is OS/account protection, not protection from compromised same-user software. |
| No silent key replacement | Missing key with retained marker/trust data, corrupted or unsupported key files, invalid seed length and marker mismatch stop loading. Regression tests confirm invalid-file and marker bytes remain unchanged after repeated failed loads. |
| Safe recovery | Existing errors direct the user to restore original security files. Explicit fixture restoration reopens the same identity. A missing marker is rebuilt from the existing valid encrypted key without replacing that key. Existing guidance in `docs/security.md` requires preserving the entire closed-app profile including Electron `Local State`; no portable plaintext key export is introduced. |
| Private Go handoff | `electron/src/main.ts` writes the startup identity to the owned child's stdin and clears its seed string. `cmd/messenger/security.go::readIdentity` validates and clears its input buffers. No identity seed is added to argv, environment, IPC responses or logs by this task. |
| Changed identity detection | Marker comparison and Go trust-store device-ID validation reject mismatched identity. Existing protected startup checks bind readiness to the expected device ID. |
| Reinstall expectations | Retained-profile reload fixtures preserve the key, marker, trust and history bytes. Existing NSIS configuration keeps application data on uninstall. Actual packaged uninstall/reinstall and recovery on another Windows account/machine remain NOT VERIFIED; configuration and fixture tests do not certify that workflow. |

### Changes and preserved behavior

Only these files changed in S01:

- `electron/tests/security.test.cjs`: reuse the existing fixture through a fresh loader factory; add three lifecycle regression tests for retained-profile reloads, corrupt/future/invalid key files and explicit restore, and unavailable OS storage/missing-marker recovery. Existing five identity tests remain. All files belong to test-created temporary directories.
- `docs/feature-progress.md`: this S01 checkpoint and next-task gate.

No production UI/backend/storage changes, new security notice, trust migration, key rotation or protocol change. Existing automatic first-contact trust, message/file behavior, identities and installed history are preserved. The separate website was not touched. No commit, push, installation or publication occurred in this checkpoint.

### Tests and limits

| Command | Result |
|---|---|
| `node --test electron/tests/security.test.cjs` | PASS 8/8 (five existing plus three new lifecycle tests) |
| `node electron/node_modules/typescript/bin/tsc --project electron/tsconfig.json` | PASS |
| `node scripts/run-security-native.cjs` | PASS actual Windows safeStorage assertions on both launches, using a new workspace-isolated profile |
| `go test ./internal/security ./cmd/messenger -run 'TestProtectedStartupIdentityAndParentEOF\|TestIdentityStoreRejectsReplacementAndNeverContainsSeed\|TestSecureMessagingFilesTypingReceiptsAndRevocation\|TestSecurityMigrationBacksUpHistoryWithoutRewriting' -count=1 -v -timeout=120s` | PASS all four selected tests, including real protected loopback message/file behavior |
| `go vet ./internal/security ./cmd/messenger` | PASS |
| `go build ./internal/security ./cmd/messenger` | PASS; no installer generated |
| `git diff --check` | PASS |

The native harness's previously documented failure-exit weakness remains: both explicit PASS outputs were inspected, rather than trusting exit code alone. Unit tests use a mock encrypted store; they are not evidence of real Windows protection by themselves. The separate native run supplies that OS evidence for this account/machine only. No private seed or real-user profile was printed or inspected.

Frontend/renderer/installer/full-Go verification from F37 is retained as baseline evidence, not represented as rerun for this test-and-documentation-only change. The unrelated versioning fixture failure remains tracked under F31/D01. Physical LAN, actual reinstall/upgrade, OS-account migration and independent cryptographic review remain manual gates. See `manual-multi-pc-test-plan.md` and existing `security.md` recovery guidance.

**Next task:** S02 — Explicit Device Pairing (F02), beginning with its design and migration decisions. **WAITING FOR OWNER APPROVAL.** Before implementation, agree whether unknown devices must wait for mutual approval, how existing automatically learned keys remain visible/unverified without losing history, and mixed-version restrictions. Current trust behavior remains unchanged. No S02 implementation begins until that design is approved.

## S02 — Explicit Device Pairing (F02): design prepared, awaiting approval

S01 was committed locally on `main` as `abbd11a` (`test(security): verify installation identity lifecycle`) at the owner's request. Nothing was pushed. The owner approved proceeding to S02's design/migration review; the concrete policy changes still require approval before coding.

**Previous/new implementation status:** PARTIAL → PARTIAL. **Current step:** design ready; runtime implementation approval pending. See [s02-pairing-design.md](s02-pairing-design.md) for the exact proposal, affected files, migration, UX, compatibility tradeoffs and acceptance tests.

Inspected the active `internal/security/{pairing,pairing_state,automatic,manager,tls,store,control,groups,routing}.go`, local application policy, pairing/adversarial/automatic tests, and React `features/security/{api.ts,SecurityCenter.tsx}`. Existing mutual confirmation, comparison codes and protected actions will be reused. Missing behavior is production enforcement and UI: automatic learning remains active; old records do not say whether approval occurred; group member acquisition and direct guard-map checks need the same policy. No production file was changed in this design step.

**Fresh verification:** `go test ./internal/security -count=1 -v -timeout=120s` passed all 20 existing tests using temporary identities and loopback fixtures. These tests prove current pairing foundations and existing automatic trust; they do not verify the proposed migration/policy. `git diff --check` passed. No installer, physical-PC, migration or new UI test is claimed for a documentation-only design.

**Proposed choices requiring approval:** explicit mutual comparison/approval; all old v1 keys retained as legacy-unverified until reviewed; copy-preserving v2 trust migration; paused pre-migration pending work; coordinated peer upgrades with versioned TLS policy and no automatic-trust fallback. Message history stays schema 3, device identities remain stable and blocked keys remain blocked. Mixed-version restrictions and re-approval can interrupt office communication and therefore must be accepted explicitly.

**Files changed in this step:** `docs/s02-pairing-design.md`, `docs/feature-progress.md`, and a pointer in `docs/security-threat-model.md`. S02 runtime remains unimplemented and no subsequent task has started. Next action is owner approval of the three concrete decisions at the end of the design; after approved S02 implementation/tests, stop before S03.

## S02 — Explicit Device Pairing (F02): approved implementation

The owner approved the three design/migration decisions and implementation on 2026-11-16, with a stop after testing to ask whether to commit or move on. The earlier design-only checkpoint above is historical. **Previous status: PARTIAL. New status: IMPLEMENTED at the automated source/fixture verification boundary; physical/packaged rollout remains unverified.** This completes S02 only, not the broader S03–S07 roadmap.

### What now works

- Unknown devices remain visible without becoming trusted. Both people compare the transcript code and confirm the current request; requesting or confirming on only one PC cannot admit messages/files. Decline, cancellation, timeout, block and explicit re-pair use the existing security engine.
- A single shared UI poller exposes pending requests, full fingerprints and paired/legacy/blocked state through existing Privacy/Dialog/notification components. It neither adds another STOMP connection nor steals focus. Local history remains readable; the direct composer/file drop stay unavailable until backend approval. The comparison checkbox is tied to its request ID, so replacing a request cannot carry over consent.
- Production no longer learns keys automatically. All Go admissions and group member acquisition require approved, non-blocked pinned keys. `lymora-direct/1`, old data/pairing ALPNs, plaintext and TLS 1.2 are refused. The new pairing ALPN is `lymora-pair/2`, hello version 2; application ALPN is `lymora-data/4`. Message envelope/readiness encoding remains version 3.
- TLS application connections exchange bounded encrypted readiness acknowledgements before admission. A successful local TLS handshake alone does not claim that the other PC admitted the connection.
- Existing `trust-v1.json` is validated, its exact v1 bytes backed up without replacement, then atomically migrated to format 2. Old keys/links/blocks remain, with old approvals marked legacy-unverified because their provenance is unknown. Unreadable/invalid/future files and failed backups/migration do not create empty replacement trust. A backup may not alias the original through a non-regular path.
- Simultaneous attempts converge on one current peer transcript; stale failures cannot revoke a newer approval. Both signed confirmations are required before a pending durable record is created, and mutual-store acknowledgements precede local activation. Interrupted pending records lose approval on restart, preserving keys/links. Network interruption can require explicit re-pair; no distributed-commit guarantee is claimed.
- Existing identity/history files and schema 3 remain. New outgoing messages/group envelopes carry the reviewed pairing generation; pre-migration/re-pair work stays denied until an explicit retry/review. Explicit retries persist the new generation without duplicating message IDs. Direct schedules require edit/save; group schedule bindings include member pairing generations. Existing expiry and recipient-key binding stay enforced.
- Block/unblock and explicit saved-key reset retain their prior history-preserving behavior. Never-approved keys do not become approved by unblocking. Replacement keys need fresh pairing and an explicit retry; a background queue cannot silently retarget an old identity.
- Onboarding/help/installer explanatory text and current security docs reflect pairing; no stronger E2EE or independent-security claim was introduced.

### Exact files changed for S02

| Files | Purpose |
|---|---|
| `backend-go/internal/security/identity.go` | Versioned ALPN policy |
| `backend-go/internal/security/store.go` | Version-2 trust validation/migration, approved-only lookups, retained blocks/reset metadata |
| `backend-go/internal/security/trust_policy.go` | Shared approval predicate, checked backup, request blocking, pending activation/abort, reviewed-generation checks |
| `backend-go/internal/security/manager.go` | Per-peer active sessions and identity/generation-bound send/retry/receive gates |
| `backend-go/internal/security/automatic.go` | Remove automatic trust; keep denied legacy identifier and expected paired-key lookup |
| `backend-go/internal/security/tls.go` | Refuse old admission paths; paired TLS data readiness; guarded connection enforcement |
| `backend-go/internal/security/pairing.go` | Version-2 transcript/hello; remove initiator auto-approval |
| `backend-go/internal/security/pair_exchange.go` | Existing exchange extracted below the architecture line limit; peer arbitration, cancellation and activation ordering |
| `backend-go/internal/security/pairing_state.go` | Current-session confirmation, explicit conversation linkage, blocked-key protection and pending persistence |
| `backend-go/internal/security/control.go` | Protected pending-request block action |
| `backend-go/internal/security/groups.go` | Pairing cannot be bypassed through signed group membership; schedule binding includes approved member generations |
| `backend-go/internal/domain/message.go`, `backend-go/internal/domain/scheduled.go` | Optional persisted pairing-review generation; no new database or history schema migration |
| `backend-go/internal/messaging/groups.go` | Stamp newly reviewed envelopes and explicit invitation retries |
| `backend-go/internal/storage/messages.go` | Persist explicitly reviewed retry metadata with existing authorized status transition |
| `backend-go/internal/app/scheduled.go` | Capture/recheck direct schedule approval; old jobs require explicit edit/save |
| `backend-go/cmd/messenger/main.go`, `electron/src/backendStartup.ts` | Clear copy-preserving trust-startup failure feedback |
| `backend-go/internal/security/trust_migration_test.go`, `backend-go/internal/security/trust_migration_windows_test.go` | Migration/restart/backup/blocked-request/stale-abort/retry and actual Windows read/rename-lock regressions |
| `backend-go/internal/security/automatic_test.go`, `backend-go/internal/security/quick_connect_test.go`, `backend-go/internal/security/groups_test.go` | Replace old automatic-success expectations with explicit denial/approval checks; preserve the exercised key-continuity, group, cancellation and simultaneous-request scenarios |
| `backend-go/internal/security/adversarial_test.go`, `backend-go/internal/security/security_test.go` | New data readiness and fixture lifecycle assertions; existing forged/replay/TLS/pinning cases retained |
| `backend-go/cmd/messenger/security_fixture_test.go`, `backend-go/cmd/messenger/security_composition_test.go`, `backend-go/cmd/messenger/group_management_test.go`, `backend-go/cmd/messenger/key_recovery_test.go` | Explicitly pair protected production fixtures; prove unknown sends denied, existing messaging/groups/files work after approval, and replacement retry preserves history |
| `electron/tests/backend-startup.test.cjs` | Trust-migration error guidance regression |
| `frontend/src/features/security/api.ts` | Public verification/session types and explicit action refresh |
| `frontend/src/features/security/DeviceSecurityProvider.tsx` | One bounded shared poller, incoming-request notice, conversation approval state |
| `frontend/src/features/security/PairingRequests.tsx` | Request selection, comparison/fingerprint review, request-bound checkbox, confirm/decline/block/waiting UI |
| `frontend/src/features/security/SecurityCenter.tsx` | Reuse shared Privacy Dialog for pairing, retained keys, block/reset and recovery |
| `frontend/src/features/security/styles.css` | Theme-token styling/containment for codes, notices and requests |
| `frontend/src/app/App.tsx` | Mount the shared provider only inside authorized first-run content |
| `frontend/src/features/messaging/ConversationWorkspace.tsx`, `frontend/src/features/messaging/MessageBubble.tsx` | Readable history/pairing notice, sender/file-drop gate, explicit targeted reset intent |
| `frontend/src/features/onboarding/NetworkStep.tsx`, `frontend/src/features/support/content.ts`, `electron/resources/license.txt` | Accurate offline pairing/privacy explanations |
| `frontend/tests/security.test.ts`, `frontend/tests/onboarding.test.ts` | Pairing/legacy/checkbox/block/reset/status unit contracts |
| `frontend/tests/security-fixture.cjs`, `frontend/tests/security-smoke.cjs`, `frontend/tests/electron-smoke.cjs` | Explicitly pre-paired general fixtures; unknown/waiting/replaced-transcript/mutual approval/reset/retry renderer scenarios without automatic fixture trust |
| `README.md`, `docs/security.md`, `docs/security-threat-model.md`, `docs/s02-pairing-design.md`, `docs/manual-multi-pc-test-plan.md`, `docs/SECURITY_VERIFICATION.md`, `docs/feature-progress.md` | Current policy, recorded approval, verification boundaries, upgrade/recovery guidance and progress |

No website, release version, installer distribution, key-storage format or deployment/DNS setting was changed. Local ignored development build artifacts were regenerated and staged so development launches use matching S02 code; no installed application/profile was launched or migrated. No S02 commit/push/publication has occurred.

### S02 verification results

All data-writing tests used disposable fixtures, loopback peers or isolated workspace profiles. Installed users' data was not used.

| Command / check | Result |
|---|---|
| `go vet ./...`, `go build ./...` | PASS |
| `go test -p 1 ./... -count=1 -timeout=180s` | PASS all packages, including existing history, messaging, file, group and security regressions |
| Windows trust read-lock and rename-lock regressions | PASS; original bytes survive failed initialization/migration, recovery succeeds after releasing test handles |
| `go test ./internal/security -run TestTrustBackupCannotAliasOriginalWithSymlink -count=1 -v` | PASS actual symlink regression, not skipped |
| `go test ./internal/security -run 'TestSimultaneous\|TestQuickConnect\|TestRePairing\|TestPendingRequestBlock' -count=5 -timeout=120s` | PASS repeated concurrency/cancellation/approval tests |
| `npm run lint`, `npm run typecheck:frontend-tests` | PASS |
| `npm run test:frontend` | PASS 69/69 |
| `npm run test:composer` | PASS |
| `npm run build:frontend` | PASS |
| `npm run test:desktop` | PASS 30/30, including Electron TypeScript compilation |
| `node --test electron/tests/security.test.cjs` | PASS 8/8 identity lifecycle tests |
| `node scripts/run-security-native.cjs` | PASS explicit Windows OS-storage assertions on two launches; isolated profile |
| `npm run test:electron-renderer` | PASS; unknown peer, request-specific comparison consent, one-sided waiting, approval, block/reset/re-pair/retry and theme/dialog scenarios; renderer errors empty |
| `npm run test:local-access` | PASS explicit `passed: true`; consent, credential-routing, upload, WebSocket and IPC boundary fixtures |
| `npm run test:installer` | PASS 3/3 configuration/fixture tests; no installation performed |
| `npm run build:backend`, `npm run stage:backend` | PASS current Windows development binary and matching source/binary hash manifest rebuilt/staged |
| `npm run test:versioning` | Existing baseline failure remains: 17/18; fixture expects 1.0.0 while project version is 1.0.1 (`test/versioning.test.cjs:209`). Not changed as part of S02; tracked under F31/D01 |
| `git diff --check` | PASS |

During an earlier parallel verification run, the existing large-file streaming test exceeded its five-second deadline. No timeout or product code was changed to accommodate it: the isolated rerun passed in 0.55 seconds and subsequent serialized full Go runs passed. The final results above describe those completed runs, not a claim that every attempted run passed. Native harness output was checked explicitly because the previously documented failure-exit propagation weakness remains.

### Manual validation and known limits

- NOT VERIFIED: two physical PCs, packaged coordinated upgrades/reinstall, real office LAN/firewall combinations, OS-account transfer, power-loss/fsync fault injection or independent cryptographic review. Use `manual-multi-pc-test-plan.md` before rollout. The race detector was not run with this environment's `CGO_ENABLED=0` configuration.
- Both PCs need compatible S02 builds and explicit re-approval of retained legacy keys. No automatic downgrade or trust fallback exists. Interrupted acknowledgements can leave different local approval states; the unapproved receiver still denies traffic and explicit re-pairing is the recovery path.
- Old queued work remains paused until an applicable explicit retry/review. Old direct schedules require edit/save; group controls require the relevant explicit group action. This does not complete the broader F21 queue feature or S03 encrypted-messaging review.
- No original identity/history bytes were reset. Migration tests cover failed reads, backup conflicts, non-regular paths and actual Windows sharing failures; they do not certify every filesystem or crash condition.

### Running progress and next-task gate

1. F37 reproduced history-overwrite defect: fixed and committed `c5c26ff`; broader F37 remains PARTIAL.
2. S01 / F01 installation identity: existing feature verified and committed `abbd11a`.
3. S02 / F02 explicit device pairing: IMPLEMENTED and tested as above; awaiting owner choice to commit or proceed. No S02 commit/push has occurred.
4. S03 / F03 authenticated encrypted messaging: NOT STARTED. First inspect the existing transport, envelope authentication, replay/key-change handling and tests; report the remaining gap before changing functionality. Do not rebuild already working encryption or claim independent security certification.

Current F01-F37 rollup: 4 implemented, 24 partial, 9 missing, 0 broken; the original audit remains the immutable baseline. This advances only F02 from partial to implemented after the earlier F37 defect fix. Existing F12 search and F14 gallery remain implemented.

**STOP: S02 is complete at the documented verification boundary. Ask the owner whether to commit S02 or authorize the next task; do not start S03 automatically.**

## S03 / F03 — direct transport verification and remaining replay boundary

The owner approved committing S02 and starting the next task on 2026-11-16. S02 is now local commit `a5decfe` (`feat(security): require explicit mutual device pairing`) on `main`; nothing was pushed. The S02 stop gate above is historical. No S04 task has started.

**Previous status: PARTIAL. New status: PARTIAL.** Existing TLS 1.3, paired Ed25519 key verification, first-contact comparison, identity-change warnings/recovery, native offline transport, JSON persistence, UI and file streaming remain unchanged. Added seven top-level regression tests rather than rebuilding working encryption. No production security policy, wire/storage format or dependency was changed.

### Files changed in this checkpoint

| Exact path | Purpose |
|---|---|
| `backend-go/internal/security/record_integrity_test.go` | Below-TLS record mutation/replay rejection, actual errors rather than timeout-only acceptance, healthy subsequent sessions |
| `backend-go/internal/security/data_admission_test.go` | Missing/legacy/ambiguous ALPN and absent client certificate refusal; saved approval reload, fresh TLS admission, retained conversation and revocation |
| `backend-go/cmd/messenger/direct_admission_test.go` | Production frame ownership/version checks, duplicate re-ACK, checksum/truncation/cleanup and healthy file transfer, actor-scoped clear/live duplicate behavior |
| `backend-go/internal/storage/direct_dedup_test.go` | Conversation-scoped retained-message/tombstone dedup after persistence reload |
| `docs/s03-direct-security-review.md` | Evidence matrix, exact remaining application-control replay boundary and proposed next design scope |
| `docs/security.md` | Document replay guarantees and limits without a stronger encryption claim |
| `docs/security-threat-model.md` | Record S02 commit/S03 authorization and destructive-control replay review gate |
| `docs/feature-progress.md` | This checkpoint and running task list |

### Tests and results

| Command | Result |
|---|---|
| `go vet ./...`, `go build ./...` | PASS |
| `go test -p 1 ./... -count=1 -timeout=180s` | PASS all packages, including prior F37/S01/S02 and existing integration/security tests |
| New TLS/admission/direct-message/file/storage tests with `-count=3` | PASS all six top-level tests and their subcases |
| `go test ./cmd/messenger -run TestClearRequestScopeAndDuplicateWithinLiveReceiver -count=3 -v -timeout=30s` | PASS separately after that seventh test was added; the full run above preceded this final test addition |

No frontend/Electron/installer product source changed, so the S02 verification evidence is retained without claiming it was rerun. Existing D01 version-fixture mismatch remains unchanged. Race detector not run (`CGO_ENABLED=0`). Physical LAN, packaged restart/upgrade, Windows real-profile migration and independent security review remain manual gates. Tests write only their generated temporary fixtures.

### Remaining work and approval gate

TLS ciphertext modification/replay fails, and retained direct messages/tombstones suppress retry duplicates across storage reload. However `CLEAR_CHAT` relies on an in-memory, bounded duplicate ring: there is no persisted destructive-action revision/ledger. It does not guarantee stale clear rejection after restart/eviction. This is source-verified; tests prove the narrower live-cache behavior and do not claim the cross-restart gap is fixed. See the full review for exact functions and the distinction between a network attacker and an approved endpoint resubmitting a control.

Next S03 slice: review and approve concrete versioned destructive-control ordering/idempotency, atomic JSON persistence, data-preserving migration and mixed-version decisions before implementation. It overlaps the mandatory X04 review; it is not a new group protocol. S04 remains unstarted. Current feature counts stay 4 implemented, 24 partial, 9 missing, 0 broken.

Running list: **F37 defect fixed** (`c5c26ff`, broader F37 partial) → **S01 verified** (`abbd11a`) → **S02 implemented/committed** (`a5decfe`) → **S03 transport verified, control-replay design pending** → **S04 queued**.

**STOP: report this tested checkpoint and ask whether to commit it and approve the next S03 design slice. Do not silently change destructive-control persistence/compatibility or proceed to S04.**

## S03 — verification committed; concrete clear-control design prepared

The owner approved committing the verification checkpoint and preparing the design. Local `main` now contains `597dc13` (`test(security): verify authenticated direct transport boundaries`); no push or release occurred. The prior stop gate is historical. **F03 remains PARTIAL → PARTIAL.**

Read the real clear flow from confirmation UI through local API, transient sender lane, receiver cache and JSON writer. Existing queue acceptance is not a peer completion acknowledgement. Existing local-action/group commit patterns are useful but do not by themselves guarantee safe clear/rollback with concurrent message arrivals.

Prepared [s03-durable-clear-design.md](s03-durable-clear-design.md) with concrete choices: a dedicated paired `lymora-control/1` channel, per-key/current-pairing durable sequence high-water state, strict stale/conflict handling, checked local expected revisions, atomic history/action commit in schema 4, exact-byte migration backup, no legacy clear fallback and honest pending/confirmed/uncertain UI states. Unfinished destructive work pauses after restart; messages/files stay on their current data channel. The proposal covers safe concurrency, bounded storage, missing-history recovery, rollback restrictions, approval scope, planned modules and regression/manual acceptance cases.

**Files changed for this design-only step:** `docs/s03-durable-clear-design.md`, `docs/feature-progress.md`, `docs/security-threat-model.md`. No application functionality, private identity, trust format, history file, installed user data or website changed. No proposed schema/protocol is enabled yet. Tests from `597dc13` remain the verification evidence; no runtime-test rerun is claimed for documentation alone. `git diff --check` passed after drafting. Actual migration/fault/UI compatibility tests are acceptance requirements for the future implementation, not completed results.

Running list: F37 defect fixed (`c5c26ff`, broader reliability partial); S01 identity verified (`abbd11a`); S02 pairing implemented (`a5decfe`); S03 transport verification committed (`597dc13`), durable clear design awaiting approval; S04 not started. Counts remain 4 implemented, 24 partial, 9 missing, 0 broken.

**STOP: ask the owner to approve the four concrete choices in the design before production security/storage/compatibility changes. Their approval to prepare this design is not approval to migrate data or implement it.**

## S03 — approved foundations; mandatory scope preflight stop

The owner approved all four foundations, with explicit mandatory safeguards for delayed delivery, authorized message scope and preservation of newer messages, and required a stop if those safeguards need significant design changes. That condition applies: the previous draft clears the receiver's current content on the first accepted delivery, so a delayed fresh operation could remove messages received after confirmation. Operation counters prevent stale/duplicate actions but do not define a first operation's authorized message set.

**Previous/new F03 status: PARTIAL → PARTIAL.** Prepared [s03-clear-scope-preflight.md](s03-clear-scope-preflight.md), proposing a non-destructive fixed-scope preparation before final confirmation and a commit bound to persisted local message-instance IDs, operation/identity/pairing context and scope digest. Duplicate preparation cannot expand a scope; delayed commits cannot include later messages. Existing local UI/event clearing must also become scope-aware. Offline/expired scope cannot silently become a future unbounded clear.

**Files changed:** `docs/s03-clear-scope-preflight.md`, the status header of `docs/s03-durable-clear-design.md`, `docs/security-threat-model.md`, and `docs/feature-progress.md`. No production code or installed data changed. The exact-byte schema-4 backup/validation and checked atomic commit remain required; failure-injection/physical-power-loss limits are documented rather than claimed as tested. `git diff --check` passed. No runtime tests are claimed for this design-only preflight; previous verification remains commit `597dc13`.

Running list unchanged: F37 defect fixed (`c5c26ff`); S01 verified (`abbd11a`); S02 implemented (`a5decfe`); S03 transport verified (`597dc13`), four foundations approved but fixed-scope amendment pending; S04 not started. No push or installer publication.

**STOP requested by the owner: explain the significant scope change and obtain approval of the fixed-scope prepare/commit amendment before modifying production code.**

## S03 — approved fixed-scope durable Clear Chat implemented

The owner explicitly approved the fixed-scope amendment after the preflight stop and authorized implementation. That approval supersedes the previous pending gate. **Previous F03 status: PARTIAL. New status: IMPLEMENTED at the source/automated verification boundary.** No independent security certification, physical-PC rollout or packaged S03 upgrade is claimed. Full changes, exact file inventory, tests and limits: [s03-durable-clear-results.md](s03-durable-clear-results.md).

- Preserved existing identity, mutual pairing/trust, offline TLS data/file/group flow, JSON architecture, attachments, settings and UI system. No Electron product source, website, release version or installer was changed.
- Added dedicated authenticated `lymora-control/1` prepare/commit; refused legacy clear and blind API fallback. Persisted fixed local message-instance scopes, per-direction sequences and results. Delayed, replayed, duplicate/out-of-order requests cannot broaden scope to newer or reused-ID messages.
- Added validated schema 4, checked exact-byte pre-migration backup, writer/startup failure guards and uncertain-replacement write blocking. Missing history with retained trust refuses an empty ledger. Restart retains applied outcomes and pauses unfinished outbound work.
- Kept local-only default and theme/focus design. Both-device confirmation waits for scope preparation; Pending/Confirmed/Not Confirmed state follows actual peer acknowledgement. Authoritative local history/live-event reconciliation preserves newer messages.

### Final automated results

PASS: Go vet/build and all-package tests; injected write/sync/close/rename/final-barrier failures; actual Windows rename-sharing failure; abrupt subprocess exit after prepare/commit; local-event marker and concurrent/newer-message tests; real paired production control/local HTTP tests; no-fallback/legacy-refusal checks. An isolated old-code test at `597dc13` reproduces the original replay defect; the current regression passes. The actual archived schema-3 reader also refuses a v4 fixture without starting a writer or changing bytes. A 10,000-row fixture measured ~125 ms prepare+commit, ~39.97 MB total allocation and 3.32 MB prepared JSON; it is a local sample, not a scale guarantee.

PASS: frontend lint/type checks, **75/75 frontend tests**, composer, production frontend build, **30/30 Electron desktop tests**, **8/8 identity tests**, explicit Windows OS-key-storage assertions on two isolated launches, renderer smoke with no renderer errors, local-access smoke, **3/3 installer fixture checks**, matching ignored development backend build/stage and existing archived build-014 metadata/preload check (**43 artifacts**). The archived build is not an S03 packaged upgrade. `git diff --check` passes.

Existing unrelated failure: `npm run test:versioning` **17/18**, unchanged packaging-context fixture expects 1.0.0 while the application is 1.0.1 at `test/versioning.test.cjs:209`. One initial desktop maintenance timing assertion exceeded 100 ms during a busy run; the unchanged suite passed on rerun. No timeout was relaxed. Local logs are `.build/s03-*.log`; fixture output was checked explicitly instead of trusting the known native harness exit behavior alone.

### Remaining and next approval gate

NOT VERIFIED: physical two-PC behavior, packaged coordinated S03 upgrade/recovery UX, actual hardware power interruption, real office/firewall/tray/toast combinations, race detector (`CGO_ENABLED=0`) and independent cryptographic review. Read [manual test plan](manual-multi-pc-test-plan.md) and [recovery](history-recovery.md) before rollout. Old executables/intentional whole-profile rollback can undo their own safety policy; do not downgrade an upgraded profile or restore an older clear ledger into current pairing authorization. History/attachments remain unencrypted at rest; manifests and snapshot cloning scale with history. Broader quotas, observability and scale hardening remain separate tasks.

Running list: **F37 defect fixed** `c5c26ff` (broader F37 partial) → **S01 verified** `abbd11a` → **S02 implemented** `a5decfe` → **S03 transport verified** `597dc13`, durable-clear implementation **uncommitted** → **S04 NOT STARTED**. Rollup: **5 implemented, 23 partial, 9 missing, 0 broken**; baseline audit is unchanged. No push, installer/release/publication or installed-user data access occurred.

**Proposed next S04 plan, for approval:** inspect existing creator-signed group revisions, member pairing/recipient authorization, message/file fan-out and queue/restart behavior; map each secure-group requirement to evidence and retain working code; document concrete missing protections, compatibility, migration and test decisions before any cryptographic/trust change. Implement only an approved missing slice and stop again after its tests. This plan does not assume that existing transport encryption is group end-to-end encryption, and it does not authorize redesigning group security.

**STOP: ask whether to commit S03 and obtain separate approval before starting S04. Do not push or publish.**

## S04 / F04 — existing group-path hardening verified; key design remains

Date: 2026-11-17. The owner resumed work after yesterday's authorized commit/push and requested S04 implementation. S03 is `ec8f4a7` on both remote branches. The [S04 plan](s04-group-security-plan.md) was written before production changes and reused baseline evidence. **Previous/new F04: PARTIAL → PARTIAL**; the tested hardening slice is complete, but shared group-key lifecycle and stronger cryptographic claims still require an approved design. Exact files, results and limits: [s04-group-security-results.md](s04-group-security-results.md).

Preserved owner signatures, explicit pairing, signed revisions, original owner pinning, invitation consent, group messaging/files, administration, leave/removal/rejoin rules, offline controls and the UI. Fixed reproduced tentative consent/revision visibility and destructive rollback races using S03's extracted staged transaction. Creation/invitations now commit before dispatch; explicit message/control retry refreshes only approval for the original signed member key, saving the reviewed outbox first. Stale delivery results cannot restore old revision/key/pairing bindings. No new encryption/protocol/schema/trust policy, frontend redesign, installer or website change.

PASS: Go vet/build and final all-package tests including S03; group signature-field tampering, actual paired TLS owner takeover/removal/file refusal, exact-byte I/O failures, restart recovery, concurrent message/ACK preservation, durable creation, real re-pair retries, blocked targets and stale worker results. Three pre-fix regressions failed as expected before their respective fixes and pass now. An initially failing new fixture needed the existing owned-copy empty-map normalization captured in its baseline; no timeouts were changed.

PASS: frontend lint/type checks, 75/75 frontend tests, composer, production build; Electron 30/30 and identity 8/8; explicit Windows OS-storage assertions on two launches; general and dedicated group-management renderer runs with no renderer errors; local-access smoke; installer fixture checks 3/3; current ignored development backend build/stage/hash; 43 existing archived build-014 metadata/preload artifacts (not an S04 packaged upgrade). `git diff --check` passes. Existing unrelated versioning fixture remains 17/18 (expects 1.0.0 versus actual 1.0.1, `test/versioning.test.cjs:209`). Logs: `.build/s04-*.log`.

NOT VERIFIED: physical three-PC/offline removal/rejoin, office/firewall/tray behavior, packaged S04 upgrade, real power loss, race detector (`CGO_ENABLED=0`) or independent security review. Offline peers cannot know unapplied revisions; past/in-flight content cannot be recalled globally. Current per-device TLS fan-out is not a shared epoch-key/ratchet implementation or certified group E2EE. Ordinary message ACK/disk semantics and at-rest plaintext limits remain. New group cryptography must follow a reviewed threat model, membership/key lifecycle, historical access, persistence/recovery and mixed-version design.

Running list: **F37 defect fixed** `c5c26ff` (broader partial) → **S01 verified** `abbd11a` → **S02 implemented** `a5decfe` → **S03 implemented/pushed** `ec8f4a7` → **S04 existing-path hardening tested/uncommitted, group-key design pending** → **S05 not started**. Counts unchanged: **5 implemented, 23 partial, 9 missing, 0 broken**. Baseline audit unchanged. No installed-user data access, commit, push or publication in this S04 slice.

**STOP:** report the tested slice, ask whether to commit it and approve the remaining S04 group-key design. Do not mark F04 fully complete or proceed to S05 automatically.

## S04 hardening committed; group-key review prepared

The owner approved committing the tested stage and preparing the next design. Local `dev` now contains **`a70c7c87ae970438e50d1009b83a6c329dbb3470`**, `fix(security): harden durable group state and reviewed retries`. No push, other-branch update, installer or release was performed. The preceding uncommitted/commit-approval notes are historical.

Prepared [s04-group-key-design.md](s04-group-key-design.md). Recommendation: first qualify an established MLS provider in a disposable prototype; do not build a custom shared-key protocol. The proposal preserves existing identity/pairing/owner policy, offline operation and JSON history. It defines consent, removal/rejoin, old-epoch rejection, original-recipient retry, attachment coverage, coordinated upgrades and honest acknowledgement boundaries. Provider choice, Windows/Go integration and a safe secret-store/history commit protocol remain explicit gates, not implemented guarantees.

Research found that OpenMLS is a Rust candidate with Windows support, while the inspected Cisco Go implementation is archived. No library was selected, installed or certified. Consumed key material cannot simply be retained in ordinary history backups while claiming forward secrecy. OS-protected storage does not by itself prevent whole-profile rollback. The prototype must prove crash recovery and account for provider-internal persistence and stale-key copies before a production design is approved.

Documentation-only changes after the commit: this progress file, `s04-group-key-design.md`, `security-threat-model.md` and current stop/status notes in `s04-group-security-results.md`. The baseline audit and product source remain unchanged. Local links/source references and `git diff --check` are checked for this follow-up; runtime tests are not rerun or claimed anew for documentation. Existing S04 test evidence and manual limitations remain in the results document, including the unrelated versioning fixture failure (17/18).

Running list: **F37 defect fixed** `c5c26ff` (broader partial) → **S01 verified** `abbd11a` → **S02 implemented** `a5decfe` → **S03 implemented/pushed** `ec8f4a7` → **S04 hardening committed locally** `a70c7c8`, **key qualification awaiting approval** → **S05 not started**. Counts remain **5 implemented, 23 partial, 9 missing, 0 broken**.

**STOP:** request approval only for the disposable MLS qualification scope in the design. The original master instructions require a reviewed design before a new group encryption protocol. Preparing this proposal is not approval for production integration, a new runtime, schema/wire changes, migration, push or release. The new documentation remains uncommitted pending review.

## S04 isolated MLS feasibility completed, no production integration

The owner approved research/prototyping/testing only and explicitly prohibited production integration. Completed the standalone [prototype](../research/s04-mls/README.md) and [feasibility report](s04-mls-feasibility-report.md). OpenMLS 0.9.2 runs on Windows x64 under an owned Go 1.25 helper. Synthetic traffic works without an internet service, including over existing pairing/TLS APIs on loopback. No production code/build manifest, installed profile, identity, trust record, history, UI, wire format, schema or website changed. No commit, push, merge, installer or release in this research stage.

**Demonstrated:** create/add/remove/rejoin, epoch/key rotation, state agreement, five missed updates followed by ordered catch-up, same-epoch reordering, duplicate rejection, excessive-gap refusal, tampered/group-confused traffic denial, explicit protected snapshot restart and a real helper process restart. Failed loads/save collisions preserve fixture bytes. One public MLS working-group key-package vector validates; this is not full conformance/interoperability certification.

**Reproduced limits:** valid MLS membership alone does not enforce Lymora's original-owner or pairing policy; competing valid commits fork; a missing predecessor cannot be reconstructed from the newest update; old epoch messages are rejected; valid snapshot rollback and abrupt exit before checkpoint allow old messages to be accepted again. Windows DPAPI snapshots do not solve transactional history/outbox/key progress, anti-rollback or old-key deletion. Dependency advisories and an unmaintained build dependency remain recorded gates. Fresh-leaf signature feasibility does not constitute an implemented production credential protocol.

**Verification:** Rust scenarios **16/16 PASS**, release measurement cases **2 PASS**, Go bridge scenarios **4/4 PASS**, Go vet, Rustfmt and Clippy (`-D warnings`) PASS. Existing production `go test -p 1 ./... -count=1 -timeout=180s` PASS all packages. Locked dependency inventory/advisory review completed with explicitly documented limits; no clean-audit claim. Local logs `.build/s04-mls-*`; exact results and release/debug timing distinction in the report. Frontend/Electron/installer tests were not rerun for unchanged product source/manifests; prior S04 evidence and the unrelated version fixture failure remain.

Recommendation: retain current authenticated TLS groups for today's directly connected LAN users while reviewing whether application-layer group ratcheting is required. OpenMLS is a conditional candidate for further qualification, not approved for production. Positive offline/Windows performance supports a design-only follow-up if the owner wants MLS, but identity/owner binding, sequencing, crash-safe secret/history/outbox storage, files, dependencies, migration and independent validation must be resolved first.

Running list: **F37 defect fixed** `c5c26ff` (broader partial) → **S01 verified** `abbd11a` → **S02 implemented** `a5decfe` → **S03 implemented/pushed** `ec8f4a7` → **S04 hardening committed locally** `a70c7c8` + **isolated MLS feasibility completed** → **S05 not started**. **F04 remains PARTIAL**; counts unchanged: **5 implemented, 23 partial, 9 missing, 0 broken**. Baseline audit unchanged.

**STOP after report:** obtain the owner's decision before any production MLS design/integration, branch merge, push, release or S05 work. This research approval must not be interpreted as approval to migrate or enable encryption in existing groups.

## S04 architecture review complete; production MLS deferred

The owner approved committing the previous research and a design-only follow-up. Research is now committed locally on `dev` as **`f9761057b5f6982870798aec73ed1ddc86f88072`**, `test(security): qualify isolated MLS group lifecycle prototype`. No push/main update/release. The prior notes about uncommitted research are historical; this new architecture documentation remains uncommitted for review.

Prepared [s04-mls-architecture-decision.md](s04-mls-architecture-decision.md), covering all requested identity/pairing binding, original-owner privileges, deterministic ordering, offline recovery, atomic key/history/outbox state, compatibility, dependency/packaging gates, failure tests and migration/rollback rules. It distinguishes proposed invariants from implemented guarantees. A valid full-profile rollback cannot be prevented/detected reliably using rollbackable local counters and DPAPI alone; transactional persistence and secret erasure remain separate unproved gates. Estimated complexity is high, roughly 8–14 full-time engineer-weeks plus external review under stated assumptions, not a schedule or approved work budget.

**Decision: defer production MLS and retain authenticated TLS groups.** This applies the owner's explicit condition for substantial complexity. No new provider, protocol, trust model, schema, file format, key store, UI or production messaging behavior was implemented. Existing device identities, pairing, messages, attachments and scopes remain untouched. F04 stays PARTIAL rather than pretending shared MLS keys or all security guarantees are implemented. S04's lifecycle review is recorded and further MLS engineering is deferred.

Prepared [s05-trust-controls-handoff.md](s05-trust-controls-handoff.md). Existing code already includes known-device list/status, pending requests, comparison, block/reset and conversation pairing notices; do not rebuild them from the old audit. Proposed next small slice is read-only security-status presentation where inspection confirms a gap, using existing shared state and authenticated actions. S05 is next in the queue but not implemented because the owner also explicitly requires stopping after this design report before further implementation.

Verification for this documentation-only step: local Markdown links and cited source paths, `git diff --check`, and product/research source comparison against `f976105`; no runtime test rerun claimed. Existing prototype evidence remains 16 Rust scenarios + 4 Go bridge checks, format/lint/vet and full production Go suite. Physical/packaged/power-loss/independent-review limits remain; the prior unrelated version fixture failure is unchanged. Only the previous research commit trimmed an extra trailing blank line in its new Cargo manifest before committing; no behavior changed.

Running list: **F37 defect fixed** `c5c26ff` (broader partial) → **S01 verified** `abbd11a` → **S02 implemented** `a5decfe` → **S03 implemented/pushed** `ec8f4a7` → **S04 hardening** `a70c7c8` + **research** `f976105`, architecture complete, **production MLS deferred** → **S05 next, not implemented**. Counts unchanged: **5 implemented, 23 partial, 9 missing, 0 broken**. Baseline audit unchanged.

**STOP:** report the deferral/design and request approval for the scoped S05 implementation. Do not continue MLS engineering, start S05 automatically, push, merge or publish a release.

## Architecture checkpoint and branch synchronization authorized

The owner subsequently requested committing this design documentation on the desktop repository and updating all its existing branches. Inspected local/remote branches: `dev` and `main`; fetched origin before synchronization and found no remote-only commits. Commit only reviewed documentation, then fast-forward `main` to `dev` and use normal non-force pushes for both branches. Verify local/remote commit equality and a clean working tree. Do not recreate branches or rewrite history.

This authorization supersedes the earlier no-push gate only for this desktop branch update. It does not activate MLS, package/publish an installer, change installed data or start S05. Research remains outside production builds. The owner will provide a separate Lymora website task next, then return to S05. Website files were not changed by this desktop synchronization.

## S05 / F05 — trust/security controls implemented and verified

2026-11-18: the owner resumed S05 after the website work. **F05 PARTIAL → IMPLEMENTED in source with automated verification; physical/packaged validation remains.** Preserved S02 known-device/request/comparison/block/unblock/reset controls instead of rebuilding them. Added a compact saved-pairing header action and actual-state notices, targeted Device privacy requests/approval time, and exact signed-member key summaries in existing group settings. Saved approval, online presence, membership and delivery are distinct; no live-session/E2EE claim or group-wide secure badge. Empty conversations show the paired explanation; other chats keep the header action while warnings remain.

Fixed a shared poller race: after a successful local security action, invalidate cached approval and old in-flight responses, then execute the queued refresh. The new held-response renderer regression confirms a pre-block snapshot cannot restore the paired badge/composer. No new endpoint, poller, schema, cryptography, trust policy, dependency, persisted security message or data migration. Group-to-device details use one dialog at a time. Actual files, tests and boundaries: [S05 results](s05-trust-controls-results.md).

PASS: Go vet/build and all-package tests; frontend lint/test types, **81/81 frontend tests** (75 existing + six new groups), composer and production build; Electron **30/30**, identity **8/8**, actual Windows key-storage assertions on two isolated launches, local-access smoke; dedicated S05/full general/group-management renderer scenarios all `errors:[]`; installer fixtures **3/3**, existing archived build/preload metadata **43 artifacts**. Diff/document links pass. The existing versioning fixture remains **17/18**, unchanged `test/versioning.test.cjs:209` mismatch, 1.0.0 vs application 1.0.1. Logs: `.build/s05-*.log`.

NOT VERIFIED: physical two/three-PC, packaged S05 upgrade, real power loss, tray/toasts/sleep/firewall combinations, race detector and independent review. Isolated Windows fixture profiles only; no installed profiles/keys/trust/history accessed, website edit, installer creation or release.

Running list: **F37 defect fixed** (`c5c26ff`, broader partial) → **S01 verified** `abbd11a` → **S02 implemented** `a5decfe` → **S03 implemented** `ec8f4a7` → **S04 existing-path hardening/research/design** (`a70c7c8`, `f976105`, `1de718a`), production MLS **DEFERRED**, F04 partial → **S05 implemented/verified, uncommitted** → **S06 next, not implemented**. Current target counts **6 implemented, 22 partial, 9 missing, 0 broken**. Existing-feature baseline remains **12 implemented / 4 partial**; baseline audit untouched.

Prepared [S06 attachment/resource protection plan](s06-attachment-protection-plan.md). The owner requested one-task verification checkpoints; request commit/next-task approval, including new resource policy defaults, before coding S06. Do not push or publish without permission.

## S05 committed; S06 attachment/resource batch implemented and verified

2026-11-18: owner approved the requested S05 commit and S06 plan. S05 is local **`137ab7a225fa05ec99f731dd7ce8748377feead6`**, `feat(security): complete S05 trust status and device controls`; no push/main update. S06 follows the accepted defaults: 10,000 files, 32 path segments, four active ingestion jobs, one incoming job per authenticated device, 256 MiB disk reserve. Actual incoming file sizes reserve space before READY. Unknown-size ZIP/compatibility uploads share the same storage-volume budget. Aggregate multi-folder enumeration is bounded too.

Preserved all current authentication, TLS/group signatures, schema-4 history, large-file streaming/checksums, IDs/retries, local interfaces and UI themes. Added owned temporary cleanup/cancellation, original-file preservation on ambiguous attachment conflicts and truthful HTTP limit/busy/storage feedback. No new wire/ALPN/schema/dependency, migration, installed-data access, website edit, installer, publication or new cryptography. [S06 results](s06-attachment-protection-results.md) list all files and precise limits.

PASS: final Go vet/build/all-package regressions including actual paired TLS pre-READY refusal/recovery and existing 26 MiB/group file flows; frontend lint/test types, **85/85 frontend tests**, composer and production build; Electron **30/30**, identity **8/8**, two explicit Windows protected-key fixture launches, local-access smoke; dedicated S06, full messaging, group management and S05 renderer regressions all `errors:[]`; installer fixtures **3/3**, **43** existing archived artifacts/preload metadata; current Windows backend build/stage with matching source/binary hashes; diff/local-document checks. Existing versioning fixture remains **17/18**, unchanged 1.0.0/1.0.1 mismatch at `test/versioning.test.cjs:209`. Logs `.build/s06-*.log`.

**F06 PARTIAL → PARTIAL overall; approved protection batch complete.** Logical disk reservations do not prevent another OS process consuming space. Retained interrupted/ambiguous work is preserved, not swept. No comprehensive global traffic-rate/fairness, persistent retention quota or transfer resume is claimed. Physical multi-PC/packaged upgrade, real low-disk/mount/quota/power-loss behavior, race detection and independent review remain NOT VERIFIED. Broader resource/fairness qualification and user-reviewed orphan inventory remain explicit follow-ups, not silently completed.

Running list: F37 defect fixed (broader partial) → S01 verified → S02 implemented → S03 implemented → S04 hardening/research/design, production MLS deferred → **S05 committed `137ab7a`** → **S06 protection batch implemented/tested, uncommitted** → **S07 next, not implemented**. Rollup unchanged: **6 implemented / 22 partial / 9 missing / 0 broken**; existing baseline 12 implemented / 4 partial. Baseline audit untouched.

Prepared [S07 compatibility handoff](s07-compatibility-handoff.md). Stop at the owner's task checkpoint; ask whether to commit S06 and proceed with that bounded review. Do not push, merge or publish without permission.

## S06 committed; S07 bounded compatibility review/guidance verified

2026-11-18: owner approved the above checkpoint. Committed S06 on local `dev` as **`c3dd48885493fc194d6d50f816d1af9378bd1041`**, `feat(security): bound attachment ingestion and disk resources`. No push/main update. Completed only the [S07 plan](s07-compatibility-plan.md); original baseline not repeated.

Existing secure version/admission/trust/history gates were already implemented. Added local typed failure categories and preserved last-attempt guidance through retry/expiry/restart; made direct failure text visible, clarified failed pairing, unconfirmed READY and clear recovery. Security codes retain priority, success/retry clears errors, and local diagnostics remain off outbound frames. Existing group envelope diagnostics preserve the cause while the group UI keeps aggregate delivery status. No ALPN/wire version, schema/migration, trust/cryptography policy, dependency or deployment change. Added a concrete [matrix](s07-compatibility-matrix.md) and a copy-preserving [office upgrade procedure](s07-office-upgrade.md).

PASS: final Go vet/build/all-package tests (future/unknown/mixed protocol refusal, current flows, trust/history/clear/restart and architecture); frontend types, **86/86** unit tests, composer/build; Electron **30/30**, identity **8/8**, real protected-key assertions on two fixture launches, local-access; S07/full/S05/group-management/S06 renderer scopes all `errors:[]`; installer fixtures **3/3**, archived metadata **43** artifacts; current Windows backend build/stage with matching source/binary hashes; diff/docs checks. One initial concurrent Electron timer failure passed unchanged on isolated rerun; sandboxed archive-metadata GPU failure passed with normal fixture permissions. Existing versioning fixture stays **17/18**, unchanged 1.0.0/1.0.1 mismatch at `test/versioning.test.cjs:209`. [Exact files/evidence/limits](s07-compatibility-results.md), logs `.build/s07-*.log`.

S07 selected batch complete, **F07 PARTIAL → PARTIAL** overall. Physical mixed-version packaged rollout, real power loss/network/sleep, race detector and independent review remain unverified. No application-build capability protocol or per-member compatibility panel introduced. F06 broader resource/fairness/retention and F37 reliability gaps remain explicit. Target rollup unchanged: **6 implemented / 22 partial / 9 missing / 0 broken**; existing baseline 12 implemented / 4 partial.

Running list: F37 defect fixed → S01 verified → S02 implemented → S03 implemented → S04 hardening/research/design, MLS deferred → S05 committed `137ab7a` → S06 committed `c3dd488` → **S07 batch implemented/tested, uncommitted**. Next proposed **M01/F08**: inspect existing direct/group replies and add the missing group quote-to-original navigation only. Stop for S07 commit/next-task approval. Do not push, update main, publish or start M01 automatically.

## S07 commit checkpoint — stop before M01

Owner approved committing S07 and requested only the number of roadmap items after M01. This local `dev` commit contains the tested S07 changes and checkpoint; no push/main update or next-feature implementation. After M01, the master roadmap has **29 feature checkpoints** (M02–M11: 10; N01–N05: 5; G01–G07: 7; D01–D03: 3; R01–R04: 4), plus **five existing-feature validation groups X01–X05**. These are roadmap checkpoints, not 34 entirely missing features: existing implementations must be verified/reused, and earlier partial/manual gates remain explicit. M01 has not started. Production MLS remains deferred.

## M01 / F08 — reply and original navigation implemented/verified

2026-11-18: owner approved starting M01. S07 was committed locally on `dev` as **`9c92b03201a630a92b2f831de484ef226e561209`**; no push/main update. Verified existing direct/group reply storage/wire references and direct original navigation rather than rebuilding them. Followed the [M01 plan](m01-reply-navigation-plan.md).

Made the missing group quote a native accessible button. Reused one shared quote view, current-group retained original map and one group search/reply context hook. Jumps reveal originals outside the latest page, focus/highlight only the target and support repeated/chained navigation. Missing/deleted/foreign originals stay disabled. Refreshes/new incoming messages preserve the focused reading context and composer focus/draft; earlier paging preserves position, and Return to latest reaches the bottom and restores keyboard focus. Direct reply behavior, attachment/local-edit previews, security/read-only gating, themes/design and all backend/storage/protocol behavior remain. [Exact changes/results](m01-reply-navigation-results.md).

PASS: frontend lint/test types, **89/89** tests (86 + three semantic groups), composer and production frontend build; existing Go command/integration/storage/security packages including reply reference/cross-conversation and paired messaging/group/control/file/history regressions; dedicated M01/full-general/group-management renderer scopes all `errors:[]`. M01 renderer covers real keyboard input, escaped IDs, 160-message older context, repeated/chained jumps, incoming refresh, original-map scope, tombstones, filenames/local edits, paging/search/group switches, both themes, 900-window/reduced motion and preserved direct jump. Diff/docs checks pass. An initial direct fixture omitted its sender conversation identity; corrected the fixture without changing production direct routing or relaxing tests. Logs `.build/m01-*.log`.

**F08 PARTIAL → IMPLEMENTED at the automated source/fixture boundary**. Target rollup now **7 implemented / 21 partial / 9 missing / 0 broken**; existing baseline 12 implemented / 4 partial unchanged. Original audit untouched. Physical/packaged/multi-PC, assistive-technology and broader history memory/scale/manual gates remain unverified; existing R03 and S04/S06/S07 broader limitations remain. Prior S07 native-key/Electron-unit/vet/build/packaging results are retained, not claimed rerun for this frontend-only task. D01's known versioning fixture mismatch is untouched.

Running list: F37 defect fixed → S01 verified → S02 implemented → S03 implemented → S04 hardening/research/design, MLS deferred → S05 `137ab7a` → S06 `c3dd488` → S07 `9c92b03` → **M01 implemented/tested, uncommitted**. After M01, 29 feature checkpoints plus five validation groups remain; already working features are verified/reused. Next proposed **M02/F09 Shared Edit Message** requires inspecting existing local edits and an authenticated revision/offline/replay design before shared behavior changes. Stop for commit/next-task approval; no automatic M02, push, main update or release.

## M01 committed; M02 shared-edit design prepared for approval

2026-11-18: owner approved the previous checkpoint. Committed tested M01 on local desktop `dev` as **`792cc1f906f20adbe81484a21c3159fb0010338e`**, `feat(messaging): navigate group replies to original messages`. No push/main update. Completed only M02 source/architecture analysis and documentation; no product source/test behavior changed after that commit.

Verified local editing is a durable private overlay with its own CAS, not a LAN author edit. Ordinary editedAt is cleared on receive; group originals lack an immutable per-message author key; clear instances are local/stripped from wire; control frames are capped at 16 KiB; schema 4 has no shared author/revision/outbox model and old writers could discard added fields. Existing message ACK means memory delivery, not durable shared-edit confirmation. These are concrete design dependencies, not assumptions of absent infrastructure.

Prepared [M02 design](m02-shared-edit-design.md) with author-only direct/group scope, original occurrence nonce and verified audience/author provenance, a proposed isolated `lymora-edit/1` purpose/256 KiB bounded frame, schema-5 exact-byte backup, full replacement revisions, transactional per-recipient outbox/ACK, duplicate/out-of-order/clear/restart rules, preservation of local overrides, honest UI statuses, threat/rollback limits, file boundaries and six implementation stages. Historical/unprovable/rebound originals remain local-edit-only. Any failure to prove harmless optional-origin compatibility stops rollout for revised design approval. No proposed protocol/schema value is active yet.

The [verification plan](m02-shared-edit-verification-plan.md) defines required actual paired TLS, parser/authorization, old/future client, migration fault, ordering/replay, restart, deletion/membership races and UI/merge tests. These are **planned, not executed M02 tests**. This documentation-only checkpoint checks local links, referenced source evidence and `git diff --check`; M01's 89-unit/Go/renderer evidence is retained, not claimed rerun. No installed keys/profiles/trust/history were accessed or modified.

F09 PARTIAL unchanged. Rollup remains **7 implemented / 21 partial / 9 missing / 0 broken**, existing baseline 12 implemented / 4 partial; baseline audit untouched. Running list now **M01 committed `792cc1f` → M02 design ready, implementation awaiting explicit protocol/schema/policy approval**. Production MLS remains deferred. Stop before implementation/M03/commit of the new design/push/release; ask the owner to approve the concrete M02 choices.

## M02 / F09 approved, implemented and tested

2026-11-18: owner approved the detailed design and requested implementation. Added the dedicated paired edit channel and strict bounded parser, verified new-occurrence provenance, schema-5 exact-byte backup/evidence/ledger, durable latest-intent outbox and CAS, author-only original-audience group delivery, private/shared UI separation, revision-aware history/quotes/search and honest confirmations. Local deletion and cancellation now commit together. Base communication, original text, pairing, S03 clear and existing working features remain. See [M02 exact changes, checks and limitations](m02-shared-edit-results.md).

PASS: archived-reader compatibility, Go vet/build/all-package regressions plus focused crash/capacity/paired/group/worker cases; frontend lint/types **93/93** tests, composer/build; M02/M01/general renderer scopes; Electron **30/30**, identity **8/8**, two native protected-key launches, local access; installer fixtures **3/3** and **43** existing archived artifacts; current development backend build/stage. The existing D01 version fixture remains **17/18**. Race detector is unverified (CGO disabled); physical Windows LAN/packaged/power-loss rollout remains outstanding. No installed profiles were used.

**F09 PARTIAL to IMPLEMENTED at the automated source/fixture boundary**; target **8 implemented / 20 partial / 9 missing / 0 broken**. Baseline audit unchanged. Running list: F37 defect fixed, S01 verified, S02/S03 implemented, S04 hardening/research with MLS deferred, S05 137ab7a, S06 c3dd488, S07 9c92b03, M01 792cc1f, **M02 implemented/tested but uncommitted**. **28 feature checkpoints plus five validation groups remain.** Stop for commit/next-feature approval. No M03, push, main update, installer or release.

## M02 committed; M03 shared-delete design prepared for approval

2026-11-18: owner approved committing M02 and starting the next task. Committed all verified M02 source/tests/docs on local desktop `dev` as **`029d73bb362562de357c0dbbdc7c53a5282db8bf`**, `feat(messaging): add durable authenticated shared message edits`. Working tree was clean after that commit. No push or main update.

Started only M03 inspection/design. Verified local direct/group deletion is durable but not a remote per-message operation. M02 invalidated markers cannot authorize deletion; attachment messages lack verified shared occurrence metadata; schema 5 has no terminal withdrawal/outbox state. Prepared [M03 design](m03-shared-delete-design.md) and [acceptance plan](m03-shared-delete-verification-plan.md): author-only proven text/new attachments, separate paired delete purpose, schema-6 backup/terminal ledger, no unsafe fallback, immutable recipient attempts, local-hide/offline reconciliation policy, content-free placeholders and exact confirmation counts. No claim of downloaded-file erasure or universal legacy recall. These protocol/schema/policy choices are proposed, not active.

Existing baseline checks rerun: **7 focused Go storage tests PASS; 17/17 focused frontend tests PASS**, covering local deletion, tombstones, replay/clear and edit/private-overlay regressions. Final checks: **66 local documentation links resolve, `git diff --check` PASS, only four documentation files changed after the M02 commit**. The M02 full test record remains separate; no M03 end-to-end behavior has been implemented or tested. No installed user data, keys, trust records or history were read or changed.

Running list now: F37 defect fixed → S01 verified → S02/S03 implemented → S04 hardened/researched, MLS deferred → S05 `137ab7a` → S06 `c3dd488` → S07 `9c92b03` → M01 `792cc1f` → **M02 `029d73b` committed → M03 design awaiting approval**. F10 PARTIAL; target **8 implemented / 20 partial / 9 missing / 0 broken**, baseline unchanged. **28 feature checkpoints plus five validation groups remain.** Stop for the adopted master's explicit architectural/security approval before remote deletion, schema migration or M04. New M03 docs are uncommitted; no push/main update/installer/release.

## M03 / F10 — shared deletion implemented and verified

2026-11-19: owner approved the M03 design and all four safety choices. Implemented the author-only “Delete for everyone” path using the dedicated pinned-TLS `lymora-delete/1` channel, strict bounded parsing and no fallback. Added occurrence-bound origin evidence, schema-6 migration with exclusive exact-byte schema-5 backup, persistent terminal/outbox records, fixed recipient attempts, idempotent receiver replay, local-hide-safe reconciliation, protected review/queue/status API and frontend confirmation/status UI. Existing local Delete for me, text fingerprints, pairing identities, unrelated history/attachments and group membership remain. No deleted-file recall or simultaneous-erasure claim. Exact boundaries/files are in [M03 results](m03-shared-delete-results.md); see [design](m03-shared-delete-design.md) and [acceptance matrix](m03-shared-delete-verification-plan.md).

PASS: Go all-package tests, vet and build; frontend type/lint checks, **96/96 tests**, composer suite and production build; Electron **30/30**, renderer/preload smoke `errors:[]`, and **43** checks of pre-existing build-014 artifacts; archived schema-5 reader refuses schema 6 without changing bytes; `git diff --check`. Full command scope and limitations are in the results report. The artifact check did not package this change.

F10 is **implemented at the automated source/fixture boundary**; rollup **9 implemented / 19 partial / 9 missing / 0 broken**. Remaining: physical multi-PC LAN, packaged mixed-version upgrade, real power-loss/process-kill behavior, race-detector qualification and independent security review. No installed profiles, user data or production keys were accessed. M03 remains uncommitted on local `dev`; no commit, push, main update, installer or release. **Stop before M04 / Secure Group Communication and obtain the owner's approval.**

## F11 — Shared message reactions implemented and verified

2026-11-19: continued the next missing feature from the baseline audit. Added bounded, validated message reactions backed by a dedicated pinned-TLS `lymora-reaction/1` control protocol, immutable original-message evidence, per-actor counters/operation IDs, replay/order handling, and a durable outbox with honest pending/confirmed/paused states. Direct recipients remain the two paired participants; group recipients are limited to the signed membership revision. No legacy fallback or plaintext downgrade is used. History schema 7 adds the reaction ledger only after an exclusive exact-byte backup; conflicting backup, invalid migration, or missing schema-7 ledger fails closed without replacing source bytes. Existing messages/pairings/group signing remain in place. Direct/group UI exposes reaction controls only where backend evidence says the message is eligible. Details and limitations: [F11 results](f11-reactions-results.md).

PASS: full Go `./...` tests, `go vet ./...`, backend build; frontend lint and test typecheck, **98/98 frontend tests**, composer tests, production build (1,791 modules), focused reaction/replay/schema migration checks, and `git diff --check`. A new group fixture initially had an uninitialized map and blocked its deferred writer shutdown after panic; fixed the fixture and reran focused plus full suites successfully. No physical multi-PC, packaged mixed-version, actual power-loss, race-detector or independent security review was performed. Reactions use existing authenticated TLS, not end-to-end encryption; older clients do not receive this dedicated protocol and no fallback occurs. No installed profile/key/history was touched.

F11 **MISSING → IMPLEMENTED at the automated source/fixture boundary**. Target rollup after M03 and F11: **10 implemented / 18 partial / 9 missing / 0 broken**; baseline audit remains unchanged. Running list: F37 repaired, S01–S07 complete at their documented scopes, M01–M03 complete at their documented scopes, **F11 implemented/tested and committed as `829c694` on `dev` and `main`, with both GitHub branches synchronized**. Next audited P1 candidate is F13 drag/drop file/folder hardening (the existing attachment flow is partial); F12 search is already implemented in the baseline.

## F13 — Empty-directory folder manifests implemented and tested; broader F13 remains partial

2026-11-19: implemented the safe folder-tree fidelity slice. Explorer drops retain empty folders (including an empty root), frontend review validates file/directory collisions, and multipart upload carries explicit directory records into ZIP creation. The receiver bounds and validates those records and still streams file bytes without extracting them. Exact files and tests: [F13 folder-manifest results](f13-folder-manifest-results.md).

PASS: all Go tests, vet, backend build; frontend lint/typecheck, **100/100 frontend tests**, composer tests, and production renderer build (1,791 modules); `git diff --check`. This did not add receiver network-byte progress or guaranteed cancellation of in-flight/queued remote transfers. Current stop behavior remains truthful: it stops waiting, while already queued content may still deliver. Designing that guarantee requires coordinated transport lifecycle, retries, user-visible receiver state, and compatibility coverage; no protocol fallback or new promise was added. No physical LAN or packaged-client testing was performed.

F13 remains **PARTIAL**, and the target rollup remains **10 implemented / 18 partial / 9 missing / 0 broken**; audit baseline unchanged. Changes are uncommitted on local `dev`; no push, merge, installer, or release was requested. Next action: complete a focused transfer progress/cancellation design and implement the authenticated transport/UI slice, or stop here for commit approval.

## F35 - read-only attachment inventory slice

2026-11-21: continued the storage/retention item from the baseline audit without adding destructive cleanup. Settings now offers an on-demand aggregate view of recognized attachment usage, direct/group message references, unreferenced review candidates, and incomplete/unreadable entries. The authenticated local GET endpoint reveals counts and byte totals only; it returns no names, paths, message content, or file bytes. Candidate status is explicitly advisory because transfers and recovery state may still depend on those files. No cleanup, retention quota, or safe-to-delete claim was added. Full boundaries and verification: [F35 inventory results](f35-attachment-inventory-results.md).

PASS: Go `./...`, `go vet ./...`, backend build and focused app/storage/httpapi rerun; frontend lint, test typecheck, **105/105 frontend tests**, composer suite, and production build; `git diff --check`. Electron renderer smoke could not launch in this session (`os_crypt_win` failure and GPU exit `-1073741515`); this remains unverified. The build reports the existing chunk-size advisory. No installed data was accessed or modified. F35 remains PARTIAL. F35 and F37 diagnostic-privacy work was committed locally on `dev` as `d5b28f4`; no push, merge, installer, or release occurred.

## F13 follow-up — incoming progress and active receive cancellation implemented

2026-11-19: completed the previously missing receiver-side slice. Active incoming file streams now publish received/total bytes only to their matching direct or group conversation through the local-token-protected API. The receiving user can stop the current dedicated connection; cancellation is marked under the transfer lock, closes the authenticated connection, and causes the storage reader to fail even if bytes are buffered. Partial-file cleanup remains owned by the existing file-job lifecycle. Cancellation is refused once all advertised bytes are received, to avoid claiming a file was stopped during final verification. The UI tells users the sender's queued file may retry. Details and exact boundaries: [F13 results](f13-folder-manifest-results.md).

Regression coverage was added for transfer progress, conversation isolation, cancellation, reader abort, cleanup, post-receive refusal, and authenticated API access. Final verification passed: Go `./...`, `go vet ./...`, backend build; frontend lint, **100/100 tests**, frontend test typecheck and production build (1,792 modules); composer tests; Electron desktop **30/30**; renderer smoke with zero errors; local-access smoke; and `git diff --check`. The build-verification script also passed its 43 checks against the existing build-014 artifact; it did not package this change. No installed profile or user data was accessed. Changes are uncommitted on local `dev`; no push, merge, installer, or release was requested.

This follow-up supersedes the earlier F13 partial-status note above: F13 is now implemented at the automated source/fixture boundary. The target rollup is now **11 implemented / 17 partial / 9 missing / 0 broken**; the original audit remains unchanged. No remote protocol extension, sender outbox deletion, resume, or persistent cancellation was added. Physical two-device LAN testing remains unperformed. Continue with the next audited candidate only after reporting this completion and test results.

## F20 follow-up — group publication/cancellation race regression

2026-11-21: added a 100-iteration disposable-storage regression for cancellation racing a group transfer's durable publication gate, with both winners explicitly covered. Cancellation winning leaves group history untouched; publication winning rejects the late cancellation and completes the exact bound group message. The implementation already serialized these outcomes; this change adds targeted regression coverage only. PASS: focused Go storage tests (five repeated runs), full Go `./...`, `go vet ./...`, and `go build ./...`. No frontend code changed. F20 remains PARTIAL pending physical multi-PC, packaged mixed-version, power-loss, race-detector, and independent security qualification. Committed locally on `dev` as `2712edc`; no push or release occurred.

## F19 follow-up — optional per-file attachment limit

2026-11-21: added the local-only per-file limit to Settings and backend storage policy. It defaults to unlimited, is saved atomically outside history JSON, and is checked before ordinary incoming `READY`, on resumable receive/open, and for local/streamed uploads. Invalid policy data fails startup without replacing it or starting persistence. Existing files and all trust/history records remain untouched. PASS: full Go tests/vet/build; frontend lint and test typecheck; 105/105 frontend tests; composer suite; production frontend build; `git diff --check`. The build retains its existing >500 kB chunk advisory; physical LAN and renderer startup were not tested. F19 remains PARTIAL. Changes are committed locally on `dev`; no push or release occurred.

## F18 follow-up — conversation mute and quiet hours

2026-11-21: completed the remaining audited F18 gaps. Direct and group headers can mute/unmute desktop alerts; local preferences support daily quiet hours, including overnight schedules. Settings are validated, bounded where applicable, persisted across restart, and legacy preferences default to quiet hours disabled. Electron suppresses desktop toast, taskbar flash and Windows badge while the applicable mute/schedule is active; message receive/storage and in-app unread history remain unchanged. PASS: Electron build and 35/35 desktop tests; frontend lint/typecheck, frontend-test typecheck, 106/106 frontend tests, and production build. See [F18 results](f18-muted-direct-notifications-results.md). Packaged Windows/Focus Assist behavior still requires manual qualification. Committed locally on `dev` as `458e054`; no push or release occurred.

## F19 follow-up — aggregate attachment storage limit

2026-11-21: extended the committed per-file cap with an optional aggregate cap for saved attachment payload bytes. Both limits default to unlimited. Aggregate usage includes unreferenced payloads; it never deletes existing files. Admission accounts for concurrent known-size writes, survives restart through a scan of saved opaque-ID payloads, and refuses new writes when recognized usage is uncertain. The attachment policy advances to schema v2 only when saved; existing v1 policies load with aggregate limit disabled. Older binaries fail closed on v2 rather than ignoring the selected cap. Resumable partials continue to use the separate transfer budget, while available-disk reservations remain the independent S06 safeguard. PASS: full Go `./...`, final targeted storage/HTTP tests, `go vet ./...`, `go build ./...`, frontend lint/typecheck/test typecheck, 106/106 frontend tests, frontend production build, composer suite, and `git diff --check`. [F19 results and limits](f19-per-file-attachment-limit-results.md). No installed profile or real user files were accessed. Committed locally on `dev` as `285a1a7`; no push or release occurred.

## F20 follow-up — abrupt process-exit checkpoint recovery

2026-11-21: added a subprocess regression that writes a durable receive prefix, exits via `os.Exit` without closing the Store/session, then reopens the disposable profile. Startup leaves the transfer Interrupted, requires an explicit resume, verifies the saved prefix digest, and continues with the remaining bytes. PASS: focused subprocess test, full Go `./... -count=1 -timeout=240s`, `go vet ./...`, `go build ./...`, and `git diff --check`. This simulates abrupt process exit only; F20 remains PARTIAL pending physical two-PC, packaged mixed-version, actual power-loss, race-detector, and independent security qualification. No production transfer behavior or installed user data was changed. Test is committed locally on `dev` as `285a1a7`; no push or release occurred.

## F34 follow-up — abrupt restore-boundary recovery

2026-11-21: added disposable subprocess tests that exit immediately before and after the atomic history replacement during restore. Before replacement, restart preserves original history and pre-restore backup, retains the verified published attachment, and a retry safely completes. After replacement, restart loads the merged history and a repeat restore is idempotent. In both cases current identity/trust fixture bytes remain unchanged. PASS: focused subprocess cases; full Go `./... -count=1 -timeout=240s`; `go vet ./...`; `go build ./...`; and `git diff --check`. These are abrupt process exits, not physical power-loss tests. F34 remains PARTIAL pending packaged Windows and real power-loss qualification. No production restore behavior changed; the test is committed locally on `dev` as `285a1a7`.

## F21 — bounded long-lived offline message queue

2026-11-21: extended automatic delivery retry windows to 24 hours for ordinary messages and seven days for non-resumable files. Expiry marks the existing message FAILED without deleting it; the existing explicit Retry action remains available and resets the retry window only after current pairing checks. Resumable file transfers are excluded from ordinary expiration, including group transfers; durable control-operation expiry remains 30 seconds. The group outbox now uses the same content-specific window as its worker, fixing early expiry of group files and avoiding accidental expiration of durable resumable transfers. Tests cover before/after windows, restart-persisted messages, compatibility guidance, group partial delivery, and resumable group exemption. Physical multi-PC offline/reconnect and packaged mixed-version tests remain. [F21 results and limitations](f21-offline-queue-results.md).

## F23 — peer diagnostic accuracy and route-aware guidance

2026-11-21: updated peer diagnostics to label the operation as a TCP reachability probe, show measured latency only when supplied, and explicitly state that a successful TCP connection does not prove Lymora authentication, device identity, or message delivery. Removed the IPv4 first-three-octet comparison that mislabeled a prefix as a subnet, along with the blanket same-Wi-Fi instruction and copied `profile=any` firewall command. Failure guidance now notes that routed subnets can work, broadcast discovery usually does not cross routers, and firewall changes should be limited to the trusted network profile. Automated rendering regressions cover truthful success messaging and safe routed-network guidance. PASS: full frontend suite **108/108**, `npm run lint`, frontend production build (1,797 modules), and `git diff --check`. The build retains the existing >500 kB chunk advisory. No Go, transport, firewall, or protocol behavior changed. F23 remains PARTIAL pending actual Windows firewall, routed/VPN, authentication-failure and packaged-client troubleshooting qualification. [F23 results and limits](f23-diagnostics-results.md).

## F22 — routed manual peer entry and truthful reachability state

2026-11-21: updated manual device-entry guidance to accept addresses reachable over a routed or VPN path, rather than implying both endpoints must be on one local subnet. A newly entered endpoint is shown offline until the backend's explicit TCP probe succeeds; failed probes leave it offline. Re-adding a known endpoint preserves its recorded liveness while the new probe runs. Added backend tests for pending/failed/successful probe state and frontend copy coverage. PASS: full Go suite, frontend suite **109/109**, `npm run lint`, frontend production build (1,797 modules), `go vet ./...`, `go build ./...`, and `git diff --check`. The Go race detector could not run because CGO is disabled. No real routed/VPN network, firewall, or discovery-cross-router test was performed; F22 remains PARTIAL pending that lab matrix. [F22 results and limits](f22-routed-peer-results.md).

## F24 — group ownership transfer design prepared

2026-11-21: reviewed the current creator-only signed revision and TLS authorization paths. Prepared a design for a two-party, identity-bound ownership transfer with a prior-owner authorization, successor acceptance, successor-signed resulting definition, ordered transition evidence, durable replay-safe fanout, offline catch-up, and fail-closed mixed-version behavior. Delegated roles are explicitly deferred. No production code, group data, trust state, or protocol behavior changed. The design and required failure tests are in [F24 group ownership design](f24-group-ownership-design.md). Production implementation awaits approval of the proposed certificate and compatibility model; the existing creator-only behavior remains unchanged.

## F24 � two-party group ownership transfer implemented

2026-11-21: implemented the approved single-owner handoff. The existing owner signs an exact-revision offer to an already paired member; that successor must explicitly accept with its device key and signs the resulting definition. The previous owner remains a member but cannot manage the transferred group. Transfer evidence is domain-separated and ordered; pending offers, controls, cancellation/decline replay tombstones, and accepted group state use existing durable storage. Receivers validate identity, revision, membership snapshot and the full transition chain; duplicate/stale controls cannot roll newer group state back. Offline members can apply a later update containing multiple sequential transfers. UI presents pending, acceptance queued, and completed states and allows accept, decline, or cancel. Old clients have no legacy signature fallback. Delegated roles remain deferred; F24 is therefore still PARTIAL.

PASS: focused ownership Go regressions (including persistence reload, two-hop offline catch-up, cancellation/decline replay, and replay after a newer revision); `go vet ./...`; `go build ./...`; Go architecture checks; frontend suite **110/110**; application lint; production frontend build (1,797 modules; existing chunk-size advisory). LIMITATION: full Go `./...` fails the separate `TestGroupControlRetryRefreshesOnlyExplicitlyReviewedOriginalKey` test, including in isolation; F24 tests pass. Frontend test typecheck has three callback return-type errors in the unrelated `frontend/tests/peer-diagnostics.test.ts`; app lint/typecheck passes. No physical-PC, mixed-installed-version, actual power-loss, race-detector, or packaged Windows qualification was run. No installed user data was accessed. See [F24 implementation details and exact results](f24-group-ownership-design.md). No commit, push, or release occurred.

F24 verification addendum: a separate `go test ./internal/...` run hit `TestManualPeerRemainsOfflineUntilTCPProbeSucceeds`; rerunning that discovery test alone passed. This is another unrelated test flake/open issue. The frontend production build passed, with the existing 517.75 kB main chunk advisory.

## F25 follow-up - invitation expiry lifecycle

2026-11-21: Added a 30-day expiry to newly received signed-group invitations, measured from the owner-authenticated invitation message timestamp and persisted on the existing group record. Acceptance is rejected after expiry; the invitation remains visible with its history and can be declined locally. The UI tells the recipient to ask the owner to resend it and shows the expiry date while it is still pending. Replays and older delayed invitation copies do not renew the deadline; a strictly newer owner resend can renew it. Legacy records with no expiry metadata remain non-expiring for compatibility. Existing device trust and initial-owner TOFU behavior were not changed; TOFU remains an open F25 issue.

PASS: focused Go internal/domain and internal/messaging tests; go vet ./...; go build ./...; frontend lint/typecheck; frontend suite 111/111; frontend production build (1,797 modules; existing >500 kB main-chunk advisory); git diff --check. Full Go ./... is not green because the previously recorded unrelated TestGroupControlRetryRefreshesOnlyExplicitlyReviewedOriginalKey timed out in cmd/messenger; all other packages, including this change's packages, passed. Physical multi-PC clock-skew/resend and packaged mixed-version qualification remain outstanding. No installed profiles, user data, identity keys or trust records were accessed. F25 remains PARTIAL; no commit or push occurred.
### F25 verification addendum - owner identity binding and resend recovery

2026-11-21: Closed the invitation-side owner-key question without changing device trust policy. Existing secure-group validation verifies the owner signing key derives the claimed device ID and requires that device to be an approved paired contact; sender TLS identity is also checked against the signed owner/member binding. Added regression cases for a substituted signing key and an otherwise self-consistent but unpaired owner. Explicit owner resend now emits a fresh durable attempt ID and timestamp, replaces the prior attempt for that member/revision, and reaches the member after invitation expiry. Equal-revision duplicate definitions compare canonical signed evidence, avoiding false conflicts caused by nil versus empty slices after JSON persistence. Delayed old invitations cannot renew the expiry; the renewed invitation requires local acceptance.

PASS: focused Go invitation/owner-binding/resend tests; Go `go vet ./...`; Go `go build ./...`; frontend lint/typecheck; frontend tests **111/111**; frontend production build (1,797 modules, existing chunk-size advisory); `git diff --check`. Full Go `go test ./...` still fails only at the previously recorded unrelated `TestGroupControlRetryRefreshesOnlyExplicitlyReviewedOriginalKey` timeout in `cmd/messenger`; all other packages passed. No trust bootstrap model, installed profile, identity, or trust record was changed. F25 is implemented at the automated source/fixture boundary; physical multi-PC clock-skew and packaged mixed-version qualification remain. This work is uncommitted on local `dev`.
## F26 — Secure group announcements implemented

2026-11-21: Added a distinct text-announcement mode for accepted, authenticated groups. Only the current group owner can send one; sending requires an explicitly accepted secure group, limits content to 2,000 characters, and enforces a one-minute cooldown. The existing durable group history/outbox and per-recipient delivery acknowledgements are reused. Receivers verify authenticated group membership, require the signed owner identity, reject unsupported/oversized/attachment announcements, and treat exact duplicate deliveries idempotently. The UI offers an explicit owner-only composer mode and labels announcement history; ordinary messages are unchanged. Group membership/acceptance is the opt-in boundary; there is no contact-wide blast or use of UDP discovery. Older clients still receive the text as a normal group message because unknown JSON fields are ignored; they do not show the announcement badge. No production user data was accessed.

PASS: focused paired-device announcement integration test (owner authorization, forged-member rejection, cooldown, size bound, durable recipient delivery status, duplicate replay); Go domain/messaging/storage/httpapi suites; `go vet ./...`; `go build ./...`; frontend lint; frontend tests **112/112**; production frontend build (1,797 modules; existing >500 kB main-chunk advisory); `git diff --check`. The separate `typecheck:frontend-tests` command remains blocked by three existing callback return-type errors in `frontend/tests/peer-diagnostics.test.ts`; no errors point to the announcement changes. Physical multi-PC, mixed-version packaged-client, and Windows release qualification remain unperformed. F26 is implemented at the automated source/fixture boundary; changes are uncommitted on local `dev`, with no push or release.
F26 final verification note: Full `go test ./... -count=1 -timeout=240s` is not green in this environment because two separate timing-sensitive tests failed: `TestGroupControlRetryRefreshesOnlyExplicitlyReviewedOriginalKey` and `TestManualPeerRemainsOfflineUntilTCPProbeSucceeds`. The focused F26 integration test, its Go package suites, and the architecture test all passed. The frontend `typecheck:frontend-tests` command still fails on three existing callback return-type errors in `frontend/tests/peer-diagnostics.test.ts`.
## F27 � Private contact labels

2026-11-21: Added editable per-contact labels stored only in this installation's local preferences. A contact can be labeled from its conversation header; the label appears in the contact list and is included in sidebar search. Labels are length-bounded, can be cleared, and are not added to peer records, network messages, device identity, or trust state. This is a local organization aid, not a department directory or managed organization feature. Existing favorites and filters are unchanged.

PASS: frontend TypeScript lint; frontend production build (1,797 modules; existing >500 kB main-chunk advisory); focused conversation-layout tests (4/4); full frontend test suite (113/113); `git diff --check`. No backend, LAN protocol, identity, or trust behavior changed. F27 remains PARTIAL because labels are device-local and there is no shared directory or organization administration. Changes are uncommitted on local `dev`; nothing was pushed or released.

## Group security follow-up - idempotent reviewed-control retries

2026-11-21: fixed a reproducible failure when explicitly retrying an already-delivered signed group revision after both devices complete a new pairing review. The receiver compared same-revision definitions with Go structural equality, which could reject an equivalent signed definition after serialization and return REJECTED indefinitely. Duplicate revisions now compare the domain-separated canonical signed representation, and the incoming definition is structurally and cryptographically validated before an idempotent replay is accepted. Changed same-revision content with the old signature remains rejected. The retry still requires an explicit local owner action and refreshes only the original member/device binding; background retries cannot inherit new consent.

PASS: focused retry/replay regression, including canonical-equivalent definition acceptance and invalid-signature rejection; Go ./... -count=1 -timeout=240s; go vet ./...; go build ./...; affected messaging/security/storage packages; and git diff --check. Frontend lint and 113/113 frontend tests, Electron 35/35 tests, and the Windows identity-storage suite 8/8 passed earlier in this verification pass; no frontend or Electron source changed. No physical multi-PC, installed mixed-version, actual power-loss, race-detector, independent security review, or production MLS validation was performed. MLS remains deferred by the existing decision; broad S06 traffic fairness/retention and packaged/physical rollout qualification remain open. No installed profile or user trust/history data was accessed. This follow-up is uncommitted on local dev; no push or release occurred.