# F15 shared pinned messages — implementation results

Updated 2026-11-20. This is a local `dev` worktree checkpoint; it has not been committed or pushed.

## Delivered

- Added a shared pin/unpin model keyed to the exact persisted message occurrence, with per-actor monotonic counters and operation identifiers. Duplicate, stale, and out-of-order operations do not override newer state.
- Added a dedicated pinned-TLS `lymora-pin/1` protocol and identity/pairing checks. No legacy request fallback is used.
- Direct pins are limited to the two authenticated conversation participants. Group pins are managed only by the signed group owner and are bound to the current signed membership revision; every current member must have a valid pairing before the operation is queued.
- Added a durable schema-8 pin ledger and delivery outbox. Migration from schema 7 creates an exclusive exact-byte backup; missing/colliding or invalid migration state fails closed. Startup/restart, repeated operations, replays, authorization failures, and migration preservation have regression coverage.
- Added per-message controls and pinned markers/statuses, plus a conversation panel that navigates to pinned messages in direct and group history. Status distinguishes received, pending, confirmed, and not confirmed. The UI does not claim remote confirmation until received.
- Existing message history, attachments, pairing keys, trust records, group signing, and TLS messaging are unchanged. No installed user profile was opened or modified.

## Verification

| Check | Result |
|---|---|
| `go test ./... -count=1 -timeout=180s` (from `backend-go`) | PASS all Go packages after updating the HTTP history contract golden for the additive `sharedPin` field |
| `go vet ./...` (from `backend-go`) | PASS |
| `go build ./...` (from `backend-go`) | PASS |
| `npm run lint` | PASS frontend TypeScript check |
| `npm run typecheck:frontend-tests` | PASS |
| `npm run test:frontend` | PASS 102/102 |
| `npm run test:composer` | PASS |
| `npm run build:frontend` | PASS Vite production build |
| `npm run test:desktop` | PASS Electron TypeScript and 30/30 desktop tests |
| `npm run test:electron-renderer` | BLOCKED in this environment: Electron host exited during startup (`ERR_FAILED` loading local `frontend/dist/index.html`; Windows OS crypto and GPU process errors were logged). No renderer checks ran. |
| `git diff --check` | PASS |

The suite uses isolated test stores and fixtures. There has been no physical multi-PC/network test, packaged Windows test, or independent security review. A synced pin only reflects acknowledgements that this version received; it cannot remove pins from an offline or unsupported older client, and the UI preserves an unconfirmed state in that case.

## Scope status

F15 is implemented at the source and automated-test boundary. Physical peer-to-peer qualification remains outstanding. The immutable baseline in `feature-audit.md` is unchanged; this progress record describes the implementation result.
