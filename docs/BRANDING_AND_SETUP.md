# Supplied branding and first-run setup

Implemented on `dev`. The seven PNG files supplied by the user remain the
canonical artwork. All dimensions match the requested exports and all have
transparency. Measured image bounds and hashes are in
[branding-setup-evidence/assets.json](branding-setup-evidence/assets.json).

## Branding

- `frontend/src/components/Brand.tsx` and `brand.css` render the original dark
  and light artwork. Theme selection uses the existing document theme, without
  a second preference owner. Both marks currently contain identical artwork;
  both supplied files are retained.
- The horizontal exports contain substantial empty transparent space. The
  image is displayed through an SVG viewport framing the actual artwork with
  a small safety margin. Pixels, colors, typography and proportions are kept.
  Header size is 166 x 65 CSS px, 150 x 59 in narrower windows, within a 76 px
  header. Setup uses 190 x 75. The welcome mark is 88 x 88.
- `electron/src/icons.ts` separates application/window/notification imagery
  from tray imagery. The previous shared resolver incorrectly preferred the
  small tray image for windows. The app now uses its 256 px native ICO image;
  the tray uses the original 32 px PNG with a real scale-factor-2 representation
  from the supplied 64 px PNG. Windows' ICO loader returned a 256 px canvas
  even for the tray ICO, so PNG is preferred for this specific runtime use.
- `electron/scripts/build-icons.cjs` produces Windows ICO entries at
  16/20/24/32/48/64/128/256 px for the app, and 16/20/24/32/40/48/64 for the tray.
  It creates no window and never overwrites a PNG master. App/installer icons
  and the favicon are wired into packaging/HTML. The packaging guard requires
  all brand files, and frontend source hashes now include public favicon assets.

Electron's [nativeImage documentation](https://www.electronjs.org/docs/latest/api/native-image)
describes PNG transparency, Windows ICO support and high-density filename
representations. This implementation uses those facilities rather than
redesigning the supplied assets.

## Basic information and specific permissions

The first-run page asks only for a **display name/nickname** (up to 64
characters). Email, phone number, birth date, account/password, organization,
location, contacts, camera and microphone access are not requested. Device
hostname and local network address are existing operational LAN identity; the
page explains that these and the display name are visible to nearby peers.

Two separate choices start unchecked:

1. **Allow local-network messaging** is necessary for this LAN application.
   It permits discovery and direct LAN connections. Start stays disabled until
   the user enters a name and explicitly agrees. Not now quits the desktop app.
2. **Allow desktop notifications** is optional. It controls Lymora's alerts;
   Windows/system notification settings remain independent. Declining it does
   not prevent messaging.

`FirstRunGate` mounts the messenger's hooks only after setup. In the desktop
main process, `SetupController` reads local preferences without starting
network services. The backend starts only after authorization, or on subsequent
launches with completed, saved LAN consent. The chosen name is passed to a new
backend before discovery and also saved through the profile API. Setup is
marked complete only after successful service readiness and profile saving.

Consent/version, completion time, initial display name and notification choice
are written atomically to `access-preferences.json` in Electron userData.
Existing chat/group databases are not deleted or replaced. Existing installations
without this new consent record see setup once, with the existing local profile
name offered. Renderer reload/window recreation does not repeat completed setup.

Settings → General → Privacy & permissions lets the user change notifications,
or revoke network access and quit. Revocation retains history and requests
consent next launch. Both Electron permission check and request handlers reject
unused capabilities and respect notification choice. Plain-text clipboard
writing remains available to the app's existing Copy buttons; clipboard reading
stays denied. See Electron's
[session permission API](https://www.electronjs.org/docs/latest/api/session)
for the distinction between checks and requests. Native notifications also
check the saved preference; renderer permission checks alone would not gate them.

There are no automatic firewall additions during startup or installer execution.
The explicit Settings action invokes Windows administrator approval and adds
program-scoped rules only for private LocalSubnet traffic. Uninstall cleans up
old/new Lymora rule names. Existing rules created by an older installation are
not silently changed by this task. No firewall command or UAC prompt was run
against the user's machine during verification.

The desktop gate controls only the backend this application starts. A separately
launched backend is an independent process; browser development cannot stop that
service. Browser setup explains that boundary and enables renderer requests
only after agreement. Its notification control is disabled rather than claiming
desktop notification permission. Revocation does not kill independently owned
backend processes, following the existing ownership policy.

## Verification and evidence

- Frontend lint/strict TypeScript and frontend test TypeScript pass.
- **38 frontend tests** and **9 Electron tests** pass. Setup tests cover no
  startup before consent, validation, optional notifications, persisted consent,
  capability denial, revocation with intact history, concurrent submission and
  failed readiness not marking setup complete.
- Frontend production and Electron compilation pass. The initial shared-types
  compilation failure was fixed by making the shared contract a declaration
  file; that first output is retained in the evidence folder.
- **82 hidden Electron renderer checks** pass. They include no messaging IPC
  requests or sockets before consent, unchecked permission defaults, correctly
  framed light/dark logos, consent activation, optional notification switches in
  Settings, completed setup after reload, and previous messaging/group/file/
  emoji/read/clear regressions. Reload intentionally creates one replacement
  socket. A first attempt launched before frontend build completion is retained;
  the final run has no errors.
- Native Electron validation decodes every ICO entry at its expected dimensions,
  checks the original 32 px / 2x tray representations and favicon equality.
  Setup and chat screenshots were visually inspected in both themes.

Evidence: [branding-setup-evidence](branding-setup-evidence/).

These checks use isolated userData/loopback fixtures and the production renderer;
the setup service-start callback is separately tested with a controlled stand-in.
They do not claim an installed-app fresh-install/UAC run, OS-visible notification
toast, or physical multi-PC measurement. The Go backend source is unchanged in
this task. The installed app and its stored data were left untouched.

No new installer, commit or push has been produced. Restart the desktop process
to load new main/tray assets; rebuild/install for executable and shortcut icons.
