# Step 1: build and collect two-PC diagnostics

Step 1 is instrumentation/characterization only. The LAN latency and visible Windows notifications are NOT VERIFIED. Do not start Step 2 until both PCs' Copy diagnostics payloads have been supplied and the user approves proceeding.

## Build on Windows

Use Node.js 22.14 or later, npm, Go 1.19 or later, and the existing Electron dependencies. The checked-in frontend currently resolves to Vite 8, which requires a suitably recent Node runtime. Run from `D:\my-projects\my-new-app` on branch `dev`.

```powershell
npm.cmd --prefix frontend install
npm.cmd --prefix electron ci
node scripts/verify-step1.cjs
.\build-exe.bat
```

`verify-step1.cjs` runs the real Go build/test, frontend TypeScript check/build, Electron TypeScript compilation, composer-state checks, then stages the current Windows backend and checks the packaging inputs. Go tests repeat three times; this does not certify physical-PC behavior. A local burst observed 90/101 messages in memory at five seconds after all ACKs; see CURRENT_STATE and step1-observed-burst-gap.txt. No delivery/durability correction is included in Step 1. Exact output and exit codes are written to `docs/STEP1_VERIFICATION.md` and `docs/step1-*.txt`. The composer test contains simulated UI logic; its runtime does not measure the mounted React composer.

`build-exe.bat` builds the sole frontend in `frontend/`, freshly compiles **the whole Go package using `go build ... .`**, stages it and produces the NSIS installer. Do not compile only main.go now: diagnostics.go and the embedded config are part of the same backend package. Do not reuse an older precompiled executable. Packaging rejects mismatched/missing source and binary manifests.

Expected installer for the current placeholder name/version: `electron\dist-installer\Lymora LAN-Setup-1.0.0.exe`. The source name is `backend-go/app-config.json`; changing its name field updates the renderer label, backend health/log name, Electron tray/logging and installer product/shortcut names on the next full build. App ID and package IDs stay stable to preserve identity. `electron\dist-installer\win-unpacked\` is an alternative; keep the whole directory together. Actual installer build/install/launch is NOT VERIFIED in this session; component build output is in the verification report.

To run development without packaging, first build the backend, then start it in its own terminal (this will use real LAN discovery):

```powershell
npm.cmd run build:backend
cd backend-go
.\messenger-backend.exe
```

In separate terminals at the repository root:

```powershell
npm.cmd --prefix frontend run dev
```

```powershell
npm.cmd --prefix electron run dev
```

There is no automatic detached Go process from the removed root Vite entrypoint. Electron can also launch the backend itself; starting one explicitly is useful for seeing its console. A manually started/reused backend's stdout cannot be retroactively captured by Electron. For the packaged launch.log test, fully quit the app using its tray menu and close any manually started backend before opening the installed app.

## On both physical PCs

1. Build once and install the same new installer on both PCs. Fully quit older copies first. Keep both on the same LAN as usual. Do not clear messengerdb.json; real history/outbox should remain.
2. Open Diagnostics and check the new **Message and typing timings · last 20** panel. Before sending, press **Copy diagnostics** on each PC and save the JSON as `PC-A-before.json` and `PC-B-before.json`.
3. Send one uniquely identifiable short message A -> B and one B -> A. Type continuously, stop, send and switch chats as in normal use. Copy diagnostics from each PC promptly after a delay, a missing typing indicator or any other symptom. Last-20 histories are bounded; long typing sessions can replace earlier rows.
4. Leave both apps idle for at least 30 seconds, then send another message each way. This tests reuse after idle without changing existing heartbeat/ACK logic.
5. Hide/minimize the receiver and send a message. Copy its diagnostics after restoring it. Repeat with the receiver hidden longer than its tray memory-reclaim delay (60 seconds by default), so the renderer is destroyed. Main's notification observation and backend/outbox must then work without the renderer. Record whether a visible Windows toast actually appeared; `notification_shown` only reports Electron's show event.
6. Optionally reproduce the usual disconnect/reconnect or sleep/resume case. Do not use process-termination commands or change firewall/network settings just for a successful result. We need the original symptom captured.
7. Send both PCs' copied JSON and the relevant portions of `%APPDATA%\Lymora LAN\launch.log`, plus the action/direction and whether the receiving window was focused, hidden or destroyed. If clipboard access fails, the panel shows the error; diagnostics can also be retrieved with `Invoke-RestMethod http://127.0.0.1:8085/api/diagnostics | ConvertTo-Json -Depth 30` and Electron main status through the app's copy action.

The Go source currently binds HTTP on all interfaces and does not implement an 8080 fallback. Both Electron connections expect 8085. This is documented behavior for the measurement build. A failed main WebSocket constructor or port mismatch should appear under `electron.webSocket`; Step 1 does not silently replace that transport.

## Reading the copied JSON

- Match `eventId`/`diagnosticId` across the two PCs. Typing has UDP and TCP copies. Each local trace has elapsed/phase durations, address attempts, connection age/reuse, retry count and errors.
- `backend_accepted`, dispatcher admission/dequeue, connection lock wait/acquired, dial/reuse, written and ACK phases describe the sender. An unfinished wait is evidence to retain, not a zero reading.
- Receiver read/parse/ACK, stored_in_memory, disk_flushed, hub/client queue and websocket_written describe separate stages. `read` wait includes idle time, so do not interpret it as wire latency.
- `clientObservations` include renderer receipt/HTTP round trip and Electron main receipt/notification stages. The copy also includes main WS constructor/state/error even if no notification event occurred.
- Do not subtract timestamps or elapsed origins between PCs/processes. Exact one-way transit is NOT VERIFIED. Do not interpret an accepted nonempty ACK as proof that the message was durably stored or displayed; those stages are recorded separately.
