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

Install the frontend and Electron dependencies before running these commands. The Electron smoke test uses an ephemeral **loopback-only** port and test fixtures; it does not stop or contact an existing backend on 8085. Its output goes to ignored `.codex-backup/frontend-smoke/`. It uses the existing compiled preload and keeps the test window hidden. In restricted environments Chromium may require running the test outside the sandbox. This test host does not test production tray, notification display or Go discovery.

Keep feature-specific components and hooks under `src/features/<feature>/`. Small features remain flat; do not create empty `components/`, `hooks/` or barrel directories. Shared dialogs live in `components/ui/`; application chrome lives in `components/layout/`.

`src/index.css` is the single CSS entry imported by `main.tsx`. Change runtime colors and light/dark role mappings in `styles/themes.css`; change shared spacing, typography, radii, timing and base palette values in `styles/tokens.css`. `styles/tailwind.css` exposes those variables as Tailwind 4 semantic utilities. `styles/ui.css` owns shared controls/dialogs; complex feature presentation belongs in `features/<feature>/styles.css`. Use Tailwind for simple layouts, without redefining a component's appearance in both places.

`features/settings/useTheme.ts` owns the existing `lan_theme` preference and synchronizes both `data-theme` and `.dark` on the document root. Keep one theme owner, one CSS entry and one runtime token system. Native CSS imports/variables fit the existing Tailwind 4 pipeline; Sass is not needed or installed. New source styles are automatically included by the existing build-input collector and receive a fresh hash on `npm.cmd run build`.

Put endpoint operations in `services/api.ts`, transport policy in `httpClient.ts`, topic decoding in `socketEvents.ts`, and connection ownership in `stomp.ts`. The screen owns one socket lifecycle. Add new topics to the typed event map instead of opening another socket in a component.

Message merge/read/clear/unread rules live in `features/messaging/messages.ts`. Add a regression test there when changing delivery semantics. A message uses the same ID for optimistic state, HTTP, WS and retry. Backend `SENDING` remains pending; UI cancellation cannot undo an operation already accepted by Go.

Renderer desktop capabilities live in `integrations/electron/bridge.ts`; their shared contract is `shared/electron-api.d.ts` at repository root. Browser sessions have an empty capability set. Add a capability to that contract and preload together; avoid renderer casts or Node imports.

See [the current cleanup audit, file inventory and checks](../docs/FRONTEND_CLEANUP.md), [the historical frontend report](../docs/FRONTEND_REPORT.md), and [pending backend/security work](../docs/FOLLOWUP_PLAN.md).
