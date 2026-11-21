# F18 — per-conversation mute and quiet hours

**Status: Implemented at the automated source/fixture boundary.** The feature adds local controls for direct and group notification mute, plus a daily quiet-hours schedule. It does not change global notification permission, LAN traffic, message delivery, stored history, or in-app unread state.

## Behavior

- Direct conversation and group headers expose mute/unmute controls with accessible labels and pressed states.
- Muted IDs are stored in existing local desktop preferences, validated, deduplicated, bounded to 500 entries, and retained across restart. Groups use a `group:<id>` key so they cannot collide with peer IDs.
- Preferences include optional daily local-time quiet hours. Start is inclusive and end exclusive; both same-day and overnight ranges are supported. The default is disabled. Legacy preference files migrate to disabled quiet hours without changing consent or identity.
- Electron suppresses desktop toast, taskbar flash, and Windows badge for muted conversations or during quiet hours. Message receipt/storage and in-app history remain unaffected. The OS may also independently suppress notification banners.
- Invalid times and enabled zero-length schedules are rejected; malformed legacy schedule data safely falls back to disabled defaults.

## Verification

- Electron production build/typecheck passed.
- Desktop suite: **35/35 passed**, including production-handler checks for direct/group mute and quiet-hours suppression, daytime/overnight interval boundaries, malformed settings rejection, persistence across restart, and legacy preference migration.
- Frontend lint/typecheck passed; frontend test typecheck passed; frontend suite: **106/106 passed**, including quiet-hours migration and malformed-value fallback.
- Frontend production build passed. Vite emitted the existing large-chunk advisory (main chunk about 516 kB); build succeeded.
- `git diff --check` is run after documentation updates.

## Remaining qualification

Automated checks do not certify the appearance/timing of native Windows toast banners across Windows Focus Assist settings or packaged multi-user installs. The schedule follows the computer's local clock and timezone and has no weekday selection. There is no separate in-app quiet-hours banner; messages continue to arrive and appear in history. No backend, transport, trust, identity, or installed user data was changed.
