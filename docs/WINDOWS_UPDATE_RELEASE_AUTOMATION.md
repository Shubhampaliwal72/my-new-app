# Windows update release automation

This document describes the implemented release pipeline for the existing Electron `electron-updater` flow. It does not change plans, pricing, LAN operation, or licensing policy. The current public release and website manifest remain unchanged until a newer build is successfully verified and manually published.

## Existing update behavior retained

Packaged Windows release builds check the public GitHub Releases feed after startup, periodically, and from Settings. Users choose when to download and when to restart. `electron-updater` validates downloaded bytes against the feed SHA-512; the application stops its Go backend before asking the installer to restart. Update checks need internet, but messaging remains local. Release notes are now included in the update panel when the feed supplies them.

## Release preparation

1. Update all authoritative package and lockfile versions together; add the matching `CHANGELOG.md` entry and `docs/releases/<version>.md`, including a `Known issues` section (write `None` only after reviewing). Never reuse a published version.
2. Run `npm run test:release-policy`, `npm run test:versioning`, `npm run test:installer`, `npm run test:desktop`, the frontend checks, and Go tests. Build and qualify on Windows before creating a stable tag.
3. Configure repository secrets `LYMORA_WINDOWS_PFX_BASE64`, `LYMORA_WINDOWS_PFX_PASSWORD`, `LYMORA_WINDOWS_PUBLISHER_NAME`, and `LYMORA_WEBSITE_RELEASE_TOKEN`. The publisher value must exactly match the Authenticode subject returned by Windows. The website token needs release-write access only to `Shubhampaliwal72/lymora-website`.
4. Create and push `v<version>` only after the version commit is on `main`. `Stage signed Windows release` rejects a tag that is behind the latest public stable release, mismatches version sources, lacks notes, or lacks the signing certificate. It builds Windows x64, verifies both the installed app executable and setup EXE signatures, checks the `latest.yml` size/SHA-512, and writes SHA-256 values for the distributed assets.
5. The workflow creates a **draft** release with the installer, blockmap, `latest.yml`, `SHA256SUMS.txt`, release notes, and build metadata. A draft is not a public release and is not offered by the updater.
6. Review the draft and checksums. Run `Approve and publish Windows release`, enter the tag and `PUBLISH`, and approve the protected `lymora-production-release` environment. Configure required reviewers on that GitHub environment before using it. The job re-downloads and verifies the draft before publishing; it never deletes the previous stable release.
7. Publishing dispatches the website workflow. It validates the published assets and opens a PR limited to `src/lib/releases/windows.json`. Review and merge that PR; the existing Cloudflare Pages Git integration can deploy the website through its normal process.

## Recovery and boundaries

Do not publish a draft with a failed build or missing signature. Correct the code/certificate, use a new version, and stage again. The workflow does not edit installed profiles, run the installer on user devices, or claim that physical multi-PC upgrade qualification has occurred. Keep the previous GitHub Release and its assets available. A website manifest PR can be closed without affecting the previously deployed website or older release assets.

The pipeline requires a code-signing certificate; no private signing key belongs in the app or website. The current 1.0.1 release is unsigned and remains the current public release until a separate, fully tested release is approved and published.
