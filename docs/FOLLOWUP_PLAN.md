# Backend and security follow-up

The current delivered change is the frontend refactor plus the previously authorized conditional Electron WebSocket dependency fix. Go Step 2 has not started. The two-PC diagnostics JSON, launch logs and timing/window-state notes are still unavailable in this workspace, so message-delay, typing-delay and physical-PC notification root causes remain **NOT VERIFIED**. No JSON evidence from those PCs can be quoted without those files.

The frontend smoke host measured `{ "electron": "32.3.3", "mainWebSocketConstructor": "undefined" }`. The replacement `ws` dependency successfully opened a local connection in that same Electron runtime. This demonstrates a constructor defect for that runtime; it does not prove notification subscription, focus policy, Windows toast visibility or the installed versions on the other PCs.

## Defects independent of physical-PC measurements

| Defect | Checkpoint / fix |
| --- | --- |
| Heartbeat calls `pool.Remove` while holding the same connection mutex | Step 2 transport ownership repair, with a dedicated regression test. Detach/close outside the calling lock; moving this deadlock unchanged would violate the split's lock rules. |
| Deferred `Close` closes an adopted successful retry connection | Step 2 ownership repair: transfer close responsibility on adoption and test subsequent reuse. No wire-format change is needed. |
| Typing writes leave their TCP ACK unread | Step 2 transport-reader ownership repair: consume the existing ACK without changing the newline wire format. Test typing followed by a real message. |
| `Store.mu` remains held while `pool.Remove` waits/closes | Step 2 lock-order repair: collect/remove stale store entries under Store.mu, then perform transport cleanup outside it. Characterize concurrent store access. |
| HTTP send waits for dispatcher processing without a backend result timeout | Step 3 backend request/acceptance contract repair. This frontend change bounds renderer waiting, but cannot cancel the Go worker or claim acceptance/durability. |
| Renderer promotes `SENDING` to `DELIVERED` | Fixed in this frontend checkpoint. HTTP status and WS status now use the backend value and the shared monotonic transition helper. |
| Receiver ACK precedes memory insertion/durable storage | Step 3 delivery-contract decision and protocol tests. Step 2 must document current ACK meaning rather than silently changing guarantees. |
| Electron main assumes `globalThis.WebSocket` exists | Fixed now under the user's earlier explicit condition, using the measured local runtime evidence. `ws` is a production dependency, with a typed constructor and guarded reconnect/shutdown. OS notification visibility remains unverified. |

Step 2 remains a behavior-preserving Go split for valid API/wire behavior. Isolate the ownership/locking corrections above in separate tested commits; they repair defects already identified by the user and satisfy the split's locking requirements. Length-prefixed framing, priority writers, acceptance semantics and broader protocol/transport changes belong at the later behavior-change checkpoint; they cannot be disguised as file movement.

## Added security work

Implement the requested HTTP/WebSocket boundary as a separately tested behavior/security change:

1. Bind the Go HTTP server to `127.0.0.1:<port>`; both WS routes share that listener. UDP discovery and peer TCP listeners retain their LAN addresses.
2. Electron generates a cryptographically random token for each owned backend launch, passes it to Go through the child environment, and exposes the renderer capability through preload. Do not persist it in localStorage or write it to diagnostics/launch logs.
3. Central HTTP transport attaches `X-Lymora-Launch-Token`. For browser WebSocket, offer `lymora-v1` and an `auth.<base64url-token>` subprotocol; Go validates the token before upgrade and selects only `lymora-v1`. Do not echo or log the auth subprotocol. Validate before registering a client or dispatching STOMP frames. CORS alone is insufficient.
4. Require an explicit origin allowlist. Development permits the configured local Vite origin. A packaged file renderer can have a `null` origin and must still authenticate the launch token. Do not accept arbitrary origins merely because a token header is absent; authorize preflights without authorizing the underlying action.
5. Coordinate startup/reuse: an independently launched or older backend must not be silently reused with a different token or an unauthenticated API. Preserve a clear startup failure when the authenticated backend cannot be reached.
6. Test loopback binding, authorized HTTP and WS, invalid/missing tokens, rejected origins, preflights, relaunch/reconnect, and the packaged preload path. Keep tokens out of all Copy diagnostics payloads.

This is a plan addition, **not an implemented security claim**. Go still binds the existing address and the old origin policy until that change is implemented.
