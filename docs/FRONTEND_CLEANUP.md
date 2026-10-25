# Frontend cleanup and theme architecture

## Audit before editing

Baseline: `dev`, commit `3222ce2`, clean working tree. Frontend TypeScript and all 33 existing frontend tests pass. The app is Vite/React with strict TypeScript, Tailwind 4 through `@tailwindcss/vite`, one renderer API facade, and one STOMP/socket owner. There is one source stylesheet, `src/index.css`; Sass is neither installed nor used, so there are no competing SCSS files to reconcile.

The existing feature ownership is useful and will be retained. The main maintenance problems are compressed JSX/CSS, one stylesheet mixing themes and every feature, repeated presentation values, legacy light-mode utility overrides, unused props/state/helpers, and reconnection types imported back from the hook that consumes them. Network detection fallback paths are live runtime behavior, not dead code. The API/fetch helpers have different responsibilities: normal requests own IPC/deadlines; independent diagnostic snapshots deliberately bypass that shared path.

Reference searches across frontend, tests, shared contracts, Electron source, scripts and documentation found no consumers of `NetworkUtils`, `resolveLocalIpv4Sync`, `resolvePrimaryLocalIpv4`, the diagnostics `copiedCmd` state, or `.glass-panel`. Identity-card appearance props and several theme/navigation props are no longer read. Existing frontend dependencies are used by the app or build and will be retained.

## Proposed changes

1. Keep `index.css` as the only CSS entry. Extract runtime theme values, shared scales, Tailwind mappings, global rules, shared primitives, and feature-owned styles without redesigning the current orange/neutral interface.
2. Use semantic utility tokens where legacy text colors currently need global light-mode overrides. Keep effective Tailwind layout utilities.
3. Extract the existing theme preference/DOM synchronization into a focused settings hook, retaining the `lan_theme` key and toggle. Move the shared dialog to `components/ui/` and update every import.
4. Remove only reference-verified unused helpers/props/state/styles. Give discovery types their own module, and format the main composition and shared UI for readability.
5. Run frontend/test TypeScript checks, existing frontend tests, the production build, and the existing isolated Electron renderer check for shared dialog/theme changes. Do not run or modify backend tests, protocols, main-process functionality or packaging code.

Native CSS is intentional: [Tailwind 4 recommends its own CSS preprocessing and native variables/imports instead of Sass](https://tailwindcss.com/docs/compatibility#sass-less-and-stylus). Adding Sass would introduce another pipeline without a feature this refactor needs. No empty SCSS partials, duplicate theme provider or replacement component library will be added.

## Root inspection and boundaries

`README.md`, package/build/config files and scripts stay in place. `NETWORK_DEBUGGING.md` is linked from the root README and historical documentation; moving it requires a separate link migration. `metadata.json` has no source/build consumer found, but may be workspace metadata; retain it pending an explicit cleanup decision. `.codex-backup/` is ignored, contains recovery and verification material, and is referenced by verification scripts; preserve it.

The real `Microsoft/Spelling/neutral` and `ｘᐺĪ/Microsoft/Spelling/neutral` paths currently contain only empty directories, with no tracked source or references found. Their origin is not established. Recommend separately reviewing/removing them only after confirming they are disposable; this task does not delete them. Dependency folders, dist outputs, installers, caches and local data are generated/ignored rather than extra source apps.

Backend, Electron main/preload, shared IPC contracts, ports, protocol, message rules, storage keys and retry/discovery behavior are outside the implementation scope.

## Final structure and ownership

```text
frontend/src/
  app/                          App, MessengerPage, ErrorBoundary
  components/
    ui/Dialog.tsx               Shared accessible dialog
    layout/                     AppHeader, NavigationRail, layout.css
    IdentityCard.tsx
    identity-card.css
  features/
    contacts/                   Components, hooks, peer identity rules, styles.css
    device-discovery/           Existing detection/reconnection hooks, types.ts
    diagnostics/                Existing support components/hooks, styles.css
    messaging/                  Components/hooks, messages/submit/typing rules, styles.css
    settings/                   Profile/Settings, usePreferences, useTheme, styles.css
  styles/
    tokens.css                  Shared scales and base palette
    themes.css                  Runtime light/dark semantic roles
    tailwind.css                Tailwind 4 semantic aliases and explicit dark variant
    global.css                  Reset, typography, focus, reduced motion
    ui.css                      Shared controls, forms and dialogs
  services/                     Existing API, HTTP, STOMP and diagnostic boundaries
  integrations/electron/        Existing bridge and desktop lifecycle
  types/                        Existing domain and shared contract types
  config/env.ts
  utils/                        Live network resolution and hook utilities
  index.css                     Single stylesheet entry and import ordering
  main.tsx
```

Feature directories remain flat because their current size does not justify moving every file into another directory. There is no empty files feature or new wrapper API layer. The dialog is the only moved component. Static relative runtime import inspection found 59 TypeScript modules, no missing relative imports and no cycles; type-only edges and external dependencies are excluded from that check.

## Changing the theme

Edit `src/styles/themes.css` for `--bg`, `--surface`, `--surface-elevated`, `--fg`, `--secondary`, `--muted`, `--accent`, `--accent-soft`, `--accent-text`, `--success`, `--warning`, `--error`, `--info`, outgoing/incoming bubbles, sidebar/conversation backgrounds, delivery colors and focus/selection/action roles. Both modes map to the same semantic names. Shared dimensions, font sizes/weights, radii, transition durations and primitive palette values live in `tokens.css`. The current orange/neutral palette is retained. Fixed miniature light/dark preview swatches are intentionally samples of both modes, not the currently active surface.

`useTheme.ts`, called only by `usePreferences`, retains the `lan_theme` key, configured default, toggle, and pre-paint synchronization of the document's `data-theme` and `.dark` class. No provider or second theme state was added. Tailwind aliases use `@theme inline` to reference the runtime tokens. Larger presentation rules live in owned CSS; simple layout utilities stay in JSX. The global selectors that overrode Tailwind light-mode text colors are gone: consumers use semantic `text-fg`, `text-secondary`, `text-muted`, `text-highlight`, `text-warning` and `text-error` utilities instead. The incoming bubble has one class in both modes.

Native CSS handles the functionality proposed for SCSS partials. There is no CSS/SCSS division or extra Sass dependency: Tailwind remains the only CSS preprocessing pipeline. No package versions, ports or build scripts changed. The existing collector recursively hashes `frontend/src`, so the new stylesheet paths require no manual manifest schema change; the production build generated and verified a fresh manifest.

## Redundancy removed

- Unused `NetworkUtils` wrapper, synchronous placeholder returning `[]`, and uncalled primary-IP helper. Live Electron/WebRTC/browser network resolution remains.
- Unused diagnostics `copiedCmd` state and setters from removed command panels. Diagnostic snapshot collection, socket observations and support controls remain.
- Unread appearance/address props on `IdentityCard`, unused theme props on already token-driven screens, and the obsolete file-tab setter passed through conversation controls. Peer identity and address data remain in the domain/contact models.
- Unconsumed `defaultAccentColor` and `defaultDisplayNameSource` configuration entries; neither controlled runtime preferences or rendering. Theme selection and backend/network configuration remain.
- Unreferenced `.glass-panel`, duplicate incoming bubble classes, redundant text classes and global light-mode utility overrides.
- Reconnection interfaces now have their own feature type module rather than importing types back from their consuming hook. No runtime reconnection code changed.

No runtime module or dependency was deleted merely for lacking an obvious direct import. Existing socket ownership, API request/deadline/fallback paths, diagnostic independence, message state/unread/dedup/retry rules and Electron contracts are retained.

## Focused verification and limits

| Check | Result |
| --- | --- |
| `npm.cmd --prefix frontend run lint` | Pass; strict frontend TypeScript. |
| `npm.cmd run typecheck:frontend-tests` | Pass. |
| `npm.cmd run test:frontend` | Pass; all 33 tests, including message rules, HTTP/IPC cancellation, peer identity, typing, render, clear and theme contrast. |
| `npm.cmd run build` | Pass; Vite production bundle and current source manifest. |
| `node scripts/run-electron-smoke.cjs` | Pass; 31 checks using the production renderer/preload and isolated HTTP/STOMP fixtures in a hidden Electron test host. |
| Static relative runtime import inspection | Pass; no missing modules or cycles. |
| `git diff --check` | Pass. |
| Out-of-scope source review | No changes in backend, Electron, shared contracts or scripts. |

Command output, import inspection, manifest and renderer observations are retained in [frontend-cleanup-evidence](frontend-cleanup-evidence/). The renderer check includes a real runtime accent override updating shared controls, theme/CSS agreement, keyboard focus and Escape/focus restoration after moving the dialog. Existing send/status/retry, incoming dedup, clear, typing, settings/profile save, Network, resize and single-socket checks also pass. Theme tests now read the central theme/alias files rather than the old monolithic entry. Screenshots of light chat, clear and dark Network were inspected locally.

Legacy text shades now follow semantic theme roles, so small foreground-color differences in older diagnostic views are expected; the layout and palette were not redesigned. Local renderer checks do not establish physical two-PC delivery, Windows toast visibility or production tray behavior. Backend tests were not rerun for a frontend-only change.

The frontend production bundle is ready. The desktop installer remains the previous clear-chat/UI build; this task did not repackage or replace the installed app. Changes are in the working tree on `dev`, with no new commit or push. Root cleanup and backend/Electron refactors remain separate work.

## File inventory

Moved: `frontend/src/components/Dialog.tsx` ? `frontend/src/components/ui/Dialog.tsx`. All four consumer imports were updated.

Created frontend files:

```text
frontend/src/components/identity-card.css
frontend/src/components/layout/layout.css
frontend/src/features/contacts/styles.css
frontend/src/features/device-discovery/types.ts
frontend/src/features/diagnostics/styles.css
frontend/src/features/messaging/styles.css
frontend/src/features/settings/styles.css
frontend/src/features/settings/useTheme.ts
frontend/src/styles/global.css
frontend/src/styles/tailwind.css
frontend/src/styles/themes.css
frontend/src/styles/tokens.css
frontend/src/styles/ui.css
```

Modified frontend files:

```text
frontend/README.md
frontend/src/app/ErrorBoundary.tsx
frontend/src/app/MessengerPage.tsx
frontend/src/components/IdentityCard.tsx
frontend/src/components/layout/AppHeader.tsx
frontend/src/components/layout/NavigationRail.tsx
frontend/src/config/env.ts
frontend/src/features/contacts/AddPeerDialog.tsx
frontend/src/features/contacts/ConversationSidebar.tsx
frontend/src/features/device-discovery/useNetworkInterface.ts
frontend/src/features/device-discovery/usePeerReconnection.ts
frontend/src/features/diagnostics/AdapterDiagnostics.tsx
frontend/src/features/diagnostics/PeerDiagnosticDialog.tsx
frontend/src/features/diagnostics/useBackendDiagnostics.ts
frontend/src/features/messaging/ClearChatDialog.tsx
frontend/src/features/messaging/ConversationHeader.tsx
frontend/src/features/messaging/ConversationWorkspace.tsx
frontend/src/features/messaging/MessageBubble.tsx
frontend/src/features/messaging/MessageComposer.tsx
frontend/src/features/messaging/MessageList.tsx
frontend/src/features/settings/ProfileDialog.tsx
frontend/src/features/settings/SettingsDialog.tsx
frontend/src/features/settings/usePreferences.ts
frontend/src/index.css
frontend/src/utils/network.ts
frontend/tests/clear.test.ts
frontend/tests/electron-smoke.cjs
frontend/tests/render.test.ts
frontend/tests/theme.test.ts
```

Deleted source locations: only the old dialog path above. Removed helpers and selectors were inside retained modules. Documentation additions are this report and `docs/frontend-cleanup-evidence/`; `frontend/README.md` now describes the actual styling pipeline and ephemeral smoke-test port.
