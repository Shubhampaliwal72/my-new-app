# Discovered devices but failed delivery — 2026-11-01

## Observed evidence

The local installed app's database contained three recent outgoing failures for
the discovered peer. Each recorded this error:

> encrypted connection failed; check that both PCs are running the updated Lymora: This device is blocked or its saved key changed. Review Privacy settings.

The matching saved contact was **not revoked**, and the failed messages retained
its original `targetDeviceId`. The local launch log showed the secure backend
starting and receiving that peer's discovery traffic. Build 011 records commit
`278644a`, so its source contains the previous reset/retry behavior.

This establishes saved-key verification as the recorded delivery failure on
this PC. Discovery is separate from that verification. It does not establish
why the remote key differed: reinstalling with deleted application data, a
different instance or another device at the same address can all require
investigation. The other PC's current public TLS identity could not be read
because its connection timed out. No second-PC data or successful physical-PC
delivery is claimed. No private message bodies or private device seeds were
needed, and the installed user's data was not modified during the investigation.

## Corrected behavior

There were two recovery defects in addition to the legitimate saved-key check:
explicit Retry still required a failed message's old `targetDeviceId` after the
user reset that saved key, and storage refused to persist a replacement binding.
This prevented Retry from completing even after an intentional reset.

The backend now distinguishes `DEVICE_KEY_CHANGED` from `DEVICE_BLOCKED` and
persists the code alongside the error. Failed-message HTTP responses and socket
events preserve it. Ordinary status updates cannot change a recipient. A failed
outgoing message may use a new recipient key only in the explicit Retry path,
after the old saved contact was reset (revoked and its conversation released).
The Retry transition persists that validated binding, clears the old error and
keeps the original message ID. Background retries continue checking the old key.

The renderer shows a visible **Reconnect device** action for the current code
and the older persisted combined error text. It reuses the existing privacy
dialog, selects the affected contact and opens its reset confirmation. Opening
the dialog changes nothing. Confirmation keeps history, leaves the old key
blocked and returns to the chat with an instruction to choose Retry. It does
not automatically resend anything. Key failures no longer cause the HTTP send
path to mark a discovered device offline. Normal first connections remain
automatic and encrypted, without an approval workflow.

## Changed code

- `internal/domain/security.go`, `message.go`: typed failure code extraction and
  optional failed-message metadata.
- `internal/security/tls.go`, `automatic.go`, `manager.go`: separate key/block
  failures and an explicit reset-aware retry binding; TLS and normal binding
  checks remain enabled.
- `internal/messaging/accept.go`, `internal/transport/send.go`,
  `internal/storage/messages.go`, `internal/httpapi/messages.go`: carry the code
  through delivery and HTTP, and persist only the validated retry transition.
- Renderer message types/guards/merging, `useMessageActions.ts`,
  `MessageBubble.tsx`, messaging styles and `security/connectionIssue.ts`: retain
  failure metadata, display recovery and avoid an incorrect offline transition.
- `SecurityCenter.tsx`: targeted reuse of the existing reset controls, with
  separate blocked/already-reset explanations and explicit Retry guidance.
- Go composition fixtures and `key_recovery_test.go`, frontend security tests
  and Electron fixtures/smoke checks: reproduce and verify recovery without
  touching actual installed user data.

## Verification

- `go test ./... -count=1`: PASS for every package, including encryption,
  blocking, history, groups, typing, receipts and file transfer checks.
- `TestReinstalledDeviceReconnectAndExplicitRetryDeliverBothWays`: PASS. Two
  composed backends first deliver successfully; a fresh identity then takes
  the same listening port. Delivery fails with `DEVICE_KEY_CHANGED`. Retry alone
  cannot bypass that. A reset sends nothing automatically; explicit Retry then
  delivers once, and reverse-direction delivery also succeeds. Old history and
  its original recipient binding remain intact.
- `npm.cmd run test:frontend`: PASS, 67 tests.
- `npm.cmd run lint` and `npm.cmd run typecheck:frontend-tests`: PASS.
- Full source-renderer `test:electron-renderer`: PASS, 273 checks, zero errors.
- Final focused renderer recovery run using `LYMORA_SECURITY_RECOVERY_ONLY=1`:
  PASS, 24 checks, zero errors; final security component tests: PASS, 5 tests.
  The focused mode reuses the same production renderer and fixture rather than
  repeating unrelated UI tests. Light/dark reconnect screenshots were inspected.
- `git diff --check`: PASS.

Ignored evidence: `.codex-backup/frontend-smoke/key-recovery-full-result.json`,
the focused `result.json`, and `key-reconnect-dark.png`/`key-reconnect-light.png`.
These renderer fixtures do not prove production notification/tray behavior or
delivery between two physical PCs. No installer was built. To use these changes,
rebuild and install on both PCs, then confirm **Reconnect device** and choose
**Retry** for a failed conversation only after checking the other device with
its owner. Never delete trust files or disable key checks to make it connect.
