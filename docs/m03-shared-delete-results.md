# M03 / F10 — Delete for everyone: implementation results

Updated 2026-11-19. The owner approved the M03 design and implementation on 2026-11-19. This report records the code and checks completed in a disposable development workspace. M02 is the preceding local `dev` commit `029d73bb362562de357c0dbbdc7c53a5282db8bf`. M03 changes are uncommitted. No installed profile, production key, trust record, chat history, installer, release, remote branch or website was accessed or changed.

## Implemented

- Added a separate authenticated `lymora-delete/1` TLS 1.3 control purpose with strict bounded request/response parsing. It verifies the authenticated device, recipient, pairing generation, conversation/original occurrence and group audience evidence. Unsupported peers fail closed; there is no edit, data, clear or plaintext fallback.
- Added occurrence-bound eligibility evidence for newly admitted attachment messages while preserving the existing shared-text fingerprint format. LAN and renderer-supplied local provenance cannot establish authority.
- Advanced history from schema 5 to 6 with an exclusive exact-byte pre-migration backup. Migration validates existing history and the new ledger/outbox relationship before starting persistence. Malformed, future-schema, unreadable and backup-conflict paths preserve source bytes and prevent a destructive writer from starting.
- Added a durable terminal-withdrawal ledger and fixed-recipient attempt/outbox state integrated with the existing single history writer and transactional snapshot path. Receiver duplicates are idempotent across restart; terminal state suppresses delayed edits and stale message views for that exact occurrence. Other messages and newer occurrences remain intact.
- Added local HTTP review/queue/status boundaries, confirmation before author withdrawal, content-free removed-message placeholders, and pending/confirmed/not-confirmed/paused status with explicit group counts. Local hide/clear does not erase the independent reconciliation record. No claim is made that offline, legacy, excluded or unresponsive devices deleted their copies.
- Added storage, TLS/protocol and frontend merge/parser regressions. Updated M03 design/acceptance documents and this result report.

## Main implementation files

Backend domain and app wiring: `backend-go/internal/domain/shared_delete.go`, `backend-go/internal/domain/{group.go,local_message.go,message.go}`, `backend-go/internal/app/shared_deletes.go`, `backend-go/cmd/messenger/wire.go`.

Protocol, authorization and delivery: `backend-go/internal/security/delete.go`, `backend-go/internal/security/{manager.go,tls.go,edit_wire.go}`, `backend-go/internal/protocol/tcp.go`, and `backend-go/internal/messaging/{shared_deletes.go,delete_origin.go,delete_worker.go,author_jobs.go,accept.go,receive.go,group_receive.go,groups.go,edit_worker.go}`.

Persistence and API: `backend-go/internal/storage/{delete_evidence.go,delete_queue.go,delete_receive.go,delete_state.go,delete_views.go,load.go,store.go,snapshot.go,persistence.go,history_transaction.go,messages.go,groups.go,shared_receive.go,local_edits.go,search.go}`, plus `backend-go/internal/httpapi/{shared_deletes.go,router.go}`.

UI and verification: `frontend/src/features/messaging/{sharedDeletes.ts,SharedMessageDeleter.tsx,SharedDeletionStatusDialog.tsx,MessageActions.tsx,MessageBubble.tsx,ConversationTools.tsx,ConversationHeader.tsx,localMessages.ts,messages.ts,sharedEdits.ts,styles.css}`, `frontend/src/features/groups/{GroupWorkspace.tsx,types.ts}`, `frontend/src/types/{messenger.ts,guards.ts}`, and `frontend/tests/shared-deletes.test.ts`. Schema-version expectation updates are in `backend-go/internal/storage/{expansion_test.go,history_safety_test.go}`. `docs/feature-progress.md`, this report, the design and verification plan record status.

## Verification completed

All commands ran locally on 2026-11-19. Go cache was redirected to the workspace `.build/go-cache`; no installed profile was used.

| Check | Result |
|---|---|
| `go test ./... -count=1 -timeout=180s` (`backend-go`) | **PASS**, all packages. Includes the eight new M03 storage cases and two dedicated-channel/fallback security cases. |
| `go vet ./...` (`backend-go`) | **PASS** |
| `go build ./...` (`backend-go`) | **PASS** |
| `npm run lint` | **PASS**, frontend TypeScript check |
| `npm run typecheck:frontend-tests` | **PASS** |
| `npm run test:frontend` | **PASS, 96/96** |
| `npm run test:composer` | **PASS** |
| `npm run build:frontend` | **PASS**, Vite production build |
| `npm run test:desktop` | **PASS, 30/30**, including Electron TypeScript check |
| `npm run test:electron-renderer` | **PASS**, production renderer/preload fixture; `errors: []`, 2 loopback fixture connections. This is not physical LAN or packaged Go/Electron proof. |
| `npm run test:build` | **PASS, 43 existing artifact checks** against the already-built release build-014 metadata. This verifies existing artifacts only; no M03 installer was built. |
| `git diff --check` | **PASS** |

The PowerShell `npm` alias initially hit the machine execution policy; the checks were rerun successfully as `npm.cmd`. The root `package.json` owns the test scripts; the first attempt from `frontend` correctly reported that those scripts are not defined in the frontend package, then they were invoked from the repository root. Neither was a code failure.

The archived M02/schema-5 reader fixture was also exercised from an isolated archived source copy: it rejects schema 6 as unsupported and leaves the bytes unchanged. No tracked source was changed in that copy.

## Remaining qualification and limits

- No physical two/three-PC LAN test, packaged M03 upgrade/downgrade trial, real process-kill/power-loss test, or independent security review was performed.
- No Go race-detector run is claimed; the existing Windows toolchain's CGO/race qualification was not established for this task.
- Electron renderer smoke uses loopback HTTP/STOMP and test-host fixtures; it does not exercise a real peer or certify real Go-to-Electron delete UI end to end. Automated frontend boundary and Go protocol/storage tests do pass.
- The legacy-reader test is an archived source fixture, not a full installed old-version downgrade test. Older clients that do not negotiate the dedicated purpose remain unsupported for remote withdrawal; no fallback is attempted.
- Confirmation is only for exact supported recipients that return a matching durable response. Previously viewed/copied content, downloaded attachment files, offline/unsupported devices and retained backups cannot be recalled.
- Schema-6 backup recovery is intentionally operator-directed. Restoring an older profile copy may revive withdrawn content; automatic rollback is not claimed.
- The build-artifact check read pre-existing build-014 metadata only. No installer, deployment, commit, push or release was created.

**Status:** F10 implemented at the automated source/fixture boundary. Keep broader manual/packaged qualification open. **Stop here; do not start M04 (Secure Group Communication) until the owner approves it.**
