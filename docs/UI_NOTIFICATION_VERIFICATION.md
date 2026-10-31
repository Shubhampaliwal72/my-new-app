# Compact chat layout and incoming notifications — 2026-11-01

## Changes

- `frontend/src/features/contacts/styles.css`: widen the contact panel from 304px to 344px at normal desktop widths; retain narrower responsive sizes. Keep the existing conversation search but make its outline fully rounded. Give the four counted filters compact pill shapes and share available width; retain horizontal scrolling and keyboard access in narrow windows without a persistent scrollbar.
- `frontend/src/features/messaging/styles.css` and `MessageBubble.tsx`: share compact bubble geometry with group chat. Short text and its timestamp/delivery state share a row where space permits. Long text, quotes, attachments and local edit labels wrap without covering metadata. Put message actions beside the bubble, outside the content flow; reveal them on hover, keyboard focus, an open menu, or touch devices. Right-click and the portal-based action menu remain available.
- `frontend/src/features/groups/styles.css` and `GroupWorkspace.tsx`: reuse that bubble geometry and the existing common action menu, including Reply, instead of adding a second reply control beside each group message. Preserve sender names, per-member delivery counts, retry and file cards.
- `electron/src/notifications.ts`: remove the rule that suppressed a new message when its conversation was focused. Keep bounded duplicate detection and filtering of outgoing/control/read events.
- `electron/src/main.ts`: request a desktop toast for every new incoming message when notification consent is enabled, including the open chat. Only messages outside the viewed chat increase the unread badge or flash the taskbar. Keep notification object retention, click navigation, the protected `ws`/STOMP connection and Windows application identity. Record disabled preferences in notification diagnostics instead of silently returning.
- `frontend/src/features/onboarding/PreferenceFields.tsx` and `frontend/src/features/support/content.ts`: explain the new notification behavior consistently in Preferences and Help. Existing consent remains unchanged.
- Composer follow-up: `frontend/src/features/messaging/styles.css` gives the shared direct/group composer a rounded outer bar and a single rounded input surface. Its empty textarea is 40px high; buttons, placeholder and the shortcut hint share the horizontal center line. The hint occupies separate space beside the typing area instead of a second row. At narrow container widths its screen-reader description remains available while the visible hint is clipped to preserve typing space. Existing multiline growth, keyboard shortcuts, file and emoji controls are unchanged.

## Evidence and limits

The source definitively suppressed notifications for an open, focused conversation before this change. The user's screenshot cannot establish whether that policy was the only cause of missing notifications on either physical PC. No diagnostics JSON or launch log for these particular failed events was supplied with this request.

The main notification handler tests exercise the actual production TypeScript function with an isolated Electron notification adapter. They cover two peer directions, a focused open conversation, duplicate suppression, background badges, group click navigation, file titles, disabled consent, unsupported notifications and failure diagnostics. These tests do not prove that Windows displayed a visible toast. Windows notification policy and Do not disturb can still prevent visible alerts.

The native Electron renderer tests use the production renderer and preload with isolated loopback HTTP/STOMP fixtures. Added checks measure incoming/outgoing short, multiline, quoted and long bubbles, timestamp containment, action placement, keyboard visibility, rounded search and all four contact filters. Existing checks cover groups, previews, files, search, scheduling, local actions, tooltips, themes, reduced motion and window/zoom containment. Captured light and dark layouts were visually inspected. This host does not launch the production Go backend or production Electron main/tray lifecycle.

The first UI run encountered an existing test's scroll/menu timing assumption after adding longer layout fixtures. Waiting for the scroll frames before the synthetic context-menu event corrected the test; the next full run passed.

## Verification

- `npm.cmd run test:desktop`: PASS, 20 tests, including Electron TypeScript compilation.
- `npm.cmd run lint`: PASS, frontend TypeScript compilation without emitting files.
- `npm.cmd run typecheck:frontend-tests`: PASS.
- `npm.cmd run test:frontend`: PASS, 65 tests.
- `LYMORA_RENDERER_URL=http://127.0.0.1:3017 npm.cmd run test:electron-renderer`: latest PASS, 267 checks, zero errors, including the rounded composer follow-up. Light and dark screenshots were visually inspected after this final run.
- Focused onboarding/support tests were rerun after the final notification explanation copy change: PASS, 5 tests.
- Composer follow-up: `npm.cmd run lint` and `node --import ./test/register-typescript.mjs --test frontend/tests/conversation-layout.test.ts frontend/tests/render.test.ts`: PASS, 7 component tests. `frontend/tests/composer-layout-smoke.cjs` measures centered controls, a compact empty height, a rounded input boundary, a separate hint area, multiline growth and shrink-to-one-row behavior in both themes. Existing renderer assertions now measure the common input surface that contains both the textarea and hint.
- `git diff --check`: PASS.

Local renderer evidence is in ignored `.codex-backup/frontend-smoke/result.json`, `compact-messages-dark.png` and `compact-messages-light.png`. No installer or release artifact was generated. Existing installed executables do not receive these source changes automatically; rebuild and install the updated application on both PCs before checking visible notification delivery there.

Earlier uncommitted direct-messaging/security changes are documented separately in `security.md` and `SECURITY_VERIFICATION.md` and were preserved.

## Tooltip and header follow-up

Tooltips now use fixed neutral theme colors independent of the selected accent: graphite with white text in light mode, and warm ivory with dark text in dark mode. A separate border and shadow keep the rounded tooltip distinct from orange actions. Theme tests verify text contrast and separation from the header and primary buttons.

The header's `AppHeader.tsx` and `layout.css` stack LAN Messenger below Lymora beside the existing 32px logo, including narrow windows. The full-width header separator has its own theme color and a 2px border. `electron/src/windowChrome.ts` retains native caption controls and reduces their overlay to 52px within the existing 54px header. Electron controls the native overlay region, so reserving space below it allows the renderer to draw the separator continuously; see [Electron's custom title bar documentation](https://www.electronjs.org/docs/latest/tutorial/custom-title-bar).

Verification: frontend and Electron TypeScript checks passed; 5 theme/accent tests and 2 window-chrome tests passed. The final renderer run passed 269 checks with zero errors, including tooltip contrast, stacked branding and native-overlay clearance across both themes, three window sizes and 100–150% zoom. Light/dark tooltip screenshots were visually inspected. An initially exact 2px border assertion was corrected to allow Chromium's fractional display-scale rounding before the successful run. Offscreen captures omit the native caption button artwork; overlay availability and the separator's clearance were checked through the live Window Controls Overlay API. No installer was built.
