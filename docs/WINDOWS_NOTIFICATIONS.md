# Windows message notifications

Notifications are requested for every new incoming direct/group message, including the open, focused conversation. Outgoing messages, receipts and duplicate events do not create extra toasts. Desktop notification consent remains required.

## What this investigation established

On the development PC, Lymora's saved notification preference was enabled, its installed Start Menu shortcut had the correct `in.lymora.lan` identity, Windows reported the notifier setting as `Enabled`, and Electron 32.3.3 accepted a native test notification (`show` event). The user reported that no banner appeared during that test. A taskbar badge/highlight is separate from a Windows banner.

An Electron `show` event proves Windows accepted a notification; it does **not** prove a banner was visible. These observations do not identify which Windows banner, Do not disturb, policy or notification-center setting is responsible, and do not establish the configuration on the second PC. No Windows settings were overridden.

Microsoft explains the separate controls for app notifications, banners and Do not disturb in [Windows notification settings](https://support.microsoft.com/en-us/windows/experience/notifications-and-do-not-disturb-in-windows).

## Changes

- `electron/src/notifications.ts` generates Windows `ToastGeneric` content with ordinary short-duration notifications and default notification sound. Remote message text is bounded and XML-escaped; invalid XML characters are removed without splitting emoji. No alarm/reminder mode bypasses Windows policy.
- `electron/src/main.ts` shares native notification creation between incoming messages, the existing renderer notification IPC and explicit tests. It retains notification objects, handles creation/delivery failure, bounds the test wait, and preserves click-to-chat/group navigation. Taskbar update errors cannot prevent toast creation.
- The main process now writes notification subscription/reconnect, acceptance and failure stages to `%APPDATA%\Lymora LAN\launch.log`. Notification records contain event IDs/stages and errors, not message titles/bodies or access tokens. Existing local diagnostic observations remain available.
- `electron/src/preload.ts` and `shared/electron-api.d.ts` expose two fixed actions: test a notification and open Windows notification settings. Existing main-frame/owned-renderer IPC validation applies. Tests require saved notification consent and are rate-limited; the settings destination is hardcoded.
- `PreferencesSettings.tsx` uses an optional slot in the existing `PreferenceFields.tsx` to place these controls directly below Desktop notifications. Onboarding and existing preference storage are unchanged. Test success says Windows accepted the toast, rather than claiming the user saw it.

## Use on each PC

After rebuilding/installing this source, open **Settings → Preferences**, enable **Desktop notifications**, and choose **Test notification**. If no banner appears, choose **Windows notification settings**. Enable notifications and banners for **Lymora LAN**, turn off Do not disturb, and review automatic rules that enable it. Organization policy may also control notifications.

If Windows rejects the toast or the local subscription fails, the app now records that failure in `launch.log`. Do not use taskbar highlighting alone to infer notification delivery.

## Verification

- `npm run test:desktop`: 23 tests passed, covering notification parsing/deduplication, focused/background direct/group/file delivery, permissions, errors, and startup/local-access regressions.
- `npm run test:frontend`: 67 tests passed; frontend TypeScript checking also passes.
- `electron/tests/notifications-native.cjs`: real authenticated loopback STOMP/WebSocket connections exercise the production main subscription, handler and native Windows notifier in two simulated directions. Windows accepted one toast per incoming message and ignored duplicates/outgoing/receipt frames. This is one Windows machine, not a physical two-PC test.
- With a development renderer running, `$env:LYMORA_RENDERER_URL='http://localhost:3000'; $env:LYMORA_NOTIFICATIONS_UI_ONLY='1'; npm run test:electron-renderer` passed 21 checks covering notification consent, explicit test/settings actions, actionable failures and both themes using isolated preferences. Windows settings opening and error responses are mocked in this UI test.
- Native result: `.codex-backup/notifications-native/result.json`; UI screenshots: `.codex-backup/frontend-smoke/notifications-dark.png` and `notifications-light.png` (ignored local artifacts).

No installer was generated, no real conversation was sent, and no application identity, history, Windows notification setting or saved user preference was changed by these checks.
