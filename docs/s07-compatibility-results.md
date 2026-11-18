# S07 — compatibility review and recovery results

2026-11-18. Owner approved committing S06 and proceeding with the bounded S07 handoff, then approved the local S07 commit after verification. S06 is committed locally on desktop `dev` as **`c3dd48885493fc194d6d50f816d1af9378bd1041`**, `feat(security): bound attachment ingestion and disk resources`. The commit containing this updated report records tested S07. No push, main update, installer, release, website edit or installed-profile access. M01 has not started; the latest request is commit/count only. The original uncommitted checkpoint below is historical.

Read the baseline/progress, [approved scope](s07-compatibility-plan.md), existing security/transport/discovery/storage paths and tests. Existing security was retained rather than rebuilt. Production MLS stays deferred. F07 remains **PARTIAL overall**: this bounded source/fixture review and guidance batch is complete, but packaged/physical rollout qualification and any future authenticated application-capability design are not implemented or certified. Target rollup stays **6 implemented / 22 partial / 9 missing / 0 broken**; existing-feature baseline 12 implemented / 4 partial.

## Findings and changes

Existing TLS 1.3/exact-ALPN/current-key/pairing/envelope/ACK checks already fail closed. Trust and schema-4 history already preserve invalid/future originals and pause stale queue bindings. The actual missing piece was recovery information: generic handshake/ACK failures were erased during retries and expired into an offline claim; pairing could mislabel a handshake refusal as unreachable or quietly end on a bad reply; an invalid READY asserted an old app as the only cause. Direct failure explanations were mostly hover-only.

Added local typed diagnostic categories with wrapped original causes, retaining the last attempt's category in the existing `errorCode`. Codes do not affect admission, retry timing/decisions, trust or UI pairing status. Unknown later errors clear a stale category. Existing changed/blocked-key codes retain priority. Failure expiry now selects accurate guidance; explicit retry/success clears stale errors. Group envelope diagnostics retain their category across scanner expiry/restart; group bubbles retain existing aggregate statuses without a new member compatibility panel. Unsupported READY now means readiness was unconfirmed, not a fabricated remote version. Pairing reports actual failed-session recovery without saving approval. Clear failure wording no longer assumes a particular build caused an unconfirmed control.

Direct failed messages show the existing explanation as real text, using existing failure styles and Retry/Delete/device-review actions. No CSS/redesign/theme/animation changes. Diagnostics and history markers are stripped from outbound frames without mutating stored content; no extra peer metadata or wire version is sent. No new endpoint, dependency, ALPN, schema, migration or security fallback.

### Changed files

| Files | Purpose |
|---|---|
| `backend-go/internal/domain/connection_failure.go`, `attachment.go` | Local category/cause helpers and fixed actionable guidance. Existing SecurityError remains the decision type. File refusal copy is conservative. |
| `backend-go/internal/security/tls.go`, `pairing.go`, `clear.go` | Classify TCP/handshake/admission evidence, show failed-pairing recovery, clarify unconfirmed clear; retain all cryptographic checks and no-fallback behavior. |
| `backend-go/internal/protocol/tcp.go` | Typed invalid ACK result; remove local diagnostic/history fields only from serialized copies. Version/type/ID/status validation unchanged. |
| `backend-go/internal/messaging/accept.go`, `retry_window.go`, `group_delivery.go`, `outbox.go` | Carry last-attempt category through current retry/storage paths; guided expiry; clear successful state. Existing windows/decisions preserved. |
| `backend-go/internal/httpapi/messages.go` | Expose existing local errorCode field through common classification; no route/response shape change. |
| `frontend/src/features/messaging/MessageBubble.tsx` | Visible failure explanation without requiring hover; same original design/actions. |
| `backend-go/internal/domain/connection_failure_test.go`, `internal/protocol/compatibility_test.go` | Wrapped cause/security precedence, conservative unknown categories; 90 ACK combinations and malformed/legacy cases; retry diagnostics never transmitted or erased from the stored message. |
| `backend-go/internal/security/compatibility_test.go`, `data_admission_test.go`, `automatic_test.go` | Actual local TLS/ALPN failures, missing ALPN, future/unknown/mixed ALPN, missing/old/future pairing hello, failed-session recovery, no new trust, current reconnect after refusal. |
| `backend-go/internal/integration/compatibility_test.go`, `group_recovery_test.go` | Same retry policy, last-vs-stale cause, expiry, success, history restart/scanner and group-envelope diagnostic persistence. |
| `backend-go/cmd/messenger/compatibility_test.go` | Real paired production server gives only generic PONG for unknown file/group offers; never READY, stored file, chat or group. Existing production-composition tests still cover valid flows. |
| `frontend/tests/security.test.ts`, `compatibility-smoke.cjs`, `electron-smoke.cjs` | Visible safe text and retained actions; dedicated real-renderer `LYMORA_S07_ONLY=1` scope, both themes/widths, no unrelated key-reset action, stable retry ID/body, later delivery clears errors. HTTP/STOMP here are fixtures; actual TLS is covered in Go. |
| Progress/security/manual docs, S07 plan/matrix/office-upgrade/results and handoff | Exact source evidence, current/legacy/future behavior, recovery/rollback restrictions, test limits and stopping checkpoint. Baseline audit untouched. |

## Verification

Only disposable profiles, fixture identities and temporary histories/files were used. No real installation/downgrade, disk-filling exercise, destructive migration or release.

| Command/check | Result |
|---|---|
| Final `go vet ./...`, `go build ./...` | PASS |
| Final `go test ./... -count=1 -timeout=180s` | PASS all packages, including actual paired command fixtures, storage/trust/history restart/safety, signed groups, durable clear, files, architecture and protocol matrices |
| Focused domain/protocol/security/integration/architecture and final pairing/control/file/group cases | PASS; no relaxed timeout or admission assertion |
| `npm run lint`, `npm run typecheck:frontend-tests` | PASS |
| `npm run test:frontend` | PASS **86/86** (85 previous + one new recovery-rendering test group) |
| `npm run test:composer`, `npm run build:frontend` | PASS |
| `npm run test:desktop` | Final PASS **30/30**, including Electron TypeScript compilation. Initial concurrent run hit existing `step3a.test.cjs:26` timer assertion at ~220 ms; isolated rerun passed with test/threshold unchanged. |
| `node --test electron/tests/security.test.cjs` | PASS **8/8** |
| `node scripts/run-security-native.cjs` | PASS explicit real Windows OS key-protection/stable-identity assertions on both isolated launches |
| `npm run test:local-access` | PASS `passed:true`; existing consent/origin/token/IPC protections |
| `LYMORA_S07_ONLY=1 npm run test:electron-renderer` | PASS `errors:[]`; visible guidance, 900/1200 widths, both themes, retry/success cleanup |
| Existing full, S05 trust, group-management and S06 file-resource renderer scopes | PASS all `errors:[]`; original messaging/files/search/settings/reload/pairing/groups remain |
| `npm run test:installer` | PASS **3/3**, temporary NSIS fixtures only, no installation |
| `npm run test:build` | PASS **43** archived build-014 artifacts/preload/version metadata with normal Electron process permissions. Initial sandboxed GPU process failed; rerun passed. This archived build is not an S07 packaged-upgrade test. |
| `npm run build:backend`, `npm run stage:backend` | PASS current Windows/amd64 ignored binary/stage; source, binary and staged hashes checked |
| `npm run test:versioning` | Existing failure unchanged: **17/18**. Fixture at `test/versioning.test.cjs:209` supplies 1.0.0 while application is 1.0.1; retained for D01 rather than changing product version to satisfy a fixture. |
| Diff, source whitespace, local Markdown links | PASS |

The first group-guidance test attempted to read an ErrorMessage field that does not exist on GroupMessage. Corrected the test to check the existing outbox envelope; no schema field or production workaround was added. Go cache and native Electron checks required normal process permissions. Logs: ignored `.build/s07-*.log`; inspected renderer screenshots `.codex-backup/frontend-smoke/s07-guidance-{light,dark}.png`.

## Remaining gates and next checkpoint

The [compatibility matrix](s07-compatibility-matrix.md) distinguishes current code fixtures from real old installers. Unknown/future messages in tests are simulated, not certification of future applications. A handshake alert cannot prove remote software version or the exact remote refusal reason. Group UI still reports aggregate per-member delivery states, not a new capability dashboard. Retained error codes describe the last attempt, not a continuous live health monitor. Network changes after that attempt can change the actual situation.

The [office procedure](s07-office-upgrade.md) requires complete closed-app profile copies, fingerprint continuity, coordinated approved installs, explicit legacy re-verification, reviewed queued work and non-destructive rollback. It was documented, not performed. Physical multi-PC/mixed-installer/upgrade, real power loss, firewall/sleep/NTFS quota/SMB combinations, broad scale/fairness/rate testing, race detector and independent review remain NOT VERIFIED. S06 broader resource/retention/manual gaps and F37 broader reliability remain partial.

Running list: F37 safety defect fixed → S01 verified → S02 implemented → S03 implemented → S04 hardening/research/design, production MLS deferred → S05 committed `137ab7a` → S06 batch committed `c3dd488` → **S07 bounded review/guidance implemented/tested, uncommitted**. Next proposed task is **M01 / F08**, inspect the existing reply/original-navigation path and add only the confirmed missing group-quote jump. Do not begin it automatically. Ask for S07 commit and next-task approval; do not push or publish without permission.
