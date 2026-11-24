# Unsigned Windows testing installer

This path is only for private LAN testing. It does not create a GitHub Release, tag, updater feed, website change, or public download. The signed stable-release workflow remains separate and continues to reject unsigned bundles.

## Build locally on Windows

From the repository root, run:

```powershell
npm ci --prefix frontend
npm ci --prefix electron
npm run build:desktop -- --testing
```

If both dependency folders are already installed from the current lockfiles, the build can use `npm run build:desktop -- --testing --skip-install`.

The output is archived under:

```text
electron\dist-installer\testing\<version>\build-<number>\
```

The installer name begins `Lymora-LAN-TESTING-Setup-`. The folder includes `TESTING-ONLY.txt`, `build-info.json`, and `SHA256SUMS.txt`; it does not include `latest.yml`. The build pipeline checks that the installer and packaged app executable have `NotSigned` Authenticode status. Stable builds still require a valid signature and pinned publisher.

## Build and download with GitHub Actions

1. Push the reviewed testing-mode code to the repository branch you want to test. Do not push a release tag for this purpose.
2. In `Shubhampaliwal72/my-new-app`, open **Actions → Build unsigned LAN testing installer → Run workflow**. Select the branch and run it.
3. Wait for the workflow to pass. It runs release-policy, versioning, installer, desktop, frontend, and Go tests, builds on Windows, verifies the unsigned testing bundle and checksums, then uploads one Actions artifact with seven-day retention.
4. Open the completed workflow run and download the `Lymora-UNSIGNED-LAN-TESTING-...` artifact. Extract it and verify `SHA256SUMS.txt` before installing.
5. Transfer the installer to the two PCs through your chosen private channel. Windows can show an unknown-publisher or SmartScreen warning because this build is unsigned. Install only on test machines you control.

The workflow has read-only repository permission and never calls `gh release`, the website release token, or the website sync workflow. It uploads an Actions artifact only. GitHub requires repository read access to download artifacts. Therefore, if this source repository is public, anyone with a GitHub account and repository read access can download the test artifact; this workflow does not make a public repository artifact confidential. Use the local build route or a private repository if access must be restricted.

## Important installation and update limits

The testing installer keeps Lymora's existing application identity and data location so the test exercises the real LAN application. Installing it over the same app on a PC can replace that installation while retaining its existing user profile. Back up important data first, or use disposable Windows test profiles/PCs. Do not use a testing build to replace the public stable release on a user's everyday PC.

Testing builds are labeled in the About screen and their installer filename. Automatic updates are enabled only for `release` channel builds; the testing build cannot consume the public updater feed. Its installer is unsigned, and it is not suitable for public or customer distribution.
