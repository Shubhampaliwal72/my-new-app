# Manual desktop verification gates

Automated results and scope are in [feature-progress.md](feature-progress.md). This document is a plan, not a claim that physical-PC tests passed. Do not test corruption against installed user data.

## F37 recovery pilot

Use an isolated development/test profile with copied fixtures and no real identity/history. Build the complete matching Electron/Go application; do not replace a production executable during testing.

1. Start with no history; enter normal setup, send a fixture message, close through the tray, reopen and confirm the message survives.
2. With the test app closed, preserve its folder, then use an intentionally truncated test history. Reopen: recovery guidance appears, no messaging becomes ready, and the fixture file hash stays identical after close/retry.
3. Repeat with schema 99 and future-only data. Confirm compatible-version guidance and unchanged bytes.
4. Hold the test history exclusively in another fixture process. Confirm access-error guidance; release the handle and reopen successfully without data reset.
5. Follow [history-recovery.md](history-recovery.md) with a known-good compatible **fixture** backup. Confirm messages, groups, local edits/deletions, schedules and attachment references; preserved damaged bytes remain available.
6. Confirm keyboard access/readability of the existing startup error display. A packaged error-screen usability check remains manual; automated checks verify the Go startup and Electron message parser.

## Separate release/security gates

On two isolated Windows PCs verify offline direct/group text, files, receipts, retries, discovery/manual IP, restart, block/reconnect, tray and OS notifications. Check matching and mixed versions, port/firewall failure and sleep/network changes. Use test-only data and compare original/preserved files before any restoration. No installed profile migration, mandatory pairing change, installer release or new security claim is authorized by this test plan.
