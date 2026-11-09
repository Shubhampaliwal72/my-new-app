# Changelog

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
