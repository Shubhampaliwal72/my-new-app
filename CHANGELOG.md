# Changelog

## [1.0.2] - 2026-11-24

### Added
- A guarded Windows release workflow that stages signed, checksum-verified releases as GitHub drafts before publication.
- A verified website release-sync workflow that opens a manifest-only pull request for a published desktop release.

### Improved
- Windows release builds now fail closed unless Authenticode signing is configured and the produced installer validates against the expected publisher.
- Release metadata and checksum verification now cover the exact updater bundle and release notes.

### Installation notes
- Windows x64. This release is intended to upgrade v1.0.1 without changing existing profile or LAN messaging behavior.
- Installer signing, release assets, and website manifest must be verified before publication.

## [1.0.1] - 2026-11-09

### Added
- Windows update checking after startup and from Settings > About, using the public GitHub release feed.
- An Update available header indicator, explicit download with progress, and user-confirmed Restart and install.
- Optional Windows update notifications, subject to the user's notification preference and Windows settings.

### Improved
- A short Lymora LAN description for the installed application's Task Manager entry, preserving application identity and existing data locations.
- Real update metadata and ASCII release artifact names for GitHub distribution.
- This release also includes the group-management and uninstall cache-cleanup changes that were not present in the previously published build 013.

### Installation notes
- Windows x64 only. Install this version manually if you currently use build 013; that older build has no update checker.
- Future updates use the application version, not just its build number. Checking/downloading needs internet; LAN messaging does not.
- Updates never download or install silently. Finish sending messages and files before choosing Restart and install.
- The installer is unsigned. Windows may display an unknown-publisher or SmartScreen prompt. Verify the published checksum.
