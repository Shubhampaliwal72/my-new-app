# Building and releasing Lymora LAN

The public version remains **1.0.0**. All three existing package files and previous installers already used it, so this system does not reset installed users to 0.1.0.

## Everyday commands

Run these from the repository root with Node.js 22.14+ and Go installed:

```powershell
.\build-exe.bat
# Equivalent, with no pause at completion:
npm run build:desktop
```

Both commands install the locked frontend/Electron dependencies using `npm ci`, generate the existing icons, typecheck/build the frontend, build and stage Go, compile Electron, check source/binary hashes, package the NSIS installer, verify the packaged metadata and Windows version resources, and archive the result. Publishing is disabled. The batch file forwards additional arguments and preserves the command's exit code.

For an explicitly unsigned Windows LAN test installer, use `npm run build:desktop -- --testing`. This creates a separate `testing` archive, removes any generated `latest.yml`, marks the installer filename and About channel as testing, verifies that the setup and app executables are unsigned, and keeps SHA-256 checksums. It cannot be combined with stable release options; see [UNSIGNED_TESTING_RELEASE.md](UNSIGNED_TESTING_RELEASE.md). Stable tagged releases still require signing and use the separate signed-release workflow.

If dependencies are already installed from the current lockfiles:

```powershell
npm run build:desktop -- --skip-install
```

`--skip-install` skips only dependency installation. It still recompiles, packages, and validates the application. Use the normal command after dependency changes.

Other commands:

| Command | Behavior |
| --- | --- |
| `npm run dist:win` | Alias for a numbered NSIS development build |
| `npm run package:dist` | Same numbered NSIS workflow |
| `npm --prefix electron run dist` or `dist:win` | Same workflow; cannot bypass numbering |
| `npm --prefix electron run dist:portable` | Numbered Windows portable artifact |
| `npm --prefix electron run dist:dir` | Numbered unpacked Windows app, without an installer |
| `npm --prefix electron run dist:mac` | Existing DMG/ZIP targets through the same workflow; run on macOS |
| `npm --prefix electron run dist:linux` | Existing AppImage/DEB targets through the same workflow; run on Linux |
| `npm run build:desktop -- --dry-run` | Preview next version, number, and output without building/allocating |
| `npm run test:versioning` | Isolated version/allocation/release/recovery tests |
| `npm run test:build` | Verify the latest Windows archive's hashes, embedded version, real packaged preload IPC, and notification runtime dependency |
| `npm run clean:attempts` | Remove temporary attempt workspaces; preserve archives, ledger, and cache |
| `npm run clean` | Existing frontend/Electron compilation-output cleanup; archives remain |

All packaging aliases accept `--skip-install`. Direct `electron-builder` invocation without the workflow's build context fails deliberately, preventing accidental unnumbered overwrites. Lower-level `build`, `build:backend`, `stage:backend`, `build:electron`, and Electron `dev`/`start` commands remain available; compilation and running the application alone do not allocate build numbers.

Windows x64 is the locally verified installer target. macOS/Linux target definitions and commands are preserved; their native packaging, signing, and installation must be verified on those hosts. Their staged backend uses the corresponding OS/host architecture. This Windows workspace cannot validate those installers.

## Version versus build number

| Value | Example | Purpose |
| --- | --- | --- |
| Public Semantic Version | `1.0.0` | Application/package version; changes only through an explicit release |
| Successful build number | `1`, displayed `001` | Incrementing archive identifier, shared by development/release/packaging targets |
| Windows file version | `1.0.0.1` | Numeric four-component executable/installer metadata |
| About display | Version `1.0.0`, Build `001`, Development | Actual packaged application identity |

The first successful package is 001, followed by 002. Padding is at least three digits: 1000 stays 1000. Ordinary Vite/Electron development sessions show an unnumbered development build and consume no number.

The root `package.json` is the public-version authority. The workflow requires `frontend/package.json`, `electron/package.json`, and both lockfiles' top-level/root-package version fields to agree. It rejects drift instead of silently repairing it during a development build. A release updates those fields together without changing dependency versions.

Build numbers are separate from Semantic Versioning. Adding `+build.001` would not make a version newer according to SemVer, so this workflow uses explicit build metadata and filenames rather than relying on that suffix for upgrade ordering. Current Windows resource fields limit each version component and the build number to 65535. The workflow refuses overflow rather than wrapping/reusing a number.

## Where builds go

```text
electron/dist-installer/
  development/
    1.0.0/
      build-001/
        Lymora LAN-Setup-1.0.0-build.001-x64.exe
        win-unpacked/
        build-info.json
        SHA256SUMS.txt
        fix-firewall.bat
  release/
    1.0.1/
      build-002/
        Lymora LAN-Setup-1.0.1-build.002-x64.exe
        CHANGELOG.md
        ...
```

These are examples; a release uses the next available number. Portable filenames include `Portable` instead of `Setup`. Builder-produced sidecars are retained with their installer. Older files directly inside `dist-installer` are preserved as legacy outputs; they do not count as numbered builds.

`build-info.json` records the version, numeric/display build number, channel, platform/architecture, timestamp, Git commit, dirty-working-tree flag, attempt ID, artifact sizes/hashes, and any native framework symlinks. A dirty build includes the current working files, not just HEAD. `SHA256SUMS.txt` covers regular artifact files; the manifest/checksum file itself is not included recursively.

An existing destination is an error. The build never cleans the archive directory. Back up both this archive and `.build/state.json` if the historical sequence matters to you.

## Making an actual release

Create a UTF-8 notes file containing the real changes for that release, for example `release-notes.md`. Then preview:

```powershell
npm run release -- patch --notes-file release-notes.md --dry-run
```

When ready:

```powershell
npm run release -- patch --notes-file release-notes.md
npm run release -- minor --notes-file release-notes.md
npm run release -- major --notes-file release-notes.md
```

Choose **one** command, according to the intended change:

- Patch: `1.2.3` → `1.2.4`, compatible fixes.
- Minor: `1.2.3` → `1.3.0`, compatible new features.
- Major: `1.2.3` → `2.0.0`, breaking changes.

Preview validates notes/metadata and prints the candidate without consuming a number or editing package/changelog files. A real command builds the candidate using an isolated staging copy. Only after successful packaging/verification does it apply the synchronized package/lockfile versions and prepend a dated entry to `CHANGELOG.md`. The release archive includes that changelog. Empty notes and an existing entry for the candidate version are rejected.

Installing this workflow or making a development build does **not** create a changelog entry. The first successful actual release creates `CHANGELOG.md` if needed. No development builds are listed as public releases.

After a successful release, review the package/lockfile/changelog changes and commit them on `dev` when ready. These commands do not commit, tag, push, upload, or publish. Git release tagging and distribution remain explicit decisions.

## Failure, interruption, and concurrency

1. `.build/lock.json` gives one build/release/cleanup process exclusive access in this checkout. A live owner's lock blocks another invocation; a dead local owner can be recovered. A short `lock-recovery` guard serializes stale-lock checks.
2. Each attempt gets a UUID directory in `.build/attempts/`, containing a source snapshot, private packaging context, command log, and candidate output. Frontend/Electron dependencies are shared through local directory links after installation. Generated source/icon/build output stays in the snapshot.
3. Compiler, packaging, signing, or validation failure leaves the candidate unpublished. It neither advances the ledger nor applies the release's package/changelog changes. The next attempt reuses the number. Temporary attempt files remain for diagnosis.
4. Finalization journals the before/after release metadata, applies it, and renames the complete verified output directory into the archive. Once that archive is visible, it is a successful committed build; the ledger must retain its number.
5. If interrupted before publication, recovery restores prior metadata. If interrupted after publication, recovery completes metadata/ledger writes. Recovery happens before the next build or attempt cleanup. Concurrent edits to participating metadata are detected and preserved; the journal remains for manual inspection instead of overwriting your changes.

The journal covers recoverable process failures. It cannot guarantee survival of disk failure or arbitrary corruption. If a lock/journal is malformed, or a recovery guard remains after abrupt termination, inspect it and verify that no build is running before manually removing a stale lock/guard. Do not delete a pending transaction journal: it contains the recovery information.

The ledger can be reconstructed from valid numbered archive manifests if it is missing. Retaining only the ledger also prevents number reuse when old archives are moved away. Deleting **both** loses the history. This is a **per-checkout** sequence, not a distributed counter: separate PCs/CI runners need one shared build authority or preserved ledger/archive state to guarantee globally unique numbers. No network counter or automatic Git push is introduced.

`npm run clean:attempts` joins the same lock/recovery protocol and removes only the validated `.build/attempts` path. It cannot reset the counter or delete installer archives.

## Installer identity, signing, and upgrade behavior

The app ID remains `in.lymora.lan`; NSIS uses it to derive the installer identity. Product name, shortcut names, install-directory choice, icons, uninstall/firewall behavior, resources, compression, and ASAR packaging remain configured as before. A version bump is not a new application identity and does not rename user-data storage.

electron-builder 25.1.8 accepts `buildNumber` and `buildVersion`. The NSIS installer embeds the public version as ProductVersion and the explicit four-part value as FileVersion. The application executable embeds the four-part value in both PE version fields; `app.getVersion()` and packaged package metadata retain the three-part public version. This difference was verified against real output. We set the build values explicitly so ambient CI variables such as `BUILD_NUMBER` cannot unexpectedly change the package. The workflow verifies real installer/application Windows resources before publishing the archive.

Existing signing environment variables and `electron/electron-builder.env` are inherited. Relative `CSC_LINK`/`WIN_CSC_LINK` certificate paths resolve against the original Electron directory before staging. No certificate, password, publisher, signing option, or signing hook is invented or disabled. Local frontend production env files are copied into the private snapshot to preserve existing build configuration; their contents are not printed by the orchestration code. Dependency/hook output retains its existing logging behavior.

Development builds share the same public version. They can be manually installed for testing, but they are not newer public SemVer releases. Packaged Windows NSIS release builds use the existing `electron-updater` GitHub feed described in [UPDATES.md](UPDATES.md); build filenames/four-part metadata alone do not add updater support. Actual in-place upgrade, restart, shortcuts, and user-data retention must be exercised on a Windows test installation before distributing a release.

Primary references: [electron-builder configuration](https://www.electron.build/configuration/), [NSIS identity and installer options](https://www.electron.build/nsis/), [Semantic Versioning](https://semver.org/). Installed builder code was also checked for the exact version-resource behavior.

## NSIS custom-page build failure

If a build reports `Plugin not found, cannot call StdUtils::TestParameter`
while including `install-pages.nsh` or `uninstall-pages.nsh`, the custom page
functions were compiled before the plugin search directory was registered.
In electron-builder 25.1.8, the custom include and plugin directories are added
asynchronously, so their order can vary even with a valid cached `StdUtils.dll`.

Both page files now define their functions inside the framework's `customHeader`
macro. This hook runs after the generated header has registered all plugin
directories. Page registration, license choices, update checks and cleanup
behavior keep using the existing framework hooks. No cache deletion, dependency
upgrade or machine-specific plugin path is needed.

`npm run test:installer` compiles both the installer and uninstaller with the
plugin directory placed before **and** after the custom include, treating NSIS
warnings as errors. The after-include case reproduces the original failure on
the old scripts. Run `build-exe.bat` from the project root to build normally;
failed attempts still consume no build number.

Verified on Windows on 2026-10-31:

- `npm run test:installer`: all 3 tests passed, including 4 successful NSIS
  compilations covering both plugin orders for installation and uninstallation.
- `npm run test:versioning`: all 18 tests passed.
- Root `build-exe.bat` with normal dependency installation: exit 0. TypeScript,
  frontend, Go, packaging guards, NSIS and Windows version-resource checks passed.
- `npm run test:build`: all 40 archived artifact hashes, packaged About metadata,
  real preload IPC and the bundled WebSocket dependency passed verification.

Output: `electron/dist-installer/development/1.0.0/build-009/Lymora LAN-Setup-1.0.0-build.009-x64.exe`.
The successful-build ledger advanced from 8 to 9; builds 001–008 remain present.
Public package versions remain 1.0.0. The installer was generated and verified,
not installed on this PC. Existing npm dependency advisories remain separate
from this compiler-ordering repair.

## Changed files and why

| File | Responsibility |
| --- | --- |
| `build-exe.bat` | Small Windows wrapper; forwards arguments, prints real workflow output, preserves exit status |
| `package.json` | Public-version authority; adds build, release, cleanup, and verification commands; routes packaging aliases |
| `electron/package.json` | Routes each existing packaging target through the allocator; retains installer/icon/platform configuration |
| `scripts/versioning.cjs` | Validates synchronized stable SemVer; computes explicit bumps and release-only changelog/package changes |
| `scripts/build-state.cjs` | Safe paths, exclusive/stale locks, archive discovery, counter, durable writes, transaction/recovery |
| `scripts/build-desktop.cjs` | CLI validation, candidate selection, attempt identity, pipeline, final archive publication |
| `scripts/desktop-pipeline.cjs` | Snapshot/dependency setup, build/sign/package commands, packaged metadata/resource verification, checksums |
| `scripts/pe-content.cjs` | Allows legitimate Authenticode additions while checking that packaged backend code/resources match the compiled binary |
| `scripts/release.cjs` | Controlled patch/minor/major entry point requiring release notes |
| `scripts/clean-installer.cjs` | Replaces destructive archive cleanup with temporary-attempt cleanup |
| `scripts/build-backend.cjs` | Keeps Windows default; supports the existing macOS/Linux packaging targets with native backend names/architectures |
| `scripts/stage-backend.cjs` | Stages the binary named in the verified backend manifest |
| `electron/scripts/verify-packaging.cjs` | Keeps source/binary/icon guards; selects the target's backend filename |
| `electron/electron-builder.cjs` | Supplies per-attempt output, filenames, explicit version resources, embedded build metadata; preserves base installer settings |
| `shared/build-info.d.ts` | Shared version/build information contract without generating a source file per build |
| `shared/electron-api.d.ts` | Adds typed `getAppBuildInfo` capability |
| `electron/src/buildInfo.ts` | Reads and validates actual packaged metadata; identifies ordinary development sessions |
| `electron/src/main.ts` | Exposes build info only to the trusted application renderer |
| `electron/src/preload.ts` | Exposes the typed build-info IPC method |
| `frontend/src/features/settings/AboutSection.tsx` | Shows version/build/channel and honest loading/error/development states |
| `frontend/src/features/settings/SettingsDialog.tsx` | Adds the About settings tab |
| `frontend/src/features/settings/usePreferences.ts` | Includes About in the typed settings-tab state |
| `test/versioning.test.cjs` | Isolated allocation, release, collision, rollback, recovery, path, and builder-config coverage |
| `scripts/run-build-verification.cjs` | Starts a hidden Electron verification process with a bounded timeout |
| `electron/tests/build-version.cjs` | Checks a real archive's hashes and compiled About helper/preload IPC without starting LAN messaging |
| `electron/tests/packaged-dependencies.test.cjs` | Checks the latest numbered package instead of silently inspecting an obsolete unpacked build |
| `frontend/tests/about.test.ts` | Browser About rendering and packaged/unpackaged metadata validation |
| `.gitignore` | Excludes private build state/cache/snapshots and native staged binaries |
| `README.md` | Replaces obsolete destructive/hardcoded build instructions with the numbered workflow |
| `docs/BUILD_AND_RELEASE.md` | This guide: every command, changed file, metadata meaning, and operational limit |
| `docs/BUILD_VERIFICATION.md` | Actual verification results, produced artifact, version-resource evidence, and test limits |

The frontend package file and both lockfiles keep their current version during installation of this system. The release transaction updates them when a real release succeeds. `CHANGELOG.md` likewise appears only on that first release.
