# Security foundation verification — 2026-10-31

The source changes are on `dev`, uncommitted pending the user's decision. No release version was incremented, and no application/installer build was produced. Go test binaries and ignored native-test data are verification artifacts only.

Environment: Windows/amd64, Go 1.25.6; actual native Electron 32.3.3 / Node 20.18.1. The module now requires Go 1.25 or later. Checks below used source TypeScript with `--noEmit`, source-transpiled test helpers and a Vite source server; no packaged output was regenerated.

## Results

| Command/check | Result |
| --- | --- |
| `cd backend-go; go test ./...` | PASS, all packages. Includes existing contracts, discovery, outbox, groups, files, history, HTTP and WebSocket regression tests plus new security tests. |
| `go test ./internal/security ./cmd/messenger ./internal/architecture -count=3` | PASS, repeated security/production-composition checks and architecture constraints. |
| `go test ./internal/security ./cmd/messenger ./internal/storage -count=3` | PASS, repeated pairing, delivery, migration and persistence checks before the final key-replacement refinement. |
| `go vet ./...` | PASS. |
| `node frontend/node_modules/typescript/bin/tsc --project frontend/tsconfig.json --noEmit` | PASS. |
| `node electron/node_modules/typescript/bin/tsc --project electron/tsconfig.json --noEmit` | PASS. |
| `npm run typecheck:frontend-tests` | PASS. |
| `npm run test:frontend` | PASS, 64 tests, zero failures. |
| `node --test electron/tests/security.test.cjs electron/tests/backend-startup.test.cjs` | PASS, 9 identity/storage/readiness checks, including the cross-language identity vector and refusal of an outdated plaintext child or mismatched identity. |
| Existing Electron notifications/setup/phase1/step3a Node tests | PASS, 13 checks. These reuse the previously compiled unchanged helpers; new identity/readiness tests load their current source. |
| `node scripts/run-security-native.cjs` | PASS, two real Electron launches: Windows OS-backed encryption/decryption, no plaintext seed in saved files, stable public identity across graceful process restarts. |
| `node scripts/run-local-access-smoke.cjs` | PASS, 11 native access checks: consent, HTTP, multipart uploads, both WebSocket routes, dynamic endpoints, trusted IPC/main frame, other-window/navigated-page denial. Existing unchanged access helper is reused. |
| Source Vite server + `LYMORA_RENDERER_URL=http://127.0.0.1:3000 npm run test:electron-renderer` | PASS, 256 checks, zero renderer errors. Repeated after placing the pairing session first and collapsing the separate long-term device fingerprint. |
| `git diff --check` | PASS. |
| `go test -race ./internal/security` | **Unavailable**: the installed environment has `CGO_ENABLED=0` and no configured C compiler. No race-detector pass is claimed. |

New commands introduced are the standalone Node identity test and `node scripts/run-security-native.cjs`; normal build/release commands are unchanged. The native launcher uses a fresh ignored directory for each verification run, then launches Electron twice with that same isolated profile. It never opens the real user's chats or changes their actual device identity.

## What the security tests exercise

- Real full-fingerprint, nonce/role/key-bound mutual pairing through TLS and the protected local API; one-sided confirmation creates no usable trust.
- Forged/previous-transcript signatures, expired/cancelled pairing, request limits and oversized/unterminated frames.
- Self-signed Ed25519 mutual certificates, TLS 1.3 only, unpaired certificates, plaintext clients, legacy protocol and TLS 1.2 rejection.
- A raw loopback socket capture verifies that a known application secret is not written as plaintext while its TLS recipient receives the exact bytes. This is narrower than a physical-network packet capture.
- Sender/recipient identity binding, wrong actor, forged route hints, changed addresses with the same key and no name/IP-based key replacement.
- Stable outbound recipient bindings; legacy jobs remain unbound until explicit review, revoked schedules pause, and a message bound to an old key cannot move to a replacement key.
- Active-connection revocation, durable revocation after reload, corrupted trust state and mismatched/lost local identity.
- Explicit new-key pairing only after previous-key revocation; history-link confirmation and safe trust-store reload.
- Actual composed Go services deliver direct messages and streamed binary files in both directions, typing, read receipts, signed groups, group files and explicit group consent.
- Existing group migration retains old content and requires participant approval; a member cannot impersonate another actor.
- Equal message IDs in different device conversations, receipts, clears and local tombstones do not cross conversation namespaces.
- Electron and Go use the same deterministic public identity derivation vector. Production keys are random; the all-zero seed is confined to this interoperability test.
- Actual Windows safeStorage round-trips and process restart; mock-provider tests separately check unavailable/corrupt/missing/changed-key behavior.
- Real renderer controls require both fingerprint and history-link consent, show waiting for the other PC, support cancellation, share the settings entry, and remain contained/readable in both themes. Existing messaging, file review, emoji, groups, search, schedules, notifications, theme and accessibility flows remain covered by the renderer suite.

## Findings corrected during validation

The first composed secure-group test exposed an uninitialized group map on an empty installation; secure consent storage now initializes it. The typing test observed legitimate peer-status events before typing and now waits for the actual typing topic. Protocol golden files were intentionally advanced to version 3, and old onboarding wording assertions were changed to verify the implemented protection and disk-storage limitation.

The initial native harness called `app.exit()` before Chromium could persist OS-key-store metadata; the harness now uses normal `app.quit()` and verifies the entire isolated profile across two launches. Real application shutdown already uses the normal quit flow. Force-kill/power-loss recovery is not asserted by this test.

Initial sandbox-only Go invocation could not write the installed compiler cache; the authorized verification was rerun successfully using the normal cache. This was an environment failure, not a passing code check.

## Remaining deployment checks

No application test failures remain in the final runs. The race-detector check remains unavailable. Two physical Windows PCs, actual installer upgrades/uninstall data choices, hostile-router packet capture, forced-power-loss/long-transfer interruption, and independent review of the pairing/group/migration design were not performed. Renderer fixtures do not prove the production Electron main notification/tray path on two PCs; the Go and native storage checks cover different boundaries.

Before distributing this compatibility-changing release, update both PCs together, retain full local-data backups, compare the complete pairing fingerprint on both screens, test both directions and verify the intended LAN packet paths externally. These are verification limits, not extra automatic permissions or a new trust mechanism.
