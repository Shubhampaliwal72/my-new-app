> Historical Step 3A evidence. The installer at the same filename has since been rebuilt with the [peer/typing repair](PEER_TYPING_FIX.md). Use that report for the current installer hash. The measurements and hashes below describe the original checkpoint.

# Step 3A checkpoint

**MEASURED: Step 3A implemented on dev. STOP before 3B/3C.** The baseline is tag step2-done at 66c3223e609d9f5467e41065682c6d360f768d04. Runtime source is committed through 119ead2; later documentation/test-only commits do not change the packaged runtime. The main branch was not changed and nothing was pushed. The user explicitly authorized Step 3 without two-PC diagnostics.

The two physical PCs' diagnostic JSONs, launch logs and direction/window-state notes were not available for this work. There is no verified root cause for those machines' message delay, typing delay, one-way discovery or missing notifications, and no physical-PC JSON evidence to quote. The table establishes concrete local defects and their repair, not causation on the LAN. ESTIMATED: no estimated performance numbers are substituted for missing measurements.

## Defects and proof

| Defect | Reproduced | Regression / evidence | Fix commit / status |
| --- | --- | --- | --- |
| a: heartbeat second miss re-enters connection lock | Y | Test3AHeartbeatSecondFailureReleasesConnection; [red](step3a-evidence/01-locks-before.txt), [green](step3a-evidence/01-locks-after.txt) | 503833e; removal happens after unlock |
| b: message Store.Mu spans eviction | Y | Test3APruneReleasesStoreBeforeSocketCleanup; same red/green; Test3APeerRegistryIndependentOfMessageLock [red](step3a-evidence/02-registry-before.txt), [green](step3a-evidence/02-registry-after.txt) | 503833e / 275e731; independent registry/profile locks, detach/close outside registry and pool locks |
| c: unread typing ACK / arbitrary line accepted as delivery | Y | Test3AAcknowledgementRejectsWrongTypeOrID, Test3ATypingReceiverDoesNotSendACK; [red](step3a-evidence/03-delivery-before.txt), [green](step3a-evidence/06-protocol-after.txt); busy-lock [red](step3a-evidence/12-bounds-before.txt), [green](step3a-evidence/12-bounds-after.txt) | a64db9c; v2 ACK type/ID/version/status validation; TCP-only typing, no ACK or message lock wait |
| d: adopted retry socket closed by defer | Y | Test3ARetryAdoptionKeepsSocketOpen; [red](step3a-evidence/01-locks-before.txt), [green](step3a-evidence/01-locks-after.txt) | 503833e; close ownership transfers on adoption |
| e: blocking HTTP, unbounded result, nil response dereference | Y | Test3AHTTPAcceptanceDoesNotWaitForACK, Test3AInvalidSendDoesNotDereferenceNil; [red](step3a-evidence/07-queue-before.txt), [green](step3a-evidence/07-queue-after.txt); Test3ADispatcherResultHasDeadline [red](step3a-evidence/12-bounds-before.txt), [green](step3a-evidence/12-bounds-after.txt) | e751001; immediate SENDING acceptance, owned response, validation errors, four-second legacy result timeout |
| f: ACK precedes memory insertion | Y | Test3AReceiverStoresBeforeACK; [red](step3a-evidence/03-delivery-before.txt), [green](step3a-evidence/06-protocol-after.txt); [101-message check](step3a-evidence/12-burst.txt) | a64db9c; ID dedup/memory before ACK; events/persistence after ACK |
| g: outbox network scan lock / dispatcher bypass / peer interference | Y | Test3AOutboxScanNeverWaitsForNetwork, Test3APeerLaneIsolation; [red](step3a-evidence/07-queue-before.txt), [green](step3a-evidence/07-queue-after.txt) | e751001; scanner only enqueues; initial/retry work shares one FIFO sender per peer |
| h: equal text collapses different IDs | Y | Test3AEqualContentDifferentIDsAreStored; [red](step3a-evidence/03-delivery-before.txt), [green](step3a-evidence/04-storage-after.txt) | 5c875d7; ID-only dedup |
| i: direct LEAVING ONLINE / wrong inbound listening identity / absent HELLO back | Y | Test3ADirectLeavingIsOffline, Test3AInboundTCPUsesAdvertisedListenPort, Test3AUnknownUDPReplyTriggersHelloBack; [red](step3a-evidence/03-delivery-before.txt), [green](step3a-evidence/06-protocol-after.txt) | a64db9c; departure OFFLINE, observed IP + advertised port, immediate presence push/HELLO back |
| j: closed-channel fanout panic and 64-bit frame low-byte length | Y | Test3CClosedSendChannel, Test3CFrame64BitLength; [actual subprocess panic and frame failure](step3a-evidence/03-deferred-j-before.txt) | **Deferred to 3C as requested.** Reproducers use the step3_reproduce build tag; not silently disabled normal regressions |
| k: stored status downgrades through pointer aliases / unchecked updates | Y | Test3AStoredStateCannotBeDowngradedViaAliases; [red](step3a-evidence/03-delivery-before.txt), [green](step3a-evidence/04-storage-after.txt) | 5c875d7; repository owns values and checks domain.CanTransition; read/retry helpers checked; disk snapshot copies values |
| Silent pooled death when a new peer appears | Y | Test3ASilentPoolDeathDoesNotBlockNewPeer: real backends + stall proxy; [step2-done replay](step3a-evidence/08-stall-before.txt), [green](step3a-evidence/12-delivery-measurements-final.txt) | 503833e / 275e731; registration independent of blocked transport |
| Renderer prematurely promotes SENDING; main assumes global WebSocket | Historical local evidence | [Electron smoke](step3a-evidence/13-electron-renderer-smoke-unrestricted.txt), [frontend tests](step3a-evidence/10-frontend-suite-final.txt) | Already fixed before Step 2 (03f3c2f / c3f712a); preserved, not reintroduced. Physical-PC notifications NOT VERIFIED |

Each linked file retains the actual command, output and exit status. Most primary regressions ran before editing their fix. Supplemental stall-proxy, dispatcher-bound, busy-typing and counter tests were replayed against an isolated archive of step2-done; their baseline failures are explicitly labelled as replays. All corrected 3A regressions run in the normal suite. Only the deliberately failing 3C j reproductions require -tags step3_reproduce.

Examples of actual failing output (full output is linked in the table):

~~~text
e: HTTP handler waited for peer ACK instead of returning within 50 ms
f: delivery ACK arrived before memory insertion
g: healthy peer delivery waited behind another peer's stalled ACK
h: stored 1 identical-text messages with distinct IDs, want 2
j: closed-channel fanout crashed its isolated subprocess: panic: send on closed channel
~~~

The pass evidence checks actual memory, socket traffic or bounded completion. The existing burst test now asserts all 101 receiver-memory entries, because v2 ACK semantics support that guarantee. It does not assert disk durability or UI paint. Storage tests were updated to inspect repository-owned values after mutation rather than requiring pointer aliasing. Frontend typing tests execute the actual controllers used by the hook with a deterministic clock, following extraction of the old 2 s / 2.5 s behavior; they do not merely compare copied handler text.

## Measured results and limits

| Check | MEASURED local result | What it does not prove |
| --- | --- | --- |
| HTTP acceptance while peer withholds ACK | Completes inside the 50 ms bounded assertion; owned response is SENDING | Every physical-PC request is <50 ms under arbitrary load |
| 100 sequential deliveries + warmup | Min 1.0546 ms, average 1.539787 ms, max 3.1081 ms; 101/101 in receiver memory | UI visibility, wire-only transit, LAN percentiles or disk durability |
| Stalled pooled socket + new UDP peer | Registration 199.7919 ms in the final linked run while old transport was stalled | Hours-long uptime, router/firewall asymmetry or every start order |
| Legacy synchronous dispatcher | With a blocked worker, returns the result-timeout error at about 4.02 s | Cancellation/join of the worker; full lifecycle is 3C |
| Typing controllers | First event; 3 s refresh; 3 s idle stop; lower counters ignored; 5 s expiry; immediate clear/message/offline/switch behavior | Real LAN typing arrival <300 ms |
| Local API binding | Loopback health succeeds; a probe through the local non-loopback IPv4 is refused | Token authentication or origin restrictions |
| Electron HTTP agent | A seventh request proceeds with six deliberately stalled requests; old six-socket configuration failed | Unbounded-load capacity or zero event-loop stalls of every kind |
| Electron runtime smoke | Electron 32.3.3 / Node 20.18.1; 18 checks pass; one renderer socket; ws from app.asar connects despite undefined global WebSocket | Production tray policy, installed-app notifications or visible Windows toast |

Numbers above come from [burst output](step3a-evidence/12-burst.txt), [bounded delivery/discovery regressions](step3a-evidence/12-delivery-measurements-final.txt), [bounds output](step3a-evidence/12-bounds-after.txt), [typing tests](step3a-evidence/10-typing-after.txt), [bind tests](step3a-evidence/09-bind-after.txt), [Electron tests](step3a-evidence/11-electron-after-final.txt) and [packaged Electron smoke](step3a-evidence/17-packaged-electron-smoke.txt). Very small Windows time samples sometimes print zero at the clock's resolution; no zero-latency claim is made.

MEASURED verification: gofmt, go vet ./..., go build ./..., go test ./... (including architecture), frontend typecheck, test typecheck, composer checks, 23 frontend tests, three Electron responsiveness tests and the packaged-dependency test pass. [Final Go output](step3a-evidence/18-go-checks.txt), [final frontend/Electron output](step3a-evidence/18-frontend-electron-checks.txt). Required Go checks were also run after every implementation commit; per-commit files end in checks-postcommit.txt. The final documentation/test-only commit is checked again with output retained in ignored .codex-backup/step3/final-postcommit.txt.

NOT VERIFIED: go test -race could not run because cgo is disabled and no gcc/clang/cl compiler is on PATH ([attempt](step3a-evidence/14-race.txt), [prerequisites](step3a-evidence/14-compiler.txt)). This is not a race-clean claim. Pool statistics and lifecycle gaps remain listed in KNOWN_DEFECTS.md.

## Protocol, diagnostics and remaining work

Protocol v2 changes were committed with PROTOCOL.md and affected TCP/UDP golden regeneration in a64db9c. A separate allowed HTTP acceptance capture changes only DELIVERED to SENDING (e751001). [Byte audit against step2-done](step3a-evidence/14-golden-audit.json): 23 changed captures and three retired captures, from 80 baseline files. All other HTTP captures and every WebSocket/STOMP capture remain byte-identical.

Changed captures:

- http-send-message.golden
- tcp-outbound-heartbeat.golden
- tcp-outbound-message.golden
- tcp-outbound-receipt.golden
- tcp-outbound-typing.golden
- tcp-reply-CLEAR_CHAT.golden
- tcp-reply-PING.golden
- tcp-reply-PROBE.golden
- tcp-reply-READ_RECEIPT.golden
- tcp-reply-text.golden
- tcp-send-CLEAR_CHAT.golden
- tcp-send-PING.golden
- tcp-send-PROBE.golden
- tcp-send-READ_RECEIPT.golden
- tcp-send-TYPING.golden
- tcp-send-text.golden
- udp-BYE.golden
- udp-HELLO.golden
- udp-LEAVING.golden
- udp-ONLINE.golden
- udp-PING.golden
- udp-REPLY.golden
- udp-presence.golden

Removed because their traffic no longer exists:

- tcp-reply-TYPING.golden
- udp-typing-false.golden
- udp-typing-true.golden

ACK now means receiver-memory storage for that message ID. HTTP SENDING is acceptance, never delivery. Typing uses one TCP path with no ACK or persistence. Registry/profile/message locks are independent. Outbox initial attempts and retries share one per-peer sender. Existing diagnostics/Copy endpoints, topic names and launch.log path remain; startup logs Electron/Node versions. [All 16 synchronous child-process call sites, their callers/frequency and replacement](STEP3A_ELECTRON_AUDIT.md) are documented separately.

Remaining 3B/3C work includes the pooled network mutex, existing multi-second ACK/dial deadlines, persistent bidirectional framing/liveness/identity, socket/statistics races, both j defects, graceful Go shutdown and the full fault/soak harness. A first send into a silent blackhole can still consume the existing 2.5 s ACK deadline before retry. The final <1 s idle / <300 ms typing / <500 ms receiving UI / <10 s recovery LAN targets are **NOT VERIFIED** at this checkpoint. Loopback binding is implemented; per-launch token and restricted origins remain a separate explicit follow-up.

## Installer

MEASURED: build-exe.bat completed with EXIT 0 ([full output](step3a-evidence/15-build-exe.txt)).

- Path: [Lymora LAN-Setup-1.0.0.exe](../electron/dist-installer/Lymora%20LAN-Setup-1.0.0.exe)
- Absolute path: D:\my-projects\my-new-app\electron\dist-installer\Lymora LAN-Setup-1.0.0.exe
- Size: 74,922,598 bytes (71.45 MiB).
- SHA-256: 920c5d958dd3238b16a1bf80b99b8dd3357a24e69090a4c3aaf9b30a3ec5ccec
- SHA-512 and backend/archive hashes: [16-artifacts.json](step3a-evidence/16-artifacts.json).

Packaged backend binary/source and frontend source manifests match the current source inputs. Archived Electron main/preload/new helper modules match compiled output; ws is present and connects from the distributed archive. [Packaging guard](step3a-evidence/16-packaging-guard.txt), [dependency test](step3a-evidence/16-ws-package-after.txt). The preliminary dependency check used the wrong archive path separators on Windows and falsely failed; [that checker error](step3a-evidence/16-checker-path-error.txt) was corrected, with no production packaging change. The first sandboxed Electron smoke could not launch Chromium subprocesses; the unrestricted hidden-host run passed. These failed exploratory checks are retained, not presented as application regressions.

The installer was built and inspected; installing it on either physical PC and observing real Windows notifications were not performed here. Build outputs remain ignored and are not Git source changes.

## Two-PC acceptance checklist — run before 3B

1. Install this same v2 installer on both PCs. Quit old instances first; confirm the installer hash/build manifests. Mixed v1/v2 ACK behavior is not supported. Record active IPs, startup times and which machine starts first.
2. Start A then B, then reverse the order. In both All and Online lists, record mutual visibility time (target 5 s, maximum 10 s). Repeat with the first machine running for hours. Do not restart to hide a failure.
3. Send messages both ways, including two separate messages containing exactly "ok", a rapid sequence and a long body. Record click, SENDING acceptance, delivered status and the receiver's visible bubble time. DELIVERED describes backend memory, not UI paint.
4. After 5 and 15 minutes idle, send the first message each direction. Record delay, banner/state and retries. Also start a new peer while the older connection is idle. Target first delivery <1 s, <3 s worst case; report any miss rather than assuming the target is already met.
5. Type continuously for >6 s, pause, clear, send and switch chats. Confirm first indication (target <300 ms), refresh, stopped after 3 s idle, safety expiry no later than 5 s after the last event, and immediate hide on message/offline. Check for a delayed indicator appearing after its message.
6. Send to the receiver while its window is focused, unfocused, minimized, hidden in tray, and destroyed by its reclaim timer. Record the exact state. Focus suppression is expected; for missing toasts distinguish subscription, Electron show event and visible OS toast/Focus Assist.
7. Drop/reconnect Wi-Fi and sleep/resume each PC. Record discovery/send recovery (target <10 s), retaining failures. The full automated simulation/soak belongs to 3C.
8. On each PC copy Diagnostics soon after a failure and after recovery, and preserve %APPDATA%/<app-config name>/launch.log (currently Lymora LAN). Label A/B, direction, event ID, approximate times and receiver window state. Never infer one-way durations by subtracting unrelated PC monotonic clocks.

**STOP: Step 3B, Step 3C and Step 4 have not been implemented. Await the user's two-PC results.**
