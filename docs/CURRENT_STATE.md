# Current state — supplied logos and explicit first-run setup

The user's seven PNG assets are integrated on `dev` with theme-aware header and
welcome branding, separate app/tray loaders, generated Windows ICO variants and
favicon. First-run setup asks for a display name, explicit required LAN access,
and optional notifications. Desktop backend startup is gated by consent; privacy
controls are available in Settings. Automatic installer/startup firewall additions
were replaced with an explicit user action. See
[BRANDING_AND_SETUP.md](BRANDING_AND_SETUP.md) for behavior and evidence.
Frontend/test TypeScript, 38 frontend tests, nine Electron tests, builds, native
icon checks and 82 renderer checks passed. Go source is unchanged. No installer,
commit or push has been produced for this follow-up.

---

# Previous shared groups and rounded navigation

Shared LAN text groups, creation and member-list dialogs, per-recipient
delivery/retry, persisted group state, unread counts, and group notification
routing are implemented in the working tree on `dev`. Tooltips prefer the right
and adapt to available space; active selection no longer has a left stripe.
See [GROUPS.md](GROUPS.md) for the implementation, scope, and verification.
All Go checks, frontend/test TypeScript, 38 frontend tests, six Electron tests,
production frontend/Electron compilation, and 71 hidden renderer checks passed.
Three-instance loopback group delivery/reply and persistence tests passed.
Every participating PC needs the updated build. No installer, commit or push
has been produced for this follow-up; commit awaits the user's confirmation.

---

# Previous fluid UI and shorter text-message recovery

The latest changes are in the working tree on `dev`. Text recovery now uses a
30-second window; file transfers retain their longer recovery window. The UI has
theme-aware rounded tooltips, consistent profile/presence indicators, documented
composer shortcuts, shared motion tokens, reduced-motion support, and refined
orange/neutral surfaces. See [FLUID_UI_REFINEMENT.md](FLUID_UI_REFINEMENT.md) for
the changes and evidence. Frontend/test TypeScript, 35 frontend tests, five
Electron tests, both production builds, Go formatting/vet/build/tests and 58
hidden renderer checks passed. The existing installer predates this update; no
new installer, commit or push was produced for this follow-up.

---

# Previous composer, files, notifications and read receipts

The latest follow-up is implemented in the working tree on `dev`. See [COMPOSER_FILES_NOTIFICATIONS.md](COMPOSER_FILES_NOTIFICATIONS.md) for chat-aware notification handling, the single-bar composer, native emoji picker, streamed file sharing (25 MiB), matching read receipts, compatibility and verification. Final Go checks, 35 frontend tests, five Electron tests and 39 hidden desktop renderer checks pass. The rebuilt installer and verified source/binary hashes are recorded in [composer-files-evidence/artifacts.json](composer-files-evidence/artifacts.json). Install that same build on both PCs after quitting the old app from the tray. Physical-PC OS toast visibility remains unverified; source changes are not yet committed.

Earlier sections and installer hashes below are historical.

---

# Previous frontend cleanup and theme architecture

The frontend-only cleanup is implemented in the working tree on `dev`. See [FRONTEND_CLEANUP.md](FRONTEND_CLEANUP.md) for the audit, final file inventory, central theme/style guide, retained functionality, root cleanup recommendations and focused verification. Frontend/test TypeScript, all 33 frontend tests, the production build and 31 hidden Electron renderer checks passed. The source manifest matches the new stylesheet graph. Backend, Electron main/preload, shared IPC contracts and root items were not modified. No new installer, commit or push was produced for this cleanup; the prior desktop installer below remains historical build output.

---

# Previous clear chat and interface refresh

The requested clear-chat/UI follow-up is implemented on `dev` in the working tree. See [UI_CLEAR_CHAT_REFRESH.md](UI_CLEAR_CHAT_REFRESH.md) for the control ACK/history fix, simplified Chats/Network screens, orange/neutral themes, profile/settings behavior, verification and installer. All Go checks, 33 frontend tests, TypeScript checks and hidden Electron regressions passed. The rebuilt installer and current source/binary hashes are recorded in [ui-refresh-evidence/artifacts.json](ui-refresh-evidence/artifacts.json). The running installed app was left untouched; install the new build on both PCs for physical-device confirmation. Step 3B/3C have not started.

The prior checkpoints below are historical. The latest installer replaces the artifact at the same filename in older reports.

---

# Previous peer and typing repair

MEASURED: the follow-up fixes for duplicate online/offline device entries and missing typing are implemented on dev. See [PEER_TYPING_FIX.md](PEER_TYPING_FIX.md) for the verified local installed-backend snapshot, failing/passing renderer tests and latest installer. Runtime fixes are in 5ae6326 and 6a136ea. Older address history is retained through aliases; typing cleanup and counters follow endpoint identity. The installer at the usual filename is rebuilt, so use the latest report/hash. The installed running app was left untouched.

The earlier Step 3A checkpoint below is historical. Its statements about unavailable diagnostics refer to that work; this follow-up read the local installed peer list and reproduced the two reported UI defects. Physical-PC confirmation after updating both installations remains pending. 3B/3C have not started.

---

# Current state — Step 3A checkpoint

MEASURED: Step 3A is implemented on dev, starting from tag step2-done (66c3223). The user authorized Step 3 without two-PC diagnostics. [STEP3A_REPORT.md](STEP3A_REPORT.md) contains the defect table, actual red/green output, build artifact and acceptance checklist. [KNOWN_DEFECTS.md](KNOWN_DEFECTS.md) records remaining work; [PROTOCOL.md](PROTOCOL.md) documents version 2. Source construction and package dependency boundaries from Step 2 are retained.

Only checkpoint 3A is authorized for this run. STOP before 3B and 3C until the user tests the same installer on both PCs and reports results. Message/typing delays, one-way discovery and notification failure on those physical PCs have no verified root cause. No diagnostic JSON/log evidence from those machines was available to quote. All measurements here are local tests or source inspection.

The historical text below describes Step 1 and its old gates, not current behavior. Its old source ranges, 90/101 observation, ACK semantics, duplicate typing paths and public HTTP bind are historical. Current behavior is the Step 3A report/protocol above.

# Historical Step 1 checkpoint

Later frontend checkpoint: see [FRONTEND_REPORT.md](FRONTEND_REPORT.md) for current frontend ownership and the conditional Electron ws fix. Paths and traces below describe Step 1. Go Step 2 has not started; physical two-PC causes remain unverified. Requested loopback/token security work is planned in [FOLLOWUP_PLAN.md](FOLLOWUP_PLAN.md).

Status: Step 1 only. Step 2 and Step 3 have NOT started. Two-PC root cause: NOT VERIFIED; it must use the diagnostics from both physical PCs. Source inspection below is MEASURED against Git tag `pre-refactor` (`fb1f35a51f8c4e21723096f68cc958db86b776e1`); ranges refer to that baseline, before timing additions. Performance observations are local and do not reproduce the reported LAN delay.

The starting working copy of `backend-go/main.go` contained only `-`. That edit was preserved in ignored `.codex-backup/main.go.before-step1.txt`, then the source was restored from HEAD. The branch was already `dev`. No changes were made to `main`.

## Inventory (MEASURED)

Baseline two-level tree, excluding `.git`, dependency contents and the local backup:

```text
.gitignore
backend-go/
  data/
  go.mod
  main.go
  main_test.go
  messenger-backend
  messenger-backend.exe
  test-backend
build-exe.bat
electron/
  data/
  dist/
  dist-installer/
  package-lock.json
  package.json
  resources/
  scripts/
  src/
  tsconfig.json
fix-firewall.bat
frontend/
  .next/
  dist/
  index.html
  out/
  package.json
  src/
  tsconfig.json
  vite.config.ts
index.html
metadata.json
NETWORK_DEBUGGING.md
package.json
README.md
scripts/
  package-backend.bat
  package-backend.sh
src/
  App.tsx
  ChatPage.tsx
  components/
  config/
  context/
  index.css
  main.tsx
  services/
  types/
  utils/
  vite-env.d.ts
test/
  composer_and_states.test.ts
tsconfig.json
vite.config.ts
```

The tree includes local generated `.next`, `out`, `dist` and installer artifacts; these are not additional source apps. The baseline DID contain two source frontends, `src/` and `frontend/src/`. Root `src/` had newer composer, delivery-state, diagnostics and memory changes. Step 1 promotes it into `frontend/src/` and removes the duplicate root source/entry/config. Root scripts now delegate to `frontend/`. Generated binaries and previous installer output are no longer tracked; local copies remain and are ignored. The backend remains a single main package, with an additive diagnostics file; there is no Step 2 package restructuring.

The 15 largest baseline source/config/document files by newline count (generated output, binary files and lockfiles excluded):

| File | Lines |
| --- | ---: |
| src/ChatPage.tsx | 3820 |
| backend-go/main.go | 3656 |
| frontend/src/ChatPage.tsx | 3077 |
| electron/src/main.ts | 1822 |
| frontend/src/utils/hooks.ts | 745 |
| src/utils/hooks.ts | 745 |
| src/services/api.ts | 529 |
| frontend/src/services/api.ts | 490 |
| backend-go/main_test.go | 384 |
| README.md | 341 |
| src/services/stomp.ts | 315 |
| frontend/src/services/stomp.ts | 298 |
| NETWORK_DEBUGGING.md | 264 |
| test/composer_and_states.test.ts | 247 |
| frontend/src/components/IdentityCard.tsx | 211 |

For completeness, the 15 largest baseline tracked text files including generated output and lockfiles:

| File | Lines |
| --- | ---: |
| electron/dist-installer/win-unpacked/LICENSES.chromium.html | 170512 |
| electron/package-lock.json | 5289 |
| src/ChatPage.tsx | 3820 |
| backend-go/main.go | 3656 |
| frontend/src/ChatPage.tsx | 3077 |
| electron/src/main.ts | 1822 |
| frontend/src/utils/hooks.ts | 745 |
| src/utils/hooks.ts | 745 |
| src/services/api.ts | 529 |
| frontend/src/services/api.ts | 490 |
| backend-go/main_test.go | 384 |
| README.md | 341 |
| src/services/stomp.ts | 315 |
| frontend/src/services/stomp.ts | 298 |
| NETWORK_DEBUGGING.md | 264 |

## Backend responsibilities (MEASURED source inspection)

| Baseline main.go lines | Responsibility / principal names |
| --- | --- |
| 28–143 | Runtime config, Peer/MessagePayload/PresencePacket/request/profile models, old HopTimings, Store state |
| 144–231 | DBPersistenceWriter: capacity-1 save signal, one-second debounce, snapshot, JSON marshal, temp file and rename |
| 232–384 | Store creation, random instance ID, profile/history load, sequence allocation, hop ring, IP/profile access |
| 385–493 | Local IPv4 enumeration/self filtering, peer upsert/listing, stale pruning |
| 494–745 | Message/history storage, ID/content dedup, paging, updates, delete/retry helpers, read state, clear, offline transition |
| 746–880 | Route-probe IP selection, physical/virtual interface priorities, adapter diagnostics |
| 881–1047 | UDP service state, bind/start/stop, listener, broadcasts, sweep scheduling, stale-peer goroutines |
| 1048–1189 | Discovery normalization, self filtering, HELLO/REPLY/BYE handshake, reply rate limit, UDP typing receive, prewarm and TCP probe |
| 1190–1332 | UDP broadcast and direct presence/typing serialization and writes |
| 1333–1469 | /24 UDP sweep, eight-wide TCP probe sweep, probe/PONG parsing |
| 1470–1511 | Deduplicator: bounded ID set/order, one instance-wide capacity of 1000 (despite per-peer comment) |
| 1512–1709 | PooledConn and PeerConnectionPool: dial, aliases, reuse, eviction/reset/prewarm, connection metrics |
| 1710–1791 | Pool heartbeat ticker, idle cutoff, serialized PING/PONG, missed-ping eviction |
| 1792–1841 | OutboundTask, result channel, PeerDispatcher with one FIFO worker and buffer of 64 per peer |
| 1842–1906 | TypingCoalescer and peer state: first send, 3-second rate limit, immediate stopped event |
| 1907–2045 | OutboxService: capacity-1 trigger, 400ms scan, offline deferral, retry/backoff, expiry, update pushes |
| 2046–2158 | TCP lifecycle/accept goroutine, remote identity learning |
| 2159–2285 | Newline-delimited JSON receive framing, PING/receipt/typing/clear handling, ACK before dedup/storage, async processing |
| 2286–2573 | Target resolution, prewarming, message dispatch, pooled write/read-ACK, one fresh retry, typing one-shot fallback, outgoing state |
| 2574–2625 | Separate asynchronous read-receipt connection |
| 2626–2819 | WSClient/WSHub, per-client writer/reader pumps, STOMP subset, topic fanout and slow-client drops |
| 2821–2947 | Handwritten RFC6455 upgrade, frame encoding/decoding |
| 2948–2969 | CORS and OPTIONS handling |
| 2970–3064 | Environment defaults, service composition/start, 5-second interface-change watcher |
| 3065–3626 | HTTP routes: health/memory/profile, peers/rescan/manual/ping, network/status, message/history/typing/read/clear, settings, prewarm/reset, diagnostics |
| 3627–3656 | HTTP bind/server deadlines, signal wait, UDP/TCP/HTTP shutdown |

Go package-scope mutable variables at baseline: NONE. State is in instances and closures in main; it is still highly coupled through Store service pointers. Step 1 adds only embedded read-only application-config bytes at package scope. The app name lives in `backend-go/app-config.json`, consumed by embedded Go config, renderer config, Electron logging/config and electron-builder.

### Mutexes, state and I/O (MEASURED source inspection)

| Owner | Protected state | Held during network/disk I/O? |
| --- | --- | --- |
| Store.mu RWMutex (126) | peers, message maps, profile | No direct disk write: persistence snapshots then releases it. **Indirect socket close and waiting on network locks in pruneStalePeers**: Store.mu -> pool.Remove -> pool.mu -> pc.mu -> conn.Close. Other store operations can wait behind this. Message pointers escape this lock; the disk snapshot copies slices, not pointed-to messages. |
| Store.hopMu RWMutex (137) | last 50 legacy hop rows | No |
| Store.seqMu Mutex (139) | sequence counters | No |
| UDPDiscovery.telemetryMu RWMutex (894) | receive/source/reply maps and last targets | Released before writes |
| Deduplicator.mu Mutex (1471) | seen map/FIFO | No |
| PooledConn.mu Mutex (1523) | shared connection transactions/liveness | **Yes**: message write + ACK read (2.5s deadline); heartbeat write + PONG read (2s); typing write (500ms); socket close. Lock acquisition itself has no timeout. |
| PeerConnectionPool.mu RWMutex (1539) | connection aliases/map | Dial occurs outside it. **Remove/ResetAll hold it while waiting for pc.mu and closing sockets**. Stats reads do not consistently acquire pc.mu. |
| PeerDispatcher.mu Mutex (1808) | per-peer channel map | No; worker does network I/O after releasing it |
| TypingCoalescer.mu Mutex (1844) | peer-state map | No |
| peerTypingState.mu Mutex (1849) | typing state/rate timestamp/timer pointer | No: network send is launched in a goroutine |
| OutboxService.mu Mutex (1912) | serialized outbox processing | **Yes**: held through every pending message's network attempt; peers are processed serially in this scan |
| WSClient.subsMu RWMutex (2631) | STOMP subscriptions | No: frame writer is a separate goroutine |
| WSHub.mu RWMutex (2744) | client map/fanout | No network write: only nonblocking per-client sends; slow-client close is spawned |

Atomic state: UDP isSweeping/appearOffline/lastSent/lastReceived/packetsSent/packetsRecv/bindFailed; pool retriesPerformed; WSClient.closed. New diagnostic locks protect bounded in-memory trace/observation data and are released before network/disk work. DiagnosticTrace.mark samples time after acquiring its lock so concurrent phases remain monotonic.

**Source-level risks, not a diagnosis of the PCs:** heartbeat failure on a second miss calls pool.Remove while still holding the same non-reentrant pc.mu, and Remove tries to lock pc.mu again. Opposite pool/connection lock orders also exist. This can leave future message/typing sends waiting with no deadline. Step 1 intentionally leaves the transport behavior unchanged and records `connection_lock_wait` without a matching `connection_lock_acquired` if it occurs.

## One message: UI click to the receiving UI (MEASURED source trace)

1. `frontend/src/ChatPage.tsx:handleSendMessage`: validate input, capture local performance origin, immediately clear/refocus composer, send stopped-typing if needed, allocate stable ID, add SENDING bubble. `dispatchSendMessage` runs without await in the composer. One AbortController per message. UI status helper prevents late HTTP results downgrading DELIVERED/READ.
2. `MessengerApiClient.sendMessage` -> `request('/api/messages')`. Electron path: preload `invokeBackend` -> main `ipcMain.handle('invoke-backend')` -> Node HTTP agent (maxSockets 6 / maxFreeSockets 4; requests can wait in this agent queue; 6000ms request socket timeout). Browser/direct-fetch path: AbortController timeout 4500ms for send, normally 5000ms for other calls. An unexpected IPC failure can fall back to fetch, causing an additional attempt with the same ID. The direct-fetch abort does not cancel an already-running Go send; the IPC path does not forward the renderer AbortSignal.
3. Go net/http handler goroutine decodes request -> `SendMessage`/instrumented `SendMessageObserved`. Contrary to its comment, the HTTP handler **waits for delivery processing**. It does not return immediately on outbox acceptance. HTTP server read-header timeout 5s, idle timeout 120s, no response/write timeout.
4. `PeerDispatcher.getOrCreatePeerChan` takes dispatcher.mu, creates capacity-64 channel and one goroutine per target if absent. Channel admission timeout 4s. Once admitted, `<-resultCh` has **no timeout**; resultCh capacity 1. The sequential worker calls `sendDirect`, so a message can wait behind earlier sends. A stopped TCP service does not currently close these worker channels.
5. Worker resolves peer with Store.mu.RLock, reads self profile under Store.mu.RLock, increments seq under Store.seqMu, constructs payload. `Store.addMessage` takes Store.mu, applies ID/content dedup and stores SENDING; releases lock; capacity-1 nonblocking persistence signal and WS push. Initial disk write is debounced **one second**, not synchronous durability.
6. `attemptDirectSend` -> pool.GetOrCreate: brief pool.mu, then reuse or Dialer timeout 2s outside pool lock. TCP_NODELAY and keepalive 15s. Then pc.mu serializes the full write/ACK transaction; waiting for this mutex has no timeout. Set read/write deadlines to one shared time 2.5s ahead; JSON plus newline write; `ReadBytes('\n')` ACK. **Any nonempty line counts as success; no ACK ID/type validation.**
7. On failure: pool.Remove (pool.mu then pc.mu, socket close), increment retry count, fresh dial 1.5s; fresh write and ACK read deadlines each 2.5s. No backoff between these two immediate attempts. The fresh connection is adopted by the pool but a deferred Close still closes it when the function returns (a source-level issue retained for later steps).
8. On success: outgoing message DELIVERED, Store.updateMessage under Store.mu, debounce-save signal, WS status push and buffered result -> HTTP JSON response -> UI status transition. On failure: remains SENDING, carries error, persists and triggers outbox. Renderer currently treats any non-FAILED HTTP response as DELIVERED, including SENDING; that mismatch is retained and documented.
9. Outbox: capacity-1 trigger or 400ms ticker -> obs.mu for entire scan -> Store.mu snapshot -> wait until NextRetryTime, defer offline peers 4s, online retries 0.5/1/2/5s, fail after two minutes. Uses its **own direct send path**, bypassing the per-peer dispatcher, so it can compete for pc.mu and duplicate an in-flight initial attempt. Successful retry pushes status. UI need not exist.
10. Other PC: TCP accept goroutine launches one handler per connection. Handler resets read deadline to 60s each loop, buffered 256KiB `ReadBytes('\n')`, JSON parse, self-profile read, immediate ACK write with 2.5s deadline **before** dedup, memory storage, disk or UI. Deduplicator.mu filters IDs. Accepted payload starts a new goroutine for peer registration, normalization and Store.addMessage.
11. Receiver Store.mu -> memory insertion -> capacity-1 persistence signal -> WSHub.broadcastTopic, capacity 512 nonblocking. Full hub queue silently drops baseline events. Hub goroutine JSON-encodes and wraps STOMP MESSAGE; h.mu.RLock + brief client.subsMu -> capacity-256 per-client channel. Full client queue schedules client.Close. Each client's writer goroutine performs a real socket frame write with 5s deadline; 10s heartbeat shares that writer's select. A message can wait behind buffered frames or an ongoing write.
12. Renderer native WebSocket callback -> `SimpleStompClient.handleFrame` -> JSON parse -> subscription handlers/event listeners -> ChatPage.handleIncomingMessage -> React state update/dedup/status, clear typing. Socket listener work is synchronous in the renderer thread; paint is scheduled by React/browser. A two-second conversation poll provides fallback/history sync when WS delivery is absent. The Electron main subscriber independently consumes the same topic for notifications.

```mermaid
flowchart LR
  UI[Composer + local duration] --> IPC[IPC/HTTP agent or fetch]
  IPC --> API[Go HTTP goroutine]
  API --> Q[Per-peer FIFO 64]
  Q --> C[pc.mu / write + ACK]
  C --> R[Peer TCP reader / parse / ACK]
  R --> S[Receiver memory + debounced disk]
  S --> H[Hub 512 / client queue 256]
  H --> WS[WebSocket STOMP]
  WS --> U[Renderer state]
  WS --> N[Electron main notification]
```

## One typing event (MEASURED source trace)

`handleTextareaChange` immediately emits a local STOMP `SEND /topic/typing` and separately POSTs `/api/messages/typing` on the first transition to typing. The socket emit also dispatches in-memory listeners; that SEND is **only rebroadcast on the same backend**, not forwarded to the other PC. Renderer inactivity sends stopped after 2s; clear/send sends stopped immediately. The renderer's first-keystroke guard does not itself refresh a continuing typing session every 3s.

The typing POST first pushes a local topic event, resolves target using a Store read lock if needed, then performs direct UDP typing (same discovery socket; no write deadline or ACK). In parallel, the coalescer uses its map/state mutexes to rate-limit TCP starts to 3s and spawns a goroutine. Stopped always spawns immediately. `SendMessage(TYPING)` bypasses the dispatcher and persistence but calls pool.GetOrCreate (2s dial), then waits on the **same pc.mu used by message ACKs/heartbeat**; sets 500ms write deadline and writes. It does **not drain the TCP typing ACK**. On failure a separate goroutine dials a one-shot connection (800ms) and writes (500ms). The HTTP endpoint only waits for the UDP write and coalescer scheduling, not completion of that TCP goroutine.

Receiver UDP listener parses typing, briefly Store.mu to update liveness, then hub queues. Receiver TCP handler parses typing, writes an OK ACK under a 2.5s deadline, then goroutine -> registerTCPPeer (Store.mu) -> same typing topic. Neither branch stores chat history or retries receiver typing. The renderer uses keys for peer ID/name/IP, starts a 2.5s safety expiry, hides on stopped or incoming message. Socket.on('typing') installs an extra topic handler and the STOMP parser also triggers typing listeners, so duplicate local handler calls are possible. No monotonic per-peer typing counter currently exists. Both UDP/TCP copies can reach the receiver with the same diagnosticId, deliberately exposing duplicate delivery paths.

## Timers/intervals of at least two seconds (MEASURED source constants)

These are configured durations, NOT a measurement of how long a physical-PC event waited. Baseline locations are supplied so identical constants can be found after additions. Sub-two-second timers on the send path are listed in the paths above too.

| Owner / baseline location | Duration | Can message/typing wait on it? |
| --- | --- | --- |
| Go Config / main 3007 | UDP broadcast 2s | Peer discovery may wait; known-peer send does not intentionally wait |
| Go sweep Start 967–976 | First minute 6s; then 30s (transition at 60s) | Discovery/recovery may wait; sweep is separate goroutine |
| Go Config.SweepInterval 3008 | 25s | UNUSED; real scheduling uses 6/30s |
| Go peer timeout/prune 984,3009 | 30s stale cutoff, scan every 15s | Stale presence can persist; pruning can block other work through pool lock/close |
| Go HELLO reply 1167–1174 | Rate limit 2.5s per IP | A rediscovery reply may be suppressed; normal sends do not wait directly |
| Go Store.addMessage 510–523 | Content duplicate window 6s | Does not sleep; can suppress an equal-body message with a different ID |
| Go pool dial 1582 | 2s | Yes, message and TCP typing cold connection |
| Go TCP keepalive 1558,1567,2164 | 15s | Kernel liveness aid, not a gate; cannot assume immediate idle-death detection |
| Go heartbeat 1711,1736 | Tick 10s; skip connections used <8s ago | No intentional wait for tick; sends share its pc.mu |
| Go heartbeat transaction 1755–1756 | 2s write/read deadlines, two misses | Yes via pc.mu; eviction locking risk described above |
| Go dispatcher enqueue 2358 | 4s | Messages may wait for admission; result wait itself unbounded |
| Go pooled send 2372 | 2.5s shared write+ACK deadline | Yes; starts only AFTER acquiring pc.mu |
| Go fresh retry 2456–2457 | 2.5s write/read deadlines | Yes, after separate 1.5s fresh dial |
| Go incoming socket 2171 | 60s read deadline | Idle socket read may wait; reader goroutines are per connection |
| Go incoming ACK/PONG/etc 2199,2208,2218,2239,2252 | 2.5s write deadline each | Yes, subsequent frames on that inbound connection await prior handler writes |
| Go coalescer 1894 | Starts no more often than 3s | Starts may be suppressed, not queued; stopped bypasses rate limit |
| Go outbox 1978–2027 | Expire 120s; offline retry check 4s; online backoff 0.5/1/2/5s | Yes for pending/queued messages; typing bypasses outbox |
| Go read receipt 2608,2613 | 2s dial and I/O deadline | Receipt may wait; own goroutine/connection |
| Go WebSocket 2638,2650,2655 | Heartbeat 10s; frame write 5s | Frame queue can wait on an in-progress writer; heartbeat not a prerequisite |
| Go network watcher 3041 | Poll 5s | Recovery/reannouncement may wait; no intentional known-peer send gate |
| Go HTTP server 3634–3635 | Header 5s; idle 120s | Header/keepalive lifecycle, not application-send scheduling |
| UI ChatPage 244–248 | Peers sync 15s | Missed presence push can await poll; current send not gated |
| UI ChatPage 424–428 | Diagnostics poll 5s, visible tab only | Only display refresh; not transport |
| UI ChatPage 487–494 | Received typing expiry 2.5s | Controls removal; not initial display |
| UI ChatPage 822–824 | Conversation/history sync 2s | UI can await this fallback if a WS event is lost |
| UI ChatPage 991 | Process metrics 4s, Diagnostics only | Only diagnostics traffic |
| UI ChatPage 1299–1308 | Idle stopped typing 2s | Yes, stopped event intentionally waits for idle |
| UI ChatPage 1423 | Copied IP feedback 2s | No |
| UI ChatPage 2460,2473,3746,3780 | Copied command feedback 2.5s | No |
| UI API request | Default 5s fetch timeout; send 4.5s; prewarm/reset 2.5s; connection probe 3s | HTTP/UI result can await timeout; Electron bridge uses its own 6s timeout |
| UI STOMP reconnect | 1.5^attempt seconds + <=500ms jitter, capped at 10s + jitter | UI event delivery unavailable until reconnect; history fallback remains |
| UI STOMP CONNECT | Advertises 10s/10s heart-beat | Client does not implement a heartbeat timeout/ticker; backend emits newline every 10s |
| UI hooks 76,394–473 | Poll default 3s clamped to >=4s; refresh fetch timeout 2.5s | Network identity/recovery display can wait |
| UI hooks 317–319,355–357 | Network toast clear 3.5s | No |
| UI hooks 674–681 | Min repeat ping 4s; failed-peer backoff 4s * 1.5^n capped at 30s | Offline rediscovery can await the next allowed attempt |
| UI hooks 707–716 | Initial offline sweep 2.5s; subsequent 8s default (min 3s) | Offline rediscovery can wait |
| Electron HTTP agent 30–31 | KeepAlive initial delay 60s; socket timeout 30s | Existing six-socket agent may queue API work; socket lifecycle is not a send interval |
| Electron health 161,215–224 | Each check timeout 2.5s; 25 attempts every 800ms default; later 20 attempts every 1s | Startup readiness/notification subscription can wait; existing sends do not intentionally await health poll |
| Electron tray 523–547 | Default 60s; UI choices 30s/60s/300s/never | Destroys renderer; subsequent notifications depend entirely on main subscriber |
| Electron sync IP helpers 981,1023,1136,1146,1159,1171,1275 | Child-process timeout 2s each | Blocking execSync can stall Electron's event loop, delaying IPC and notification processing |
| Electron invoke-backend 1213 | HTTP socket timeout 6s | Renderer HTTP result may wait; agent admission wait has no independent timeout |
| Electron TCP probe 1333–1357 | Default 2.5s, clamp 0.5–5s | Diagnostic probe only |
| Electron main WS 1666,1669 | Reconnect 2s | Notifications may wait for subscriber recovery |
| Electron resume reset 1723 | HTTP timeout option 2s | Background pool-reset request; no application-level wait on completion |

New Step 1 telemetry uses deferred zero-delay renderer observations and 1.5s telemetry request limits. The Copy action bounds independent snapshot requests/main IPC at 3s; this affects collection only, never messaging. No new >=2s transport interval was introduced. All existing timeouts/rate limits above are retained. The timing panel reuses the existing five-second diagnostics refresh rather than adding another poller.

## Electron notification path (MEASURED source; runtime NOT VERIFIED)

Electron main calls `connectMainWebSocket` after `waitForBackend(20,1000)` reports readiness. Exact URL: `ws://127.0.0.1:8085/ws`. Protocol: STOMP 1.2 CONNECT then SUBSCRIBE `/topic/messages` over RFC6455; JSON is inside STOMP MESSAGE bodies, not raw JSON notifications. Constructor/library: **`globalThis.WebSocket` with no installed WebSocket dependency**. Availability in the actual packaged Electron runtime is NOT VERIFIED; exceptions previously caused silent 2s retries. Step 1 exposes constructor availability, current connection state and last error without replacing that implementation. The renderer has a separate native WebSocket plus handwritten SimpleStompClient at `/ws-messenger`. Go registers BOTH `/ws` and `/ws-messenger`, so the path difference alone is not evidence of a bug.

Port handling differs from the brief: this source defaults to 8085 and accepts HTTP_PORT/BACKEND_PORT in Go, but has **no automatic 8080 fallback**. Electron and preload are fixed to 8085 and do not follow a backend on another port. Go HTTP currently binds `0.0.0.0`, also differing from the stated localhost-only service. Step 1 documents rather than changes these behaviors.

Main parses `/topic/messages`, ignores outgoing/read-receipt events, and notifies only when the window is absent/destroyed/unfocused/hidden/minimized. It increments badge, flashes an existing window, checks Notification.isSupported, constructs Notification, and calls show. AppUserModelId is `in.lymora.lan`. Click restores/creates renderer and opens sender's chat. A renderer-initiated show-notification IPC path also exists, but ChatPage currently relies on the main feed. Focus suppression is intentional existing policy.

When the renderer is destroyed after the tray timer, Go/outbox and main WS are intended to survive. The subscriber does not depend on renderer IPC to consume messages. If its runtime WebSocket constructor is missing, backend port differs or connection is down, it cannot show notifications; there is no polling notification fallback. None of those conditions is yet established on the two PCs. Step 1 records created/show-requested/**Electron show event**/failed/unsupported/suppressed status by event ID. `notification_shown` means Electron emitted show, not proof of a visible OS toast or Focus Assist setting. The Copy payload includes main WS state even when there are no message observations.

Packaged child stdout/stderr already flowed through writeLaunchLog. It now writes to `%APPDATA%\<name from app-config.json>\launch.log` (currently `%APPDATA%\Lymora LAN\launch.log`), including startup/bind/child failures and backend log output. Existing userData storage location is unchanged. A reused independently launched backend has no child stdout/stderr pipe; its preexisting output cannot be captured retroactively, which is included in the testing instructions.

## Duplicate, dead and unused material (MEASURED source inspection)

- Two frontends and two Vite/HTML/TS entry sets existed. Canonical frontend now contains the newer root UI, preserving the nonblocking composer and forward-only message-state helper. Root scripts delegate. The older root Vite detached binary-spawning plugin is removed with that duplicate entrypoint; development starts Go explicitly.
- Root React/Vite/Tailwind/type packages duplicated frontend dependencies. The root package now only orchestrates commands; its extra autoprefixer/esbuild/tsx dependencies are removed. Existing composer-state checks use Node 22 type stripping. Go has no third-party dependencies; Electron had no runtime WS library to import.
- Old packaged bundles and backend binaries were tracked and could silently be reused. They are now ignored generated artifacts. Fresh-build manifests bind frontend sources and backend source/binary hashes; packaging rejects stale or missing manifests and duplicate root src. An installed artifact from before Step 1 will not pass the new guard.
- Next/Spring comments and NEXT_PUBLIC compatibility names remain in older code, but no Spring/Next runtime is installed. Local `.next`/`out` are obsolete build artifacts; only `frontend/dist` is packaged. Compatibility environment names remain supported.
- `Config.SweepInterval` is unused. `peerTypingState.timer` is never created. `deleteMessage`, `retryMessage`, `getMessagesPaged` have no production callers/routes in the baseline (paging is characterized directly by a test; HTTP history still returns the whole list; saveToDisk is still called by profile updates). Retained backend helpers will be addressed during the approved behavior-preserving split, rather than deleting a persistence/API helper during measurement.
- `/topic/messages/cleared` is broadcast but the renderer listens via `messages_cleared` without a matching subscription/translation. Duplicate typing topic dispatch exists. These are documented, unchanged behavior.
- The browser diagnostics fallback fabricated process PIDs, RAM, goroutine and CPU values. It is removed; process metrics are unavailable outside Electron rather than invented. Electron also substituted 18.2 MB and an invented backend peak/CPU when data was missing; those substitutions are removed. The panel distinguishes Electron working sets from Go runtime Sys and marks unavailable values. Default socket diagnostics no longer start with made-up connected-client values.
- The old frontend composer tests partly simulate copied handler/state/CSS logic; only transition-helper calls exercise application code directly. Passing these tests is NOT a browser interaction or theme-readability measurement.

## Step 1 instrumentation and evidence boundaries

Backend trace ring: last 20 message/typing attempts, bounded phase/error lists. Phase fields are `elapsedMs` since local start and `durationMs` since preceding local phase, using Go monotonic time. Each row includes event ID, direction, protocol, target, each destination tried, actual TCP socket local/remote addresses and matched interface (or unknown), pool reuse/age, retries and errors. The active/advertised profile IP is not assumed to equal the routed TCP local IP. UDP per-datagram source selection is NOT VERIFIED. An incomplete row is intentionally retained when a lock, dial or ACK is stalled. A missing successful phase is not reported as zero latency. TCP read wait includes idle time and is explicitly labeled; it is not wire transfer time. `stored_in_memory` and `disk_flushed` are separate; no disk durability is implied by ACK or a queued save.

Renderer last-20 events record click/request/completion and local WS parse durations using performance.now. Backend keeps a bounded list of renderer/main observations received through a diagnostic-only endpoint. Main additionally keeps last-20 notification observations and WS status through IPC. A copy fetches a fresh backend snapshot plus a timing-only endpoint that does not take store/pool locks, and renderer/main state, interface/IP/adapters, connection stats, recent errors and measurement notes. UDP and TCP typing carry an additive diagnosticId; older JSON peers ignore that field. No payload contents or demo events are added to the UI.

Cross-PC UI-send -> backend-accept and backend-WS-write -> renderer-receive **one-way durations cannot be measured exactly by subtracting unrelated monotonic clocks**. The instrumented build records each endpoint's local segment and full request round trips, correlates with event IDs, and labels the unmeasured transit rather than inventing a number. Notification elapsed time uses Electron's receive callback as origin. All byte exchange/ACK acceptance/connection deadlines/rate limits/retry algorithms remain as found. The extra telemetry has some unquantified measurement overhead; no LAN performance claim is made.

Characterization covers loopback mutual discovery/reply rate limit/no reply loops/self filtering, TCP send/ACK, complete long payloads, exact-ID duplicate suppression, closed connection retry, successful-write/no-ACK timeout and retry, typing start/stop with no history, JSON history/paging/clear, outbox offline deferral/expiry/reload/online delivery, and actual WebSocket/STOMP message forwarding. Tests use temporary databases and loopback connections; they do not launch real LAN discovery or Electron. Fixed sleeps for receiver assertions are replaced with bounded waits on actual storage. Legacy 500ms loopback benchmark thresholds are reported as observations rather than guarantees; functional delivery/count/body assertions remain, for individual delivery, duplicate suppression and complete long payloads. The burst benchmark additionally reports how many of the 101 messages (including warmup) are in memory after a bounded five-second observation; it does not treat ACK count as proof of storage. The test writer's completion channel allows temp-directory cleanup to join its final flush. Early test runs exposed an unjoined outbox-test writer and occasional temporary-directory cleanup failures; the remaining unjoined writer is stopped before manual disk assertions. Final tests run three times to check the cleanup concern, with full output retained. A repeated local burst also measured 90/101 messages present after five seconds despite successful ACKs. This is an observation at that deadline, not proof of permanent loss or the two-PC root cause. The newly added 101-count assertion was removed from the preexisting observational benchmark because it imposed a new durability guarantee the baseline does not provide. Individual storage/body assertions remain. The complete failing exploratory output is preserved in [step1-observed-burst-gap.txt](step1-observed-burst-gap.txt). Receiver-worker scheduling and peer-registration phases were added to separate these waits from the socket read/ACK stages.

Baseline real failing test output: [baseline-test-output.txt](baseline-test-output.txt). Final measured command output and exit codes: [STEP1_VERIFICATION.md](STEP1_VERIFICATION.md). Build/run/two-PC collection steps: [STEP1_RUNBOOK.md](STEP1_RUNBOOK.md).

**STOP:** Do not start Step 2 until the user has installed this instrumented build on both PCs, supplied both Copy diagnostics payloads, and approved proceeding. No Step 3 root cause is claimed here.
