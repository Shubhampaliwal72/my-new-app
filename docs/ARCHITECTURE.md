# Current architecture — Step 3A

MEASURED: Step 2 package boundaries and cmd/messenger-only production construction are retained. The earlier inventory below is historical; this section lists behavioral/ownership updates. The architecture test passes after every implementation commit.

- domain.PeerRegistry owns cloned peer values under PeerMu, independent of message State.Mu. ProfileMu protects profile identity. Registry locks never span network/disk I/O. Pruning marks/snapshots stale IDs under PeerMu, then evicts sockets after release.
- storage owns message values. Reads, inserts and persistence snapshots copy values; updates enforce CanTransition. InsertMemory atomically deduplicates IDs without events or disk work. PublishStored publishes and schedules persistence separately.
- messaging accepts HTTP sends after validation/ID/sequence/memory insertion and calls the transport queue capability. One transport worker per canonical peer invokes messaging.DeliverMessage; retry policy remains injected. Outbox scans snapshots and enqueues into that same lane, without a scan mutex or direct network path. Other peers have independent workers. No messaging/transport sibling import was added.
- transport retains newline request/response pooling for 3A. Eviction detaches pool aliases before closing; heartbeat unlocks before removal; adopted retries retain close ownership. A validated v2 ACK follows receiver-memory insertion. Typing uses a bounded one-shot best-effort write, never message-lock acquisition or ACK consumption.
- discovery learns observed source + advertised TCP listening port and announces new/offline peers back. UDP typing is inert; remote typing is TCP only. Events remain on the existing bus/hub topics. Both HTTP/WS routes share the 127.0.0.1 listener; LAN UDP/TCP listeners remain available to peers.
- The renderer hook delegates typing timers/counters to tested LocalTyping/RemoteTyping controllers. Electron network IPC awaits Go snapshots; its HTTP agent does not gate controls behind six messages. Child commands are asynchronous and runtime versions are logged.

Full goroutine ownership/join, context-based connection replacement, reader/writer lane redesign, pool statistics synchronization and hub race/framing repairs remain 3B/3C. See [STEP3A_REPORT.md](STEP3A_REPORT.md), [KNOWN_DEFECTS.md](KNOWN_DEFECTS.md), [FOLLOWUP_PLAN.md](FOLLOWUP_PLAN.md).

---

## Historical Step 2 inventory

# Step 2 architecture

**MEASURED — source inspection at the Step 2 checkpoint.** The user's later brief waives the Step 1 evidence gate for this structural step only. Step 3 has not started. Real two-PC latency, installed-app behavior and OS notification display remain **NOT VERIFIED**.

Production construction occurs only in `backend-go/cmd/messenger`. The root package embeds the unchanged `app-config.json`; `cmd/messenger/main.go` loads configuration, wires services, starts them and waits for shutdown. Integration fixtures are explicitly test-only composition roots.

```mermaid
flowchart TD
 CMD[cmd/messenger composition] --> HTTP[httpapi router]
 CMD --> APP[app facade]
 CMD --> S[storage repository]
 CMD --> D[discovery strategies]
 CMD --> T[transport sockets / pool / dispatch]
 CMD --> M[messaging / outbox / typing]
 CMD --> W[wshub]
 HTTP --> APP
 D --> P[protocol]
 T --> P
 M --> P
 D --> N[netinfo]
 T --> N
 D --> E[events.Bus]
 M --> E
 S --> E
 E --> W
 D --> G[diagnostics leaf]
 T --> G
 M --> G
 W --> G
 G --> DOMAIN[domain]
 P --> DOMAIN
 N --> DOMAIN
 S --> DOMAIN
 E --> DOMAIN
```

The facade's service arrows are runtime interface references; app does not import discovery, transport, messaging, storage or wshub. Storage's event arrow is also an injected publishing interface. The diagram shows communication, not permission to import every connected implementation.

| Package | Owns | Must not do |
| --- | --- | --- |
| appconfig | Embedded application name | Run services or move the shared JSON |
| config | Defaults, environment precedence, operational limits and options | Start services |
| domain | JSON models, status policy/predicates, events, compatibility memory view | Import another internal package |
| protocol | Presence builders, newline JSON codec, ACK/control constants | Own sockets or persistence |
| netinfo | IPv4/interface selection, self checks, context-driven watcher | Own peers or discovery sockets |
| storage | JSON repository, history/paging, atomic debounced writer | Construct service implementations |
| events | Bounded per-subscriber nonblocking bus | Write network frames |
| discovery | UDP handshake and broadcast/sweep/manual/inbound learning strategies | Import sibling services |
| transport | TCP listener/framing, pool, heartbeat, dispatcher and wire sends | Import messaging/discovery/wshub |
| messaging | Message lifecycle, dedup, sequence allocation, outbox/backoff, typing | Import sibling services |
| wshub | WebSocket handshake/framing, STOMP, client queues and pumps | Import sibling services |
| diagnostics | Bounded traces/observations, memory metrics, injected snapshot collector | Import service implementations |
| app | HTTP-facing orchestration through consumer-owned interfaces | Touch sockets or files |
| httpapi | Parse requests, call facade, encode responses, existing CORS | Import any internal package except app/domain |
| logging | One standard-library logger adapter | Store mutable application state |
| architecture | Source boundary tests | Run services |
| integration | Real loopback contract/characterization tests | Launch LAN discovery or installed Electron |

Dependency checks fail `go test ./...` on prohibited internal imports, cross-package service constructors outside cmd, unexpected third-party production imports, mutable package variables except the private embed bytes, a root main package, or production files over 300 lines. Go compilation additionally rejects cycles. The sole extra leaf is logging; its written exception is in [STEP2_DECISIONS.md](STEP2_DECISIONS.md). It preserves existing component-prefixed log messages.

Consumer interfaces are defined where used. Small capabilities are composed for repository/service dependencies. The legacy `domain.State` view intentionally shares the original mutex, maps and pointers: copying them, changing lock scope or forcing status transitions would repair behavior this checkpoint must preserve. `domain.CanTransition` is available and tested; unchecked legacy assignments remain marked for Step 3.

One message follows HTTP decode -> app facade -> messaging trace -> transport dispatcher (64 entries per target) -> messaging payload/store -> transport pooled write/ACK -> status update/bus -> WebSocket subscriber. The receiver reads newline JSON, ACKs **before** dedup/storage, then asynchronously learns the sender and stores the message. A successful ACK is not a disk durability or receiving-UI guarantee. The outbox still bypasses the dispatcher, processes peers serially and uses the original 500/1000/2000/5000 ms schedule.

One typing POST follows HTTP decode -> facade local typing topic -> direct UDP typing -> TCP coalescer. Common event fields use `domain.TypingEvent`; UDP/TCP retain their different IP/clock choices and append transport diagnostic fields only on those paths. UDP has no ACK. TCP typing still leaves its ACK unread on the pooled connection. Neither path persists typing or puts it in the outbox.

The bus subscription directly replaces the old 512-entry hub queue; it adds no queue in front of it. Publish is nonblocking per subscriber. Full hub subscriptions drop events; full 256-entry client queues trigger the original asynchronous client close. Electron's existing main subscriber receives the WebSocket feed; no Electron source changes were needed.

| Goroutine owner / start | Normal stop or completion | Preserved limitation |
| --- | --- | --- |
| events.Subscribe cancellation watcher | Context cancellation removes/closes subscription; absent for Background contexts | Test fixtures with Background retain old lifetime |
| wshub.New -> Hub.Run | Context cancellation / closed bus subscription | Cancellation does not join hijacked client pumps |
| cmd -> netinfo.Watcher.Run | Shared launch context cancellation | A callback already running can finish later |
| storage.New -> writer.Loop | Explicit StopCh flush then DoneCh; debounce otherwise | Production shutdown still does not stop/join writer; no new final flush |
| discovery.Start -> UDP ListenLoop | Stop closes UDP socket and stop channel | Non-stop read errors retain 100 ms retry pause |
| discovery.Start -> broadcast, sweep scheduler, prune loops | Stop channel at existing select points | Initial 500 ms sleep and in-flight work are not context-cancellable |
| discovery sweep -> TCP sweep coordinator and eight concurrent probes | Coordinator completes iteration; each probe has 250 ms dial/I/O deadline | Detached coordinator/probes are not joined |
| discovery manual/HELLO -> probe jobs | 1500 ms probe timeout / job completion | Manual probe can mutate a pointer while HTTP encodes it |
| transport.NewPeerConnectionPool -> heartbeat loop | Pool StopCh | Detached heartbeat transactions can remain stuck on the known mutex deadlock |
| pool.Prewarm -> dial job | Existing dial timeout / job completion | Not joined; completion can race shutdown |
| transport.Start -> AcceptLoop | Listener close + StopChan | Accepted connections are not tracked/joined |
| AcceptLoop -> per-connection handler | EOF/error or 60 s idle read timeout; deferred socket close | Stop does not close accepted sockets |
| inbound handler -> learner/control/receive jobs | Work completes after ACK | Jobs can wait on legacy locks and are not joined |
| dispatcher -> per-peer worker | Channel close would end range | Production Stop never closes worker channels; result wait is unbounded |
| typing coalescer -> TCP sends; fallback -> one-shot job | Existing dial/write completion | Mutex waits are unbounded; jobs are not joined |
| outbox constructor -> Loop | StopCh at next select | Current scan holds its mutex across network attempts; Stop does not join it |
| SendReadReceipt -> one-shot send | 2 s dial/I/O completion | Not joined |
| app scan/refresh/clear-everyone -> jobs | Existing operation completion | Detached jobs do not gain cancellation in this step |
| wshub.HandleWebSocket -> read/write pumps | Socket failure/close, channel close; writer 5 s deadline and 10 s heartbeat | Client Close/fanout race remains; HTTP Close does not close hijacked sockets |
| cmd -> HTTP server goroutine | server.Close | No overall send-handler result timeout |

**MEASURED limitation:** complete cancellation/join of every legacy goroutine is deliberately not implemented. The no-bug-fix rule takes precedence over the conflicting shutdown aspiration. New bus/hub/watcher code uses context; old stop channels, blocked mutexes, accepted connections and dispatcher/persistence lifetimes retain their behavior. This is documented scope, not a claim of graceful shutdown completeness.

Lock ordering is documented in package comments. The dangerous legacy chain is Store.Mu -> pool.Mu -> connection.Mu, with the inverse heartbeat removal path. Existing message pointers also escape locks. Diagnostics copies trace pointers under its ring lock, releases it, then locks each trace. New bus/collection code introduces no network/disk I/O under a new mutex.

Run from the repository root:

```powershell
cd backend-go
go run ./cmd/messenger
# or use the root build/stage scripts for the Windows executable
```

[STEP2_MAP.md](STEP2_MAP.md) maps every old responsibility. [KNOWN_DEFECTS.md](KNOWN_DEFECTS.md) lists preserved problems. [STEP2_TREE.md](STEP2_TREE.md) contains measured file/function counts. [STEP2_REPORT.md](STEP2_REPORT.md) records actual checks and packaging results.


## Peer/typing follow-up

PeerRegistry.Visible computes preferred endpoints/aliases from cloned raw records, outside the registry lock. Lookup resolves exact historical aliases to the preferred route. Storage merges historical address conversations without deleting raw records and applies read/clear to exact aliases. The renderer reconciles complete snapshots through peerIdentity, migrates local conversation keys, and resolves typing through endpoint identity. A single increasing renderer counter stream survives address changes. These targeted fixes retain all Step 2 dependency boundaries and the v2 transport. See [PEER_TYPING_FIX.md](PEER_TYPING_FIX.md).
