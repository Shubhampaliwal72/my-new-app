# F21 — Long-lived offline send queue

**Status: implemented at the automated source/fixture boundary.** This does not certify physical LAN or packaged-client rollout. The queue retains existing content and pairing bindings; no message is silently retargeted.

## Behavior

- Ordinary direct and group messages stay eligible for automatic retry for 24 hours while the application is running.
- Non-resumable file messages use a seven-day retry window.
- Expiry changes pending delivery to `FAILED` with retry guidance; it does not delete message history or file content. The existing explicit Retry action remains available and starts a new bounded window after the established pairing/member checks.
- Resumable transfers (`TransferID` present) use their durable transfer lifecycle and are excluded from ordinary outbox expiry, including group transfers.
- Short-lived clear/control delivery continues using the existing 30-second `OutboxExpiryMS` policy.
- Group outbox scanning and the group worker now apply the same content-specific expiry, including files embedded in group messages.
- No new protocol, history schema, runtime dependency, or UI state was added. Existing S03/S07 identity/generation checks remain responsible for what a retry may target.

## Verification

Verification on 2026-11-21:

- `go test ./... -count=1 -timeout=240s` — PASS across all Go packages, including the new direct/group retry-window and resumable-transfer expiry regressions.
- `go vet ./...` — PASS.
- `go build ./...` — PASS.
- `git diff --check` — PASS after documentation updates.
- Frontend checks were not run because this change is confined to Go backend/configuration code and documentation.

## Remaining limits

No two-PC offline/reconnect run, packaged mixed-version test, race-detector qualification, or independent security review was performed. Automatic retry requires the application to be running and the original peer/group binding to remain valid. After expiry, users can still retry explicitly; the retry is subject to existing security checks and is not guaranteed to deliver.
