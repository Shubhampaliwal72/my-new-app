# Follow-up after Step 3A

MEASURED: Step 3A is implemented and its local evidence is in [STEP3A_REPORT.md](STEP3A_REPORT.md). It does not establish physical-PC root causes. The next action is the two-PC acceptance checklist, followed by the user's report before 3B. Step 4 is not authorized.

## Step 3B — permanent transport, after the user's results

Implement the approved bidirectional persistent peer connection with 4-byte big-endian length, 1-byte type, JSON body, 1 MiB maximum, HELLO/MSG/ACK/READ/TYPING/PING/PONG/BYE. Exactly one reader and one writer per connection; control priority, ordered messages and latest-only typing; no request/response network mutex. Correlate ACKs by ID. HELLO carries instance/version/listening/interface identity, TCP is authoritative and UDP is only a dialing hint. Both sides dial; deterministic instance-ID tie-breaking keeps one connection. Probe observed/advertised addresses in parallel with 1.5 s limits. Keepalive 10 s, PING after 5 s silence, dead at 10 s, reconnect 0.2–2 s, resend unacked IDs in order and race a fresh connection after 2 s without ACK. Presence follows live frames/connection plus the approved 10 s grace. Version the protocol and goldens together, add a clear mismatch state, build and stop again.

## Step 3C — hardening/evidence, after the next checkpoint

Use the approved named lifecycle/context/recovery/logging group, final BYE/flush/close/join within three seconds; fix both reproduced j defects. Add the five-second stall detector with key-lock checks and goroutine dumps after >3 s stalled progress. Extend Diagnostics/Copy with per-peer connection/retry/unacked state and 20-round latency test. Implement the fault harness (stall/drop/delay/half-open and UDP drops), both start orders, aged instance/new peer, reconnect/restart/resume, 1,000 messages each direction with typing and 100 KB payload, compressed ten-minute soak and latency percentiles. Synchronize legacy pool statistics, audit the remaining lifecycle/statistics issues, run the race detector when a supported C compiler is installed, update docs/build hashes, and stop before Step 4.

## Separate local API security step

1. **Implemented in 3A:** HTTP and both WebSocket routes bind 127.0.0.1 only. Actual local-interface refusal and loopback health tests pass; renderer/preload loopback smoke passes. LAN peer TCP and UDP remain separate listeners.
2. Electron generates a cryptographically random token per owned backend launch, passes it to Go through the child environment and exposes the renderer capability through preload. Never persist it in localStorage or include it in diagnostics/logs.
3. HTTP attaches X-Lymora-Launch-Token. Browser WS offers lymora-v1 and an auth.<base64url-token> subprotocol; validate before upgrade/client registration, select only lymora-v1 and never echo/log auth. CORS alone is insufficient.
4. Require an explicit origin allowlist. Development permits the configured local Vite origin. Packaged file/null origin still authenticates the token. Authorize preflight separately from actions.
5. Coordinate backend startup/reuse: do not silently reuse an old/independent backend with mismatched or missing authentication. Preserve clear startup failure.
6. Test authorized/missing/invalid-token HTTP/WS, rejected origins, preflights, relaunch/reconnect and packaged preload, keeping secrets out of Copy diagnostics.

Token/origin enforcement is **NOT IMPLEMENTED** in 3A. Existing CORS behavior is deliberately preserved; loopback binding is not presented as authentication.

The peer/typing follow-up is complete: duplicate retired addresses and typing identity/counter defects are described in [PEER_TYPING_FIX.md](PEER_TYPING_FIX.md). Exact alias clearing also removes the old history-prefix clear defect. This does not advance the 3B/3C checkpoint.
