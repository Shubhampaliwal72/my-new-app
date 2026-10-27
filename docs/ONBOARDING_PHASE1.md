# Phase 1: onboarding, local preferences, and local API protection

Implemented on `dev`. Phase 2 remains a separate, unimplemented [security architecture proposal](SECURITY_PHASE2_PROPOSAL.md). No contact was assigned a trust/approval state, no address-based trust mechanism was added, and no LAN encryption/pairing claim was introduced.

## What the user sees

1. **Make it yours:** a required display name. Optional team and one of five built-in avatars are tucked behind “Add profile details.” Team/avatar stay on this device; existing discovery continues to advertise the display name and existing device/network details.
2. **Connect nearby:** a short LAN/local-storage explanation and an unchecked, required LAN-consent checkbox. Expandable privacy details explicitly say this version has no device approval, verified pairing, or encrypted messaging. No account, email, phone, camera, contacts, or geolocation access is required.
3. **Your preferences:** optional notifications, Windows startup in the installed Windows app, and a download folder. New users are not opted into notifications or startup. Downloads default to the OS Downloads folder. “Start messaging” finishes setup.

Back/Continue save completed step progress locally. Closing before Continue does not silently save every unfinished keystroke. No backend or messaging hooks are started by saving a draft. Completion starts the existing LAN service after consent, applies the requested startup setting, and records completion only on success. Failures leave setup retryable.

Existing version 1 completed users stay completed and retain their name, consent, notification choice, and completion timestamp. New fields receive neutral defaults. The frontend first-run gate is reused, so a renderer reload does not restart completed onboarding.

The same preference fields are reused in Settings. Profile editing updates the existing backend display name and the local name snapshot, avoiding stale onboarding names after edits. Optional team/avatar can be edited in Your profile. Existing light/dark tokens, brand assets, focus controls, responsive layout, and reduced-motion rules are retained. Native avatars require no downloaded assets.

## Local storage fields

Electron continues to use `app.getPath('userData')/access-preferences.json`. Chat/profile/history storage stays in the existing `data/messengerdb.json`, and attachment storage stays under the existing data directory. No database, history, contact, group, or attachment migration is performed.

| Field | Purpose and behavior |
| --- | --- |
| `version: 2` | Versioned preference schema; reads version 1 and writes migration without resetting valid completion/consent |
| `completed` | Existing first-run gate; false until final setup succeeds |
| `displayName` | Existing required LAN display name, trimmed and validated; mirrored after profile edits |
| `team` | Optional local-only string, at most 64 characters; default empty |
| `avatarId` | Local built-in avatar identifier: initials, sun, leaf, spark, or moon; no remote URL/photo loading |
| `lanAccess` | Explicit local-service consent; drafts can store the choice but never start the service |
| `notifications` | Existing optional notification choice; preserved for migrated users and checked by existing notification paths |
| `startWithWindows` | Requested startup preference, default false; no registration changes when saving a draft |
| `downloadDirectory` | Native-picker-selected folder, or null for Downloads; affects user export, not internal attachment storage |
| `currentStep` | 0, 1, or 2 for resuming saved incomplete setup |
| `completedAt` | Existing completion timestamp, preserved during migration/settings edits |
| `startupSupported` | Runtime capability in IPC responses only; true for an installed Windows app, not a portable/browser/dev session |
| `suggestedDisplayName` | Runtime suggestion from existing profile/local setup, not a new identity or trust record |

Preferences use a uniquely named temporary file followed by rename. Invalid/corrupt preferences return to incomplete setup instead of assuming consent. No per-launch API token is stored in these fields or browser localStorage. Browser development retains the existing `lymora_setup_v1` key with a migrated value; native-only choices are unavailable there.

## Startup and downloads

Windows startup uses Electron's supported login-item API with the current executable path and readback. It is available only for installed Windows builds. Setup does not register startup before Finish. A failed settings write attempts to restore the previous OS preference; failed OS application leaves setup incomplete with an error. Revoking LAN access also disables Lymora's requested startup setting.

The folder picker is owned by Electron. IPC cannot supply an arbitrary new folder unless it was selected by that picker or is the already saved folder. Download handling is restricted to the app's own window after completed setup. The preferred directory is used as the native Save dialog's default, preserving user confirmation and native overwrite handling. Received files are never automatically opened. Missing/unwritable selected folders fall back to Downloads. Internal received-file caching is unchanged.

Primary API references: [Electron login-item settings](https://www.electronjs.org/docs/latest/api/app#appsetloginitemsettingssettings-macos-windows), [DownloadItem save dialogs](https://www.electronjs.org/docs/latest/api/download-item#downloaditemsetsavedialogoptionsoptions).

## Local HTTP/WebSocket boundary

Electron creates a cryptographically random 32-byte token on every launch. It stays in main-process memory and is supplied to its Go child via the child environment. It is not placed in a URL, frontend bundle, renderer-accessible preference, command-line argument, or diagnostic output. Go generates an independent secure token when started without an explicit development token, never an insecure default.

The production server factory requires a token. HTTP remains bound to 127.0.0.1. Its access middleware checks the Host, then an exact origin allowlist, then a constant-time Bearer-token comparison **before** REST handlers or WebSocket upgrades run. Both `/ws` and `/ws-messenger` are covered. Originless native requests and packaged `file://`/opaque origins still need the token. Untrusted origins are rejected even if a request presents a valid token. Preflight answers contain no application data and never authorize a subsequent request.

Electron injects the credential into local requests only when they originate from its current application window/main frame and LAN consent exists. This covers direct fetch, multipart file transfer, diagnostics, fallback requests, and the renderer's native WebSocket without teaching renderer JavaScript the secret. The main process supplies the same credential to health checks, backend RPC, metrics, network refresh, notification telemetry/subscriber, and resume maintenance. Destroying/recreating the renderer in the tray does not change the main-process token.

Every production IPC handler/event now passes the same sender, main-frame, and application-URL check. The generic API proxy permits only normalized `/api/` paths and supported methods; it cannot override Host/Authorization with renderer-supplied headers. Folder changes are native-picker constrained. Numeric badge/tray values, diagnostic destinations, and notification payloads receive runtime checks. Untrusted event senders are rejected without crashing the app.

BrowserWindow now runs with sandbox, context isolation, web security, and blocked mixed active content. The production CSP removes general HTTP/WS destinations, script eval/inline privileges, and embedded frames/objects. Unexpected window opening/navigation is denied. These changes protect local app access; they do **not** authenticate remote LAN devices or encrypt LAN traffic.

An independently running old backend cannot prove ownership of a new launch's credential. Lymora no longer adopts it based on a public health response, or kills arbitrary processes by executable name to take over a port. A conflict asks the user to close the other instance and retry. Normal app-owned child lifecycle is unchanged.

The route-only compatibility adapter in integration fixtures remains separate from the production secure server factory. It preserves historical payload/route characterization; the new access-policy tests and real Chromium test cover production authentication separately. Do not serve `Routes`/the legacy CORS adapter on a real listener.

## Offline development

Installed Lymora needs no internet service for onboarding or messaging. Browser development uses the loopback-only Vite server. Its proxy can attach the same developer-supplied secret **server-side**; it is deliberately not a `VITE_` variable and is not included in generated browser assets.

To run separate Go/Vite processes, generate a fresh value and pass it to both process environments. For example, in PowerShell:

```powershell
$phase1Bytes = New-Object byte[] 32
$phase1Rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$phase1Rng.GetBytes($phase1Bytes)
$phase1Rng.Dispose()
$env:LYMORA_API_TOKEN = -join ($phase1Bytes | ForEach-Object { $_.ToString('x2') })
# Start Go and Vite from this environment; do not paste the value into a public URL or commit it.
```

The existing Electron dev workflow owns its own backend token and does not require a user-visible token entry. Vite remains on port 3000 and binds only to loopback. Direct unauthenticated browser/curl requests to Go now intentionally fail; an authorized command-line client must send the Bearer header. No insecure fallback mode was added.

## Modified files and responsibilities

| File | Why it changed |
| --- | --- |
| `shared/setup.d.ts` | Version 2 fields, avatar/step types, partial editable-preference contract |
| `shared/electron-api.d.ts` | Typed draft saving, preference updating, and native folder selection |
| `electron/src/desktopPreferences.ts` | Validation, version 1 migration, incomplete drafts, unique atomic preference writes |
| `electron/src/setupController.ts` | Resumable drafts, explicit completion, settings updates, startup effects/rollback, retained permission checks |
| `electron/src/desktopOptions.ts` | Installed-Windows startup registration/readback and safe default download paths |
| `electron/src/localAccess.ts` | Random token generation, target/path/header validation, IPC ownership check, renderer credential injection |
| `electron/src/backendHttp.ts` | Optional internal credential header for native backend requests |
| `electron/src/main.ts` | Wires protected HTTP/WS/background paths, all-IPC ownership guards, native preference/folder operations, downloads, BrowserWindow/CSP/navigation protection, and safe backend-conflict handling |
| `electron/src/preload.ts` | Narrow typed bridges for the new operations; does not expose the secret |
| `backend-go/internal/config/config.go` | Secure per-launch Go token generation and validated Electron/developer token input |
| `backend-go/internal/httpapi/local_access.go` | Host/origin/authentication gate shared by REST and WebSocket routes |
| `backend-go/internal/httpapi/router.go` | Secure production factory requiring a token; route composition separated for characterization tests |
| `backend-go/internal/httpapi/cors.go` | Documents the legacy test-only compatibility adapter; production no longer uses permissive reflection |
| `backend-go/cmd/messenger/wire.go` | Passes the launch credential into the production server factory |
| `backend-go/cmd/messenger/lifecycle.go` | Documents the protected listener boundary; loopback binding remains |
| `backend-go/cmd/messenger/lifecycle_test.go` | Uses an authorized request while verifying loopback-only binding |
| `backend-go/internal/integration/fixture_test.go` | Explicitly isolates old payload/route characterization from production listener security |
| `frontend/src/features/onboarding/WelcomeSetup.tsx` | Three focused steps, progress, Back/Continue, focus movement, local draft saves, final completion |
| `frontend/src/features/onboarding/NetworkStep.tsx` | Short LAN explanation, explicit consent, honest expandable privacy details |
| `frontend/src/features/onboarding/ProfileFields.tsx` | Reusable local team/avatar controls and avatar rendering |
| `frontend/src/features/onboarding/PreferenceFields.tsx` | Shared notifications/startup/folder controls |
| `frontend/src/features/onboarding/PreferencesSettings.tsx` | Reuses preference controls for edits after setup |
| `frontend/src/features/onboarding/useLocalPreferences.ts` | Reads local preferences and updates mounted UI after successful edits |
| `frontend/src/features/onboarding/preferences.ts` | Browser/native migration, draft/update helpers, retained storage key, local change event |
| `frontend/src/features/onboarding/PermissionsSettings.tsx` | Keeps consent revocation/firewall actions; removes duplicate notification controls |
| `frontend/src/features/onboarding/styles.css` | Token-based step progress, optional profile/avatar fields, folder layout, fluid transitions |
| `frontend/src/features/settings/SettingsDialog.tsx` | Adds reusable preference editor to existing settings |
| `frontend/src/features/settings/ProfileDialog.tsx` | Edits/displays local team/avatar while preserving existing name/network profile actions |
| `frontend/src/features/device-discovery/useNetworkInterface.ts` | Mirrors successful display-name edits into local preferences |
| `frontend/vite.config.ts` | Loopback development server, exact allowed hosts, server-only credential proxy headers |
| `frontend/package.json` | Removes the public-interface dev-server override; version/dependencies unchanged |
| `package.json` | Adds repeatable `test:desktop` and `test:local-access` commands |
| `backend-go/internal/httpapi/local_access_test.go` | Unauthorized/authorized routes/upgrades, hostile origins/hosts, preflight, old-token rejection |
| `electron/tests/phase1.test.cjs` | Migration/history preservation, drafts, startup effects/failures, validation and credential behavior |
| `electron/tests/local-access-native.cjs` | Real Chromium fetch/upload/WS/IPC helper checks and denied foreign/navigated windows |
| `scripts/run-local-access-smoke.cjs` | Bounded native Electron security-test runner |
| `frontend/tests/onboarding.test.ts` | Migration defaults, step-specific rendering and truthful security wording |
| `frontend/tests/branding-setup-smoke.cjs` | Exercises all three onboarding steps, themes, saved choices, and no early network startup |
| `frontend/tests/electron-smoke.cjs` | Supplies new fixture IPC methods and checks the shared settings controls |
| `docs/ONBOARDING_PHASE1.md` | This implementation/storage/security/file-by-file explanation |
| `docs/ONBOARDING_PHASE1_VERIFICATION.md` | Final tests, build result, earlier corrected failures, and remaining limits |
| `docs/SECURITY_PHASE2_PROPOSAL.md` | Separate proposal for cryptographic identity, authenticated pairing, transport encryption, revocation, and migration; no implementation |

No dependency packages were added and the public version remains 1.0.0. A development installer uses the existing successful-build numbering workflow; this work does not create a release or changelog entry.
