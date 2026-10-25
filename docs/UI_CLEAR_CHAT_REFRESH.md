# Clear chat and interface refresh

Implemented on `dev` in the working tree. This is the user-requested clear-chat/UI follow-up; Step 3B/3C have not started. Earlier peer/typing fixes and the Electron `ws` notification implementation are retained.

## Clear for both

The sender previously stored `CLEAR_CHAT` as an ordinary SENDING message. Its transport then required a DELIVERED acknowledgement, but the receiver returns OK for this control command. That created a visible pending bubble and unnecessary retries after the clear had already succeeded.

Clear commands now use the existing per-peer sender lane without entering chat history, sequence allocation, or the persistent message outbox. Both pooled and fresh-connection paths validate the control's matching OK ACK. The receiver finishes the clear before acknowledging and deduplicates the command ID so retrying an ACK-lost clear does not erase newer messages. After a local clear, queued text jobs that no longer exist in history are skipped. Old persisted control rows are excluded on load, and renderer validation rejects control events/history while retaining ordinary text that says “clear”.

The modal defaults to “Only on this device”. It explains both choices, prevents double submission, and shows an error instead of silently closing when queue acceptance fails. Local UI clearing happens after the backend accepts the request. Acceptance does not prove the other PC has already completed deletion. Transient clear commands retry within the existing two-minute window and do not survive an application restart; no new durability guarantee is claimed.

## Interface

- Orange primary actions and neutral gray hover surfaces; charcoal dark mode and neutral white/gray light mode. Theme preference persists and explicitly controls the `dark` class instead of following the OS independently.
- Simplified Chats/Network navigation and conversation list. Ports are hidden from everyday headers, peer cards, profile and sidebar; a custom messaging port remains available under Add device → Advanced.
- Network opens with connection status, nearby devices and the local address. Timing evidence and adapters remain in collapsed advanced support details. Removed unused transport/discovery/process panels and file placeholders; removed the automatic process-metrics polling hook. Backend support endpoints are retained for diagnostic collection.
- Shared dialogs support keyboard focus, Escape, focus restoration and busy states. Profile and settings use explicit name saves with error handling. Automatic-address reset normalizes `auto`/`clear` instead of storing those words as an IP override.

## Final verification

All tests were run after the initial direct edits, as requested. Evidence is in [ui-refresh-evidence](ui-refresh-evidence/).

- Go formatting, vet, build and complete test suite passed, including architecture and existing protocol contracts: [go-checks.txt](ui-refresh-evidence/go-checks.txt). New integration checks cover real loopback clear-for-both, the following message, repeated control IDs, and legacy history cleanup.
- Renderer/test TypeScript checks, 33 frontend tests and the composer-state suite passed. Actual CSS theme contrast is checked for body text, muted text, accent text, outgoing bubbles and primary labels; the old simulated color-string assertions were removed.
- Hidden Electron uses the production renderer/preload and an isolated loopback HTTP/STOMP fixture. It verifies send/status behavior, clear scope and no ghost bubble, typing, explicit theme selection, profile saving, simplified Network, resizing, socket ownership and loading `ws` in main. Separate duplicate-peer and typing regressions remain green. See [electron-renderer.json](ui-refresh-evidence/electron-renderer.json), [electron-duplicates.json](ui-refresh-evidence/electron-duplicates.json), and [electron-typing.json](ui-refresh-evidence/electron-typing.json).
- The full Windows installer is rebuilt with `build-exe.bat`. Source/binary manifests and bundled Electron modules are verified in [artifacts.json](ui-refresh-evidence/artifacts.json). The first packaging attempt correctly rejected a frontend bundle after the last UI text edit; its log is retained as `build-exe-stale-guard.txt`, followed by the successful fresh build.

Screenshots from the hidden fixture are retained for light/dark chat, clear dialog, settings, profile and Network. They are visual checks, not physical-PC performance or OS notification measurements. The running installed app was not replaced or terminated.

Install the rebuilt `electron/dist-installer/Lymora LAN-Setup-1.0.0.exe` on both PCs after quitting the old app from the tray. Two-PC confirmation and OS toast visibility remain unverified by these local tests.
