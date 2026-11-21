# F18 — per-conversation notification mute

**Status: PARTIAL.** This slice adds a local mute for direct conversations. It does not change global notification permission, LAN traffic, message delivery, unread state inside Lymora, or group notifications.

## Behavior

- The direct-conversation header has a mute/unmute control with an accessible label and pressed state.
- The mute list is stored with the existing local desktop preferences, bounded to 500 validated conversation IDs, deduplicated, and retained across restart. Existing preference files without the field migrate to an empty list.
- Electron suppresses the desktop toast, taskbar flash, and Windows badge for muted direct conversations. Other peers continue to notify normally. The application still receives and stores messages, and the in-app conversation history/unread state is unchanged.
- Global notifications can still be disabled through the existing preference. Group-specific mute controls are not part of this slice.

## Verification

- Electron build/typecheck passed.
- Desktop test suite: 32/32 passed, including preference persistence/bounds and production notification-handler behavior for muted versus unmuted peers.
- Frontend lint/typecheck and production build passed; frontend unit suite passed, 105/105.
- `git diff --check` passed before the final documentation update.

No backend, transport, trust, identity, message-history, or installed user data was changed. F18 remains PARTIAL; group notification controls and broader quiet-hours policy remain unimplemented.
