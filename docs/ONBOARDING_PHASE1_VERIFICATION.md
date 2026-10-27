# Phase 1 verification — 2026-10-27

Implementation and every modified file are explained in [ONBOARDING_PHASE1.md](ONBOARDING_PHASE1.md). The separate [Phase 2 proposal](SECURITY_PHASE2_PROPOSAL.md) is not implemented. No commit, release, trust-store migration, address-based approval, or encryption protocol change was performed.

## Passed checks

| Command/check | Final result |
| --- | --- |
| `go test ./...` from `backend-go` | All packages passed, including integration and architecture tests |
| New Go local-access tests | Unauthorized REST/WS requests denied; hostile hosts/origins denied even with a token; permitted origins/native requests require the correct token; preflight grants no data access; old launch token rejected |
| `npm run lint` | Frontend TypeScript passed |
| `npm run typecheck:frontend-tests` | Passed |
| `npm run test:frontend` | 42 tests passed, including new onboarding/migration cases |
| `npm run test:desktop` | Electron compilation and 13 tests passed: setup, migration, local preferences, startup failure/retry, proxy validation, existing notifications and transport/event-loop checks |
| `npm run test:electron-renderer` | 85 checks passed in Electron 32.3.3 with the real compiled renderer/preload and local fixtures |
| `npm run test:local-access` | 8 native boundary checks passed with real Chromium fetch, multipart upload, and both WebSocket paths using the production injection helper |
| `npm run build:desktop -- --skip-install` | Real Windows NSIS build succeeded as version 1.0.0, Build 002 |
| `npm run test:build` | All 40 archived artifact hashes, packaged version helper/preload IPC, and bundled notification WebSocket dependency passed |
| Current source hashes versus Build 002 | Both backend and frontend manifest hashes match the current working tree |
| Visual review | Captured first-step screenshots inspected in both light and dark themes |
| `git diff --check` | Passed |

The renderer regression covers all three steps, no messaging before completion, optional choice defaults, saved team/avatar/startup/folder values, completion surviving reload, profile/name editing, notification settings toggles, direct send/delivery/retry/clear, typing, attachment upload/delivery, group creation/member lists/message delivery, light/dark mode, keyboard focus/tooltips, reduced motion, resize, and subscription cleanup. Its fixtures do not launch real LAN discovery or exercise production tray notifications.

The native local-access test uses the production header-injection and IPC-ownership helpers with an isolated loopback server and hidden Chromium windows. It verifies that consented packaged-file-origin clients can authenticate without exposing a token to renderer JavaScript, while a different window or navigated page cannot receive it. Go middleware tests independently verify the production HTTP authorization policy, and the Go listener test verifies a real authorized loopback request. These tests do not claim an external penetration test.

## Earlier failures, corrected

- Initial TypeScript checks found an unused variable after removing duplicate settings controls and a version type that excluded legacy version 1. Both were corrected; final lint/typechecks pass.
- A new Go test initially used the newer built-in `min`, incompatible with this repository's declared Go 1.19 language version. The test naming was changed; the toolchain declaration was preserved and all packages pass.
- Chromium initially could not launch renderer/GPU subprocesses inside the execution sandbox. The renderer/native checks were run outside that sandbox with isolated test data. Production sandbox, context isolation, and web security remain **enabled**.
- The native WebSocket fixture initially echoed a binary Buffer, yielding a Blob where the test expected text. The fixture now echoes text; both production credential-injection WebSocket checks pass. No LAN wire-protocol change was made for this fixture issue.

There are **no unresolved failures among the final checks above**. Earlier and final outputs remain in ignored `.codex-backup/phase1-*.txt`, renderer results/screenshots in `.codex-backup/frontend-smoke/`, and native boundary results in `.codex-backup/phase1-native/`.

## Produced artifact

```text
electron/dist-installer/development/1.0.0/build-002/
  Lymora LAN-Setup-1.0.0-build.002-x64.exe
  win-unpacked/
  build-info.json
  SHA256SUMS.txt
```

Build 001 is preserved. Public version is still 1.0.0, the successful-build ledger is 2, and no public-release changelog entry was generated. Existing locked dependencies were used; no packages were added. Go verification used a workspace cache to avoid restricted access to the ordinary user cache. No installer was installed and no actual Windows startup entry was toggled by verification.

## Remaining risks and manual validation

1. **LAN security is intentionally unchanged.** Discovered peers remain unauthenticated and existing LAN messages/files are not encrypted. Unknown-peer traffic is still accepted according to the existing protocol. Nothing has been silently marked approved or paired. Use a network you trust until a separately approved Phase 2 exists.
2. **Data at rest is not newly encrypted.** Local preference access checks and local API credentials do not provide disk encryption. Endpoint compromise, administrators, or malicious processes with the same user privileges remain outside this boundary; child environment/memory credentials are not a defense against that threat.
3. **OS effects need installed-app testing.** Startup capability and failure/retry were verified through controlled effects and API readback code, not by changing this machine's real login registration. Native folder selection/save dialogs, cancelled saves, protected folders, restart/login behavior, and external Windows notification/startup policies need manual validation after installation.
4. **No fresh physical two-PC run was performed.** Go loopback integration covers discovery/message/file/group behavior, and UI regressions pass, but actual Wi-Fi/hotspot changes, real tray-to-toast delivery, sleep/resume, and full offline operation on both installed PCs still need a LAN run. Native notification delivery can be suppressed by OS policy.
5. **Backend ownership is stricter.** An independently running older backend now causes an actionable port conflict instead of silent reuse/process termination. Stop that instance before starting the new installed app. Direct development clients must use the protected proxy or send the explicitly supplied Bearer token.
6. **macOS/Linux and signing are not validated here.** This is a Windows build. No signing certificate was configured; existing unsigned packaging behavior was retained. Installed upgrades, userdata retention, cross-platform startup/storage behavior, and certificate-based signing were not exercised.
7. **Drafts save at navigation boundaries.** Continuing/backtracking saves progress; unfinished edits on a step can be lost if the process exits before that save. This avoids writing every keystroke or starting services during setup.
8. **Folder selection is an export preference.** Incoming attachments continue to be cached in the existing app data store before the user exports them. Choosing another folder does not relocate history/attachment storage or automatically open files.

The pairing/encryption proposal has its own approval, threat-model, protocol-selection, and validation gates. Phase 1 completion is not permission to begin Phase 2.
