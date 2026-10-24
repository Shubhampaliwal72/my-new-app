# Step 2 move map

**MEASURED — source ownership at the Step 2 checkpoint.** The old line ranges are from CURRENT_STATE.md's pre-refactor source trace (tag `pre-refactor`, fb1f35a); the actual Step 2 move starts from `step1-baseline` (a403d55), which includes Step 1 instrumentation and the accepted frontend work. Ranges are historical, not current line numbers.

All paths below are relative to `backend-go/`.

| Old main.go range | Responsibility | Final ownership |
| --- | --- | --- |
| 28–143 | Config, peers/messages/presence/requests/profile, hops, store fields | internal/config/{config,timings}.go; internal/domain/*.go; internal/protocol/presence.go; internal/storage/store.go |
| 144–231 | Debounced persistence writer, snapshot, temp file/rename | internal/storage/persistence.go |
| 232–384 | Store creation, instance ID, profile/history load, sequence, hops, IP/profile access | internal/storage/{create,load,profile,sequence}.go; internal/messaging/sequence.go |
| 385–493 | Local IPv4/self checks, peer upsert/listing/prune | internal/netinfo/{local,self,watcher}.go; internal/storage/peers.go |
| 494–745 | Message storage/dedup/history/paging/update/delete/retry/read/clear/offline | internal/storage/{messages,history,peers}.go |
| 746–880 | Route-probe selection, adapter priorities/diagnostics | internal/netinfo/{resolve,adapters}.go |
| 881–1047 | UDP state/bind/start/stop/listener/schedulers | internal/discovery/{manager,lifecycle}.go |
| 1048–1189 | Discovery normalization/self filtering/HELLO/REPLY/BYE/typing/prewarm/probe | internal/discovery/{receive,learn}.go; internal/protocol/packets.go; injected prewarmer/prober in cmd/messenger/wire.go |
| 1190–1332 | UDP broadcast/direct presence/typing serialization/writes | internal/discovery/{broadcast,direct,typing}.go; internal/protocol/{presence,packets}.go |
| 1333–1469 | /24 UDP sweep, eight-wide TCP probes, PING/PONG | internal/discovery/sweep.go; internal/transport/{probe,prober}.go |
| 1470–1511 | Bounded instance-wide deduplicator | internal/messaging/dedup.go |
| 1512–1709 | Pooled connection/dial/aliases/reuse/eviction/reset/prewarm/stats | internal/transport/{connection,pool,telemetry}.go |
| 1710–1791 | Heartbeat, idle cutoff, PING/PONG, failed eviction | internal/transport/heartbeat.go |
| 1792–1841 | Outbound task/results and per-peer FIFO worker | internal/transport/{dispatcher,admission}.go |
| 1842–1906 | Typing first-send/coalescing/stopped | internal/messaging/typing.go |
| 1907–2045 | Outbox trigger/ticker/offline/expiry/retry/backoff | internal/messaging/{outbox,backoff}.go |
| 2046–2158 | TCP lifecycle/accept and inbound identity learning | internal/transport/listener.go; internal/discovery/learn.go |
| 2159–2285 | Newline framing/control handling/early ACK/dedup/async receive | internal/transport/receive.go; internal/messaging/receive.go; internal/protocol/tcp.go |
| 2286–2573 | Resolve/prewarm/send/pooled ACK/fresh retry/typing fallback/outgoing status | internal/transport/{resolve,send,typing,admission}.go; internal/messaging/send.go |
| 2574–2625 | Asynchronous one-shot receipt sender | internal/transport/receipt.go; internal/app/messages.go exposes receipt orchestration |
| 2626–2819 | Hub/client state, pumps, STOMP/fanout/drop | internal/wshub/{create,hub,client,stomp}.go; internal/events/bus.go |
| 2821–2947 | RFC6455 upgrade/frame encode/decode | internal/wshub/{upgrade,frames}.go |
| 2948–2969 | CORS/OPTIONS | internal/httpapi/cors.go |
| 2970–3064 | Environment defaults, startup composition, interface watcher | internal/config/config.go; cmd/messenger/{main,wire,lifecycle}.go; internal/netinfo/watcher.go |
| 3065–3626 | HTTP routes and route-level business orchestration | internal/httpapi/{router,respond,peers,messages,settings}.go; internal/app/{service,queries,profile,ping,messages}.go |
| 3627–3656 | HTTP bind/deadlines, signal wait/shutdown | cmd/messenger/{main,lifecycle}.go |

Additional Step 1 material is also accounted for:

| Starting file/concern | Final ownership |
| --- | --- |
| Root appconfig.go + embedded JSON | Root appconfig.go, package appconfig; JSON stays at backend-go/app-config.json |
| diagnostics.go bounded trace/ring/socket/interface metadata | internal/diagnostics/{create,ring,trace,snapshot}.go |
| Diagnostic client observation route | Decode/HTTP response in internal/httpapi/settings.go; domain/observation.go; validation/ring in internal/diagnostics/observations.go |
| HTTP aggregate diagnostics / memory metrics | internal/diagnostics/{collector,memory}.go through app facade |
| Storage persistence diagnostic callbacks | cmd/messenger/wire.go storageObserver |
| Shared logging entry | internal/logging/log.go, written dependency exception |
| main_test.go | internal/integration/{main,delivery1}_test.go |
| characterization_test.go / websocket_characterization_test.go | Same named files under internal/integration/ |
| Safety-net contracts and goldens | internal/integration/contracts*_test.go and testdata/contracts/ |
| Old-name test construction/wrappers | internal/integration/{fixture,storage_composition,diagnostic_composition}_test.go |
| Dependency invariants | internal/architecture/dependencies_test.go |
| Build/manifest/stage | scripts/build-backend.cjs builds ./cmd/messenger; scripts/build-inputs.cjs visits cmd/internal; unchanged stage copying; electron/scripts/verify-packaging.cjs shares those inputs |

Receipt wire I/O remains in transport because it owns sockets; messaging/app expose the message/read lifecycle. Storage retains the same compatibility state and sequence-map storage; messaging now allocates the sequence. No service imports another sibling implementation.

`storage/*.go` remains the only application package performing runtime filesystem reads/writes. Embedded config is supplied by Go's embed mechanism. Config reads environment variables; netinfo reads OS interfaces. Tests use isolated temporary data directories.

No old root main.go or HTTP compatibility seam remains in production. Old test names live only in test fixtures. [STEP2_TREE.md](STEP2_TREE.md) gives exact current file names/counts; [STEP2_DECISIONS.md](STEP2_DECISIONS.md) records the deliberate deviations.

