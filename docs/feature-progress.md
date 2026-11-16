# Desktop feature progress

Updated 2026-11-16. Baseline: [feature-audit.md](feature-audit.md), commit `36dc533`. The original external instructions and the complete baseline were read. No `featuresaudit.md` file exists in the inspected repository; the existing `docs/feature-audit.md` is the baseline used. It has not been re-audited or rewritten by this slice.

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
