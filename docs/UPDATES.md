# Desktop update flow

Windows NSIS releases use electron-updater 6.8.12 with the existing Electron Builder 25 packaging. Release metadata points only to the public Shubhampaliwal72/lymora-website GitHub releases. The desktop source repository remains private. No API token is embedded in the application.

Installed release builds check after startup (15 seconds), after completing onboarding, and every six hours while running. Settings > About offers a manual check. Checks are serialized and rate-limited to prevent repeated clicks from spamming the service. Development, unpackaged, portable and non-Windows builds do not check automatically.

The main-process UpdateController owns availability, progress and installation. The isolated preload exposes fixed trusted IPC commands; the renderer cannot provide a URL, executable path or command. Normal update checks do not download anything. The user selects Download update, sees progress, then chooses Restart and install and confirms a native dialog. Background messaging is stopped before invoking the installer. Ordinary app exit never installs an update. Windows banners respect notification preferences and OS suppression; the in-app badge remains available.

The updater uses HTTPS GitHub release metadata and verifies installer SHA-512. This is not a substitute for a publisher signature: current installers are unsigned. A downloaded file cannot be installed by these controls before electron-updater reports its verified downloaded event. Offline/check/download failures retain usable chats and allow retry. Downgrades and prereleases are disabled.

Release with npm run release -- patch --notes-file docs/releases/<version>.md. The existing transaction increments all package versions and lockfiles only after packaging verifies successfully. Use a standard tag such as v1.0.1. Upload the exact generated installer, its blockmap, latest.yml, and SHA256SUMS.txt to a draft, verify hashes and metadata, then publish. Never guess or rewrite the updater's artifact filename after packaging. The release build uses ASCII artifact names to avoid GitHub filename normalization. Development build filenames remain unchanged.

Keep appId, package name, productName and data paths stable. The Task Manager fix changes the package description to Lymora LAN and verifies the resulting PE FileDescription during packaging. It does not rename user profiles, change device identities or migrate chat history.

Build 013 cannot discover updates because it has no updater. Users must install the first updater-enabled version manually. Later installed versions can discover future releases. Releases increment SemVer (for example 1.0.1 to 1.0.2); changing a build label alone does not constitute a newer app version.

Verification: controller tests exercise concurrent checks, no silent downloads, notification deduplication, progress, errors, unsupported builds and preparation-before-install. The Electron renderer fixture exercises real preload/IPC/UI with a fake installer adapter. update-download-smoke.cjs exercises the real updater and real installer bytes against an isolated loopback feed, including rejection of a mismatched SHA-512. It never installs into the developer's Windows profile. A physical in-place upgrade/restart across two Windows installations remains a separate release qualification step.
