# Desktop feature progress

Updated 2026-11-16. Baseline: [feature-audit.md](feature-audit.md), commit `36dc533`. The original external instructions and the complete baseline were read. No `featuresaudit.md` file exists in the inspected repository; the existing `docs/feature-audit.md` is the baseline used. It has not been re-audited or rewritten by this slice.

## Current checkpoint

| Task | Current state |
|---|---|
| F37 history-overwrite defect | Fixed/verified; committed `c5c26ff`. Broader F37 reliability remains partial. |
| S01 / F01 installation identity | Existing implementation verified; committed `abbd11a`. |
| S02 / F02 explicit device pairing | Implemented with automated verification; committed locally as `a5decfe` at the owner's request. Not pushed. |
| S03 / F03 authenticated encrypted messaging review | Review/test checkpoint completed; F03 remains PARTIAL pending an approved durable destructive-control replay design. See `s03-direct-security-review.md`. |

Existing search (F12), image gallery (F14) and all other working features are preserved. This is not a claim that every broader security feature is complete. E13/E14 physical Windows checks and the manual rollout matrix remain outstanding.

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
