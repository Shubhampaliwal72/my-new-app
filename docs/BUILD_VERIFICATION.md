# Build/versioning verification — 2026-10-27

Implementation branch: `dev`. Public application version remains `1.0.0`. No actual release, Git commit/tag/push, or installation was performed.

| Verification | Result |
| --- | --- |
| `npm run test:versioning` | 18 passed: explicit bumps, metadata drift, successful allocation/archive preservation, simulated pipeline failures, release-only changelog changes, preview, locks, rollback/recovery, collision/concurrent-edit protection, safe paths, signing-aware binary comparison, preserved builder configuration |
| `npm run test:frontend` | 40 passed, including About rendering and packaged/unpackaged metadata validation |
| `npm run lint` | Passed |
| `npm run typecheck:frontend-tests` | Passed |
| Electron TypeScript `tsc --project electron/tsconfig.json --noEmit` | Passed |
| Existing notification/setup/transport Electron tests plus packaged dependency test | 10 passed |
| Real `npm run build:desktop -- --skip-install` | Passed; NSIS development installer archived as Build 001 |
| `npm run test:build` | Passed: all 40 archived artifact hashes, real packaged version helper, real packaged preload IPC, and bundled `ws` runtime |
| Explicit patch-release dry run | Proposed `1.0.1 / Build 002`; did not allocate it or change version/changelog files |
| `git diff --check` and syntax checks for build modules/config | Passed |

The existing dependencies were used for the real build (`--skip-install`). No dependency versions were changed. Go's normal user-cache path was denied by this environment, so verification set `GOCACHE` to the workspace's `.build/cache/go`. Ordinary environments can keep their standard Go cache.

The first unsuccessful compile and a subsequent rejected version-resource check did not allocate a number: the first successfully verified package is still **001**. The resource check exposed a real builder distinction and was corrected: the NSIS installer uses three-part ProductVersion, while the application executable uses the four-part build version. No version number was changed to work around it.

Actual successful artifact:

```text
electron/dist-installer/development/1.0.0/build-001/
  Lymora LAN-Setup-1.0.0-build.001-x64.exe
  win-unpacked/Lymora LAN.exe
  build-info.json
  SHA256SUMS.txt
```

Verified native Windows version resources:

| File | FileVersion | ProductVersion |
| --- | --- | --- |
| NSIS installer | `1.0.0.1` | `1.0.0` |
| Application executable | `1.0.0.1` | `1.0.0.1` |

Actual packaged About/preload result:

```json
{
  "version": "1.0.0",
  "buildNumber": 1,
  "buildLabel": "001",
  "channel": "development"
}
```

After verification, `.build/state.json` records 1, the next candidate is 002, all package versions remain 1.0.0, and `CHANGELOG.md` does not exist. Transaction tests exercised patch/minor/major releases and failed-release rollback in isolated temporary fixtures, without releasing this application.

One preexisting event-loop timing assertion exceeded its 100 ms threshold while NSIS packaging and tests competed for CPU (203 ms). The unchanged test passed when rerun without packaging contention; its initial output remains in `.codex-backup/electron-versioning-regression.txt`. This is not a new event-loop performance guarantee.

Limits: no real signing certificate was configured, so the build used the existing unsigned behavior; actual certificate-based signing was not exercised. NSIS installation/reinstallation/upgrades and user-data retention were not tested against an installed application. macOS/Linux packaging remains unverified on this Windows host. The native preload check uses a hidden verification window without starting backend messaging or changing first-run permissions.
