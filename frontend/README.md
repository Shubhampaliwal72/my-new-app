# Frontend maintenance

This is the single Vite + React application. The root package delegates frontend commands here. Entry: `index.html` → `src/main.tsx` → `src/app/App.tsx` → `MessengerPage.tsx`. React hooks own state; no global state library is required.

From the repository root:

```powershell
npm.cmd --prefix frontend run lint
npm.cmd run typecheck:frontend-tests
npm.cmd run test:frontend
npm.cmd run build
npm.cmd --prefix electron run build
npm.cmd run test:electron-renderer
```

Install the frontend and Electron dependencies before running these commands. The Electron smoke test requires port 8085 to be free; it binds **only loopback**, uses test-only fixtures, and fails if the port is occupied. It does not stop an existing backend. Its output goes to ignored `.codex-backup/frontend-smoke/`. In restricted environments Chromium may require running the test outside the sandbox. This test host does not test production tray, notification display or Go discovery.

Keep feature-specific components and hooks under `src/features/<feature>/`. Add reusable visual components to `components/` only when multiple features need them. Preserve the existing tokens in `index.css`.

Put endpoint operations in `services/api.ts`, transport policy in `httpClient.ts`, topic decoding in `socketEvents.ts`, and connection ownership in `stomp.ts`. The screen owns one socket lifecycle. Add new topics to the typed event map instead of opening another socket in a component.

Message merge/read/clear/unread rules live in `features/messaging/messages.ts`. Add a regression test there when changing delivery semantics. A message uses the same ID for optimistic state, HTTP, WS and retry. Backend `SENDING` remains pending; UI cancellation cannot undo an operation already accepted by Go.

Renderer desktop capabilities live in `integrations/electron/bridge.ts`; their shared contract is `shared/electron-api.d.ts` at repository root. Browser sessions have an empty capability set. Add a capability to that contract and preload together; avoid renderer casts or Node imports.

See [the full report](../docs/FRONTEND_REPORT.md), [verification](../docs/FRONTEND_VERIFICATION.md), and [pending backend/security work](../docs/FOLLOWUP_PLAN.md).
