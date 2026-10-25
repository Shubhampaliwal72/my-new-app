# Composer, file sharing, notifications and read receipts

Implemented on `dev` after the requested direct edits, followed by final tests. No existing installed app was stopped or replaced during the work. The previously untracked frontend lockfile was backed up in ignored `.codex-backup/composer-files/package-lock.before.json` before adding the emoji dependency.

## Changes

- The composer is a single rounded bar containing attachment, emoji and send controls. Its textarea has no border, outline or shadow; keyboard focus is shown on the containing bar. Text sending remains available while a file uploads. Enter sends, Shift+Enter adds a line, and IME composition does not accidentally submit.
- Added pinned `emoji-picker-react` 4.20.4, loaded on demand. Native emoji rendering uses bundled picker data and system glyphs rather than fetching emoji images. Selection inserts at the current caret and restores composer focus. See the [library's native-style documentation](https://github.com/ealush/emoji-picker-react).
- Added actual file upload, TCP transfer, attachment cards, retry and download. Maximum file size is 25 MiB (shown as 25 MB in the UI). Binary bytes stream between files/sockets, not through JSON, WebSocket events or persisted chat bodies. History contains only attachment metadata. Storage names use opaque generated IDs; display names never become paths. Downloads are attachments with `nosniff`, not automatic file execution.
- DELIVERED uses faded gray double ticks. READ uses orange double ticks. Read status advances only after a receipt for the matching outgoing message. Opening one's own conversation does not mark outgoing messages as read.

## Notification and receipt defects addressed

Main previously suppressed all notifications whenever its window was focused, even while another chat or Network was visible. The renderer now publishes the active conversation and aliases through a small validated preload/IPC contract. Main suppresses only a message belonging to the focused, visible conversation; background/tray and other-conversation messages can notify in either direction. Loading a renderer clears stale conversation context.

The main subscriber also now decodes fragmented/combined STOMP frames, maintains a heartbeat/reconnect check, ignores outgoing/control/read-only updates, and deduplicates repeated message IDs. Notification objects remain referenced until their close/failure event or bounded retention expiry. Notification exceptions are recorded rather than escaping the socket callback. Diagnostics retain their existing distinction between an Electron show event and actual Windows toast visibility.

The renderer normally called mark-read without a message ID, while the HTTP handler sent receipts only when that optional ID existed. Received receipts called the local incoming-read function, which cannot advance an outgoing message. The handler now snapshots unread incoming IDs before marking the local conversation; receipts resolve the live peer and update only the matching outgoing ID. Receipt processing preserves the known device name instead of replacing it with its endpoint. Viewing requires the Chats tab, a visible document and actual focus; focus/history recovery can mark newly visible messages read. Existing forward-only status merging keeps a late delivery result from undoing READ.

These are verified source defects and local reproductions. No new diagnostic payloads from the two physical PCs were supplied, so this report does not establish which Windows/OS condition caused the reported one-way symptoms there.

## File transport and compatibility

Local upload/download uses the existing HTTP configuration; peer transfer uses the existing messaging TCP listener. No new port is opened. An additive `fileAttachment` object carries ID, name, byte count, MIME type and SHA-256. Ordinary text/typing/control bytes and protocol-v2 contracts remain unchanged.

A dedicated file connection first sends a `PROBE` offer with the `LYMORA_FILE_V1` body and attachment metadata. Updated receivers validate the offer and acknowledge READY before any raw bytes are sent. Older receivers return their normal PONG; the sender fails with an update-required message without sending file bytes. Updated receivers read exactly the declared bounded byte count, verify SHA-256, finish local file storage and memory insertion, then acknowledge DELIVERED. Retry reuses the message/file IDs; duplicate transfers do not insert another chat row or notification. Disk work and file streaming do not hold the pooled text/heartbeat connection lock. A file connection has a 60-second attempt deadline, and upload/download requests have 60-second limits.

Files remain under the application's existing data directory in `attachments/`; chat clearing removes chat entries rather than manually downloaded copies. Automatic attachment retention/orphan cleanup is not added in this change. Self-station notes retain text/emoji; file attachment is enabled for another device.

## Final verification

Evidence is in [composer-files-evidence](composer-files-evidence/).

- Go formatting, vet, build and the complete existing suite pass, including architecture and unchanged protocol/HTTP/STOMP golden contracts. New real-loopback integration tests cover file upload/byte-exact transfer/download in both directions, filename confinement, checksum mismatch, truncation/size limits, text-only peer negotiation, read receipts in both directions and device-name preservation.
- Frontend/test TypeScript checks pass; all 35 frontend tests pass. Frontend production build passes and creates a separate lazy emoji-picker chunk.
- Electron compiles; all five responsiveness/notification tests pass. Notification tests exercise both sender directions, focused-other-chat, focused-visible-chat, tray/background, deduplication, batching, fragmentation, emoji and ignored event types.
- All 39 hidden Electron renderer checks pass with an isolated loopback fixture. They exercise the border fix, real picker selection, file upload/card/download with expected bytes, delivery/read tick styling, existing messaging/typing/retry/clear/profile/settings flows, socket ownership and keyboard focus. One old test selector for the replaced send button was updated; the initial output is retained as `electron-renderer-old-selector.txt`.
- The full Windows installer is rebuilt with `build-exe.bat`. Current source/binary manifests and packaged Electron modules, including the notification module, are verified in `artifacts.json`. Build output is in `build-exe.txt`.

Local tests do not prove OS toast visibility, real LAN throughput, Windows Focus Assist settings, or successful operation between the two physical PCs. Quit the old app from the tray and install this same rebuilt installer on both PCs before checking notifications and file sharing there. Changes remain uncommitted unless separately requested.
