# Windows updater release verification — 9 November 2026

## Release

- Version: 1.0.1, build 014, release channel, Windows x64.
- Archive: electron/dist-installer/release/1.0.1/build-014.
- Installer: Lymora-LAN-Setup-1.0.1-build.014-x64.exe.
- Size: 76,178,031 bytes.
- SHA-256: 17b1864774a3bf884ab303ca88104af920267d3f14a0eb9b8cfc640afdbc6ce3.
- Public release: https://github.com/Shubhampaliwal72/lymora-website/releases/tag/v1.0.1.
- Built from the tested working tree before a source commit; the archive explicitly records dirty=true. No source commit or push was performed by this task.
- Authenticode status: NotSigned. No publisher certificate was invented or signature verification bypass added.

## Checks, in order

1. Frontend TypeScript and Electron compilation passed. The frontend test typecheck passed with the expanded shared IPC interface.
2. Frontend tests: 68 passed. Desktop tests: 28 passed, including five updater controller tests for serialized checks, explicit download/install, progress, notification deduplication, failure recovery and unsupported environments.
3. Versioning transaction tests passed. Installer tests: 3 passed, covering retained identity, opt-in removal, safe cache cleanup and compilation of the actual NSIS templates. Upgrade uninstall paths skip data-removal decisions.
4. The update-specific Electron renderer fixture passed in dark/light themes and at 800px width. It exercised real preload/IPC/UI, shared header/About state, progress and declined/accepted restart with only the installer execution adapter mocked.
5. The full existing Electron renderer regression passed against both the source production bundle and the exact frontend in the release archive: messaging, attachments, search, scheduling, dialogs, settings, themes, zoom/layouts, onboarding and one active replacement socket after reload.
6. The transactional release pipeline built 1.0.1 build 014. Packaging verified the backend, frontend, package/build version and real Windows version resources. FileDescription and ProductName are Lymora LAN; FileVersion is 1.0.1.14. Dependency presence was checked in app.asar, and the packaged updater was loaded successfully.
7. update-download-smoke.cjs used the updater from that exact app.asar and its production Electron HTTP executor. It downloaded the real installer through isolated loopback HTTP, verified its SHA-512 and size, rejected incorrect SHA-512 metadata, and ignored an older version. Checks alone did not download. Cache and user data were isolated; no installer ran.
8. The installer, blockmap, latest.yml and SHA256SUMS.txt were uploaded as a draft. GitHub's asset digests matched local archive hashes before publication. Published v1.0.1 on 2026-11-09T13:50:34Z.
9. update-feed-smoke.cjs read the real public GitHub feed with the packaged app-update.yml: an updater-enabled 1.0.0 probe saw 1.0.1 available; a 1.0.1 probe saw itself as current. Neither silently downloaded or installed.
10. The public installer was independently downloaded without authentication; complete byte count, SHA-256, SHA-512, checksum filename and public latest.yml metadata all matched.
11. npm run test:build verified all 43 archived artifact hashes and the real packaged preload's About data. The website manifest was then updated to this verified release; website lint, typecheck, build, static-export and eight-route download browser checks passed.

The existing renderer checks required two assertion fixes: byte-identical original theme marks may be deduplicated by Vite, and CSS hex spelling may be lowercase or shortened by minification. Original artwork and theme values were not changed to satisfy these tests.

## Limits

No in-place installer execution/restart, physical two-PC upgrade, Windows notification-banner visibility test, DNS change or website deployment was performed. Installer launch/confirmation was mocked in UI tests; its real download and integrity checks were exercised separately. No existing user chats, private files or Windows preferences were used by test fixtures. Build 013 requires one manual installation of 1.0.1 because that older binary has no updater. The header badge appears only when a newer app version exists.

Local machine evidence is in ignored .build/update-verification and .codex-backup/frontend-smoke. These include release integrity reports and the update UI captures; no binaries or test profiles are committed as source.
