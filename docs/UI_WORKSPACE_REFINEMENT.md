# Network, conversation and settings refinement - 2026-10-30

Scope: frontend UI and its tests, on `dev`. Help/contact/feedback were deferred at the user's request until contact details are available. No backend, Electron production code, dependency, installer or public-version change was made. No commit or build was created.

## Changes

- **Network:** a responsive bento grid replaces the stacked full-width layout. Three compact status cards sit above the nearby-device list and an adjacent collapsed support card. Adapter selection and timing/copy diagnostics remain available inside support details. Existing theme tokens replace hardcoded adapter-card colors. `NetworkDiagnostics`, `AdapterDiagnostics`, `TimingDiagnostics` and diagnostics styles own these changes.
- **Conversation headers:** shared `ConversationTools` places search, schedule and shared images in the same header as direct-chat clear/favorite controls or the group member-list control. The separate always-visible tools row is removed. Return-to-latest navigation appears within history only when needed. Group shared images reuse `MediaGallery` and existing attachment metadata.
- **Search:** `services/historySearch.ts` is the shared request/parser boundary. Both direct and group headers open the same `MessageSearch` component, scoped to the selected conversation by default, with an optional All conversations selection. Changing filters clears old results and aborts the previous request. Result navigation preserves a pending group draft and focuses the original message.
- **Composer/replies:** the existing shared `ComposerInput` now contains a visible “Enter: send · Shift+Enter: new line” hint within the input boundary. Ctrl+Enter send and Ctrl+Shift+Enter newline remain supported, along with IME composition. Group Reply buttons sit beside the bubble on its right and appear on hover/keyboard focus; they no longer occupy message content. Reply quotes and previews remain.
- **Settings:** a bounded two-column modal separates General, Preferences, Privacy, Appearance, Network and About. Existing profile, tray-memory, notification, Windows-startup, download-directory, privacy/firewall, theme/accent, address and version functionality is retained. The selected panel scrolls instead of stretching the whole modal. Vertical tabs support arrows, Home/End, proper panel associations and focus handling.
- **Presence:** the common `Presence` uses a round status dot rather than Wi-Fi glyphs. Conversation-list avatars retain one visible dot even with a last-message preview; the text status remains accessible. Header/member/network views reuse the same indicator, and the local profile navigation shows connection state. Online dots are highlighted; offline dots use the muted theme color at reduced opacity. These represent reachability, not message delivery or identity authentication.

## Verification

- `npm.cmd run test:frontend`: **56 passed**, including new direct/group search-scope, presence and inline-hint checks plus existing messaging, file, theme, typing, onboarding and state tests.
- `npm.cmd run typecheck:frontend-tests`: passed after correcting a syntax error in the new UI test.
- Isolated source Electron renderer suite: **186 checks passed**, including direct/group search and navigation, pending group-draft preservation, header-tool placement, shared images/scheduling, replies, file review/delivery, presence, six Settings panels, keyboard navigation, both themes and small-window/125% zoom containment. No recorded final fixture errors.
- Inspected Network bento and compact Settings screenshots. The fixture selects a blue accent during its tests; orange remains the application's default.
- `git diff --check`: passed. Source UI test server stopped after verification.

The suite uses production source renderer/preload with isolated HTTP/STOMP and IPC fixtures. The added About IPC fixture reads the actual package version; it does not fabricate a numbered build. It does not verify two physical PCs, a new installed executable, production discovery or OS toast visibility. Go tests were not rerun for this frontend-only change; no backend code changed. Screenshots/check details are in ignored `.codex-backup/frontend-smoke/`.
