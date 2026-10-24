# Frontend checkpoint verification

Measured on Windows, branch `dev`, 2026-10-24. Final checks below exited 0. No installer/install or physical two-PC performance claim is made.

| Command / check | Result |
| --- | --- |
| `npm.cmd --prefix frontend run lint` | Strict TypeScript, unused-local and unused-parameter checks pass. |
| `npm.cmd run typecheck:frontend-tests` | Application and test TS pass under the same strict settings. |
| `npm.cmd run test:frontend` | 19 pass, 0 fail: actual message/history/read/clear/unread rules, submission, request deadlines/cancellation, socket lifecycle/validation, rendered bubbles and composer. |
| `npm.cmd run test:composer` | Original seven groups pass; copied/simulated portions are supplemental evidence only. |
| `npm.cmd --prefix frontend run build` | Vite production build passes, 1,712 modules; final JS about 385 kB and CSS about 81 kB uncompressed. Sizes/timing are observations. |
| `npm.cmd --prefix electron run build` | Main/preload compile with shared contract and ws types. |
| `npm.cmd --prefix electron run verify:packaging` | Frontend/shared source manifest and staged Go source/binary hashes match; index and backend binary present. |
| `go test ./...` in `backend-go/` | Pass: `ok github.com/yourname/messenger-backend 16.913s`. Source unchanged. |
| `go build -o ../.codex-backup/frontend-refactor/backend-verification.exe .` | Pass; ignored verification output, staged backend unchanged. |
| Runtime import inspection | No runtime import cycles in the 57 frontend TS/TSX files. Type-only edges excluded. |
| Explicit frontend any-type syntax inspection | No explicit any-type nodes in frontend source; external declarations excluded. |
| `git diff --check` | No whitespace errors. |

The first Go attempts could not write the system Go cache in the sandbox. Both passed with `GOCACHE=D:\my-projects\my-new-app\.codex-backup\go-cache`; only cache location changed.

## Electron renderer execution

`npm.cmd run test:electron-renderer` passes in Electron **32.3.3**, **17 checks**, **0 renderer errors**, **1 renderer socket**. It loads the built production frontend and compiled preload in an isolated test host. HTTP/STOMP fixtures bind `127.0.0.1:8085` only; no Go process or LAN broadcasts. An occupied port fails instead of replacing another process.

Verified: preload/IPC peer population; one subscription per topic; opening a conversation; native text input updating React; immediate composer reset; pending SENDING status; sending a second message before the first completes; WS delivery updating its existing bubble; duplicate inbound suppression; typing start/stop; failed controls/retry with the same ID; theme toggle; resizing within the viewport; preserving one socket through UI changes; loading ws and opening a connection in Electron main without a native constructor.

Measured fields:

```json
{
  "passed": true,
  "errors": [],
  "connections": 1,
  "electron": "32.3.3",
  "mainWebSocketConstructor": "undefined"
}
```

The sandboxed launch could not start Chromium children (`launch-failed` and GPU child exit); the same host passed outside the sandbox. An initial fixture WS redirect also failed; the final fixture binds the real preload port and all checks pass. Neither issue was hidden by skipping checks. The separate native-constructor measurement triggered the earlier conditional dependency fix.

## Preservation and limits

The initial HTML reference was captured before page extraction. The test checks the **16,423-character normalized representation** and SHA-256 `3cbc695c6993c50221cabac6544b19752d581ce169471fc5e87c9918a1d73dc6`. The only normalization is Tailwind's equivalent gradient spelling (`bg-linear-to-tr` → `bg-gradient-to-tr`). The baseline was not regenerated to accept differences. Status/theme controls also render from real components.

This does not establish pixel-identical painting, contrast, production main notification delivery, Windows toast visibility, tray lifecycle, installed-package startup, physical LAN discovery or latency. Hidden-window capture images are debug artifacts, not visual-parity evidence. Fixture peers/messages exist only in tests. Production API security and Go structure are unchanged.
