# Fluid UI and shorter message recovery

Implemented on `dev` following the supplied Lymora UI brief. This is an
incremental refinement of the current frontend, with one explicitly requested
backend policy change. No animation or tooltip dependency was added.

## Behavior

- Text-message automatic recovery uses a **30-second window**, previously two
  minutes. Both the outbox scanner and the per-peer worker use the same rule.
  Expiry reports that the device could not be reached and suggests manual Retry.
  Retry keeps the message ID and resets its recovery timestamps. This is a
  recovery window, not an exact promise about socket completion time.
- Files retain their **120-second recovery window**: a single existing file
  transfer can take up to 60 seconds. Shortening this to 30 seconds would let
  the scanner fail a valid transfer while it was still in progress. Existing
  retry intervals and TCP deadlines remain in place.
- Enter and Ctrl+Enter send. Shift+Enter and Ctrl+Shift+Enter insert a newline.
  Composition Enter does not send, held-key repeat does not repeatedly send,
  and Alt+Enter is left to the platform. A visible keyboard hint sits below the
  composer; the send tooltip names the alternate send shortcut.
- Profile initials remain the avatar. Online/Offline uses a single named
  Wi-Fi/Wi-Fi-off indicator rather than additional dots over the avatar. The
  local station is labeled This device. Presence is separate from message ticks.
- Message status is pending clock, sent single tick, faded delivered double
  tick, orange read double tick, or failure. Unconfirmed status no longer falls
  through to a double tick. Cancel uses readable theme colors.

## UI ownership and performance choices

- `frontend/src/styles/themes.css`: shared theme-specific translucent surfaces,
  borders, tooltip colors, and small shadows. The burnt-orange primary retains
  white-label contrast; the brighter orange is a highlight rather than a large
  background. Existing `lan_theme` persistence is retained.
- `styles/tokens.css` and `styles/motion.css`: shared 120–240 ms transitions,
  transform/opacity entrances, and reduced-motion overrides. Dialogs, navigation,
  buttons, tooltips, emoji popover, conversation identity, and new bubbles share
  this system. Existing navigation and routes are retained.
- `components/ui/Tooltips.tsx`: one delegated portal for icon-button labels and
  explicit hints. Rounded translucent tooltips work on hover or keyboard focus,
  connect through aria-describedby, clamp to the viewport, remain hoverable,
  and dismiss with Escape, scrolling, resizing, or window blur. Timers/listeners
  clean up on unmount. Native action titles were replaced to avoid two tooltips.
- `components/ui/Presence.tsx`, `components/IdentityCard.tsx`, and
  `features/messaging/ConversationHeader.tsx`: consistent readable presence.
- `features/messaging/MessageComposer.tsx`, `MessageBubble.tsx`, `MessageList.tsx`,
  and their stylesheet: keyboard actions, status hints, subtle new-event motion,
  and consistent surfaces. Initial history and paged older messages do not play
  bubble entrance animations. Favorite controls reserve their space so hover
  does not move the text. Day grouping is memoized across unrelated input changes.
- The scrolling message stream has no backdrop blur. Glass effects are limited
  to small overlays/dialogs and subtle translucent surfaces. No global theme
  crossfade, new route, sidebar collapse behavior, or artificial send delay was
  introduced. There is no measured 60-FPS guarantee for physical PCs.

## Verification

The changes were implemented before running checks, as requested.

| Check | Result |
| --- | --- |
| Frontend lint (`tsc --noEmit`) | Pass |
| Frontend test TypeScript | Pass |
| Existing frontend tests | 35 pass |
| Frontend production build | Pass |
| Electron TypeScript build | Pass |
| Electron main regression tests | 5 pass |
| Go formatting, vet, build, all tests | Pass |
| Hidden production renderer/preload checks | 58 pass |

Go integration checks cover text still pending at 25 seconds, text failed at
31 seconds, a file still pending at 45 seconds, a file expired at 121 seconds,
and an expired peer-worker entry making no further network attempt. Existing
file-transfer, message, discovery, typing, architecture, and contract tests pass.

Renderer checks cover actual multiline input and sends, IME composition,
pointer/keyboard tooltip behavior in both themes, viewport placement,
reduced-motion emulation, history reopening, emoji, attachment upload/download,
read receipts, retry ID, clear chat, settings/profile, resizing, and one socket
across UI changes. The test host uses isolated HTTP/STOMP fixtures; Go integration
tests separately cover actual loopback transport. Physical LAN behavior and
OS-visible notification toasts were not re-measured in this UI task.

Recorded outputs and screenshots: [fluid-ui-evidence](fluid-ui-evidence/).
The first renderer attempts used focus-dependent Electron input or failed to
move focus after Escape dismissal. They are retained as exploratory outputs;
the final harness uses Chromium input dispatch into the hidden window. Electron
documents the focus requirement for its
[sendInputEvent API](https://www.electronjs.org/docs/latest/api/web-contents/#contentssendinputeventinputevent).
The final run is [result.json](fluid-ui-evidence/result.json), with no errors.
Light/dark screenshots were also inspected visually.

The frontend production bundle was rebuilt. The old desktop installer was not
rebuilt for this change and predates these changes. No commit or push was made.
The running installed app and its stored data were left untouched. Logo exports
are still awaited; this task uses their orange/graphite palette as inspiration.
