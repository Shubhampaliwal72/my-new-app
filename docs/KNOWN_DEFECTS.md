# Preserved defects — Step 2 checkpoint

**MEASURED — source inspection, not a diagnosis of either physical PC.** Each current Go defect is marked KNOWN-DEFECT at the relevant source. **Every fix below is Step 3**, gated on the requested two-PC evidence/approval. No Step 3 fix is included in this refactor.

Paths are relative to backend-go/. A source-level lock cycle, ownership mistake or mismatch can be established without proving that it caused a particular observed delay.

| File / function | What remains wrong | Fix |
| --- | --- | --- |
| internal/transport/heartbeat.go — CheckHeartbeats | On second failed heartbeat it holds connection.Mu and calls Pool.Remove, which waits on that same non-reentrant mutex. Inverse pool/connection lock orders also exist. | Step 3 |
| internal/transport/send.go — AttemptDirectSendObserved | Deferred Close closes a fresh retry socket even after successful adoption by the pool. | Step 3 |
| internal/transport/typing.go — SendTypingDirect | Pooled typing writes leave their ACK unread; a later transaction may consume it. | Step 3 |
| internal/storage/peers.go — PruneStalePeers | Store.Mu remains held while pool removal waits for pool/connection locks and closes sockets. | Step 3 |
| internal/transport/send.go — SendOnPooledConn | Connection mutex spans network I/O; acquiring it has no timeout. Any nonempty ACK line counts as success without validating type/ID. | Step 3 |
| internal/transport/admission.go — DispatchMessage | Four-second admission timeout does not bound the admitted result wait. | Step 3 |
| internal/httpapi/messages.go — send | HTTP request waits for transport processing without an overall result timeout; response is not immediate outbox acceptance. | Step 3 |
| internal/httpapi/messages.go — send error branch | Error response dereferences msg.ID even when resolution/admission can return a nil message. | Step 3 |
| internal/transport/receive.go — HandleIncomingConnection | Delivery ACK precedes dedup, memory insertion, persistence and WebSocket/UI delivery. Successful ACK is not receiver durability. | Step 3 |
| internal/messaging/outbox.go — ProcessOutbox | Scan mutex spans network attempts; peers are retried serially. Its direct-send path bypasses the dispatcher and can compete/duplicate in-flight sends. | Step 3 |
| internal/storage/messages.go — AddMessage | Six-second body/from/direction dedup can collapse distinct IDs with equal content. | Step 3 |
| internal/storage/messages.go — UpdateMessage; internal/messaging/send.go — SendDirect | Legacy assignments bypass the forward-only status policy and can overwrite later state. Enforcing the helper would change behavior. | Step 3 |
| internal/storage/persistence.go — FlushAtomic | Snapshot copies slices/pointers rather than message values; mutation can race JSON encoding. Initial save remains debounced, not synchronously durable. | Step 3 |
| internal/storage/history.go — ClearMessages | Prefix matching can clear a different IP whose textual prefix matches. | Step 3 |
| internal/transport/pool.go — GetStats | Reads mutable connection state without consistently holding connection.Mu. | Step 3 |
| internal/discovery/manual.go — ManualStrategy.Discover | Async probe mutates the returned peer pointer while HTTP can encode it. | Step 3 |
| internal/discovery/learn.go — LearnFromTCP.RegisterTCPPeer | Inbound identity uses the local TCP port rather than negotiated remote port information. | Step 3 |
| internal/protocol/packets.go — DirectPresence | Direct LEAVING remains ONLINE while broadcast LEAVING is OFFLINE. | Step 3 |
| internal/transport/dispatcher.go — Worker | Stop never closes per-peer worker channels, so workers can survive indefinitely. | Step 3 |
| internal/transport/listener.go — Stop | Accepted connection handlers are not tracked/closed/joined; async receive/control jobs are not joined. | Step 3 |
| internal/storage/persistence.go — Loop / production shutdown | Production does not signal/await the writer's final flush. Adding shutdown durability is deferred. | Step 3 |
| internal/discovery/manager.go — Manager lifecycle | Detached probe/sweep jobs and initial sleep do not honor cancellation or get joined. Old stop channels remain. | Step 3 |
| internal/wshub/client.go — Close | Send-channel close can race fanout while unregister remains queued or is dropped. Hijacked client pumps are not joined on app cancellation. | Step 3 |
| internal/wshub/frames.go — ReadFrame | Extended 64-bit lengths decode only their low byte; unsupported fragmentation/control handling remains minimal. | Step 3 |
| cmd/messenger/lifecycle.go — startHTTP; internal/httpapi/cors.go — CORS | HTTP/WS listens on 0.0.0.0 and accepts arbitrary origins; no random per-launch capability token. | Step 3 security change |

The [architecture ownership table](ARCHITECTURE.md) also records every legacy cancellation/join gap, including heartbeat, prewarm, receipts, typing fallbacks and facade jobs. Not every blocked goroutine can be stopped by context while preserving these defects.

The earlier request named two other issues that were **already fixed before step1-baseline**, so they are not reintroduced or changed here:

| Earlier defect | Current evidence / status |
| --- | --- |
| Renderer treated SENDING as DELIVERED | Accepted frontend commit 03f3c2f preserves backend status and uses the forward transition helper. Frontend source is unchanged by Step 2. Physical-PC outcome NOT VERIFIED. |
| Electron main used globalThis.WebSocket | Commit c3f712a replaced it with the ws runtime dependency after the local Electron 32.3.3 smoke host reported an undefined constructor. Electron source/dependencies are unchanged by Step 2. Installed versions, subscription state, focus suppression and visible OS notifications on the two PCs remain NOT VERIFIED. |

Known event/UI mismatches remain outside this Go-only step: the cleared topic lacks the renderer's corresponding translation/subscription, and duplicate typing handlers/transports can produce duplicate local observations. These are documented source risks, not proof of message or typing delay on the PCs.

The required two-PC JSONs, launch.log files and time/direction/window-state notes are not attached to this Step 2 brief in the workspace. No root-cause quote, exact cross-PC duration, notification visibility claim or LAN performance improvement can be supplied from these source findings.

