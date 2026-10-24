# Protocol at the Step 2 checkpoint

**MEASURED — source and real loopback contract captures.** Ports, field names/order/omitempty rules, deadlines, topic names and response meanings are retained. Captures are in `backend-go/internal/integration/testdata/contracts`; the safety-net commit predates package movement. Examples below reproduce serialization fixtures; they are not two-PC telemetry or performance observations.

Defaults: HTTP/WebSocket 8085, UDP discovery 8888, peer TCP 8889. HTTP_PORT takes precedence over BACKEND_PORT; a present invalid HTTP_PORT blocks that fallback. TCP_PORT, DISCOVERY_PORT and DATA_DIR retain their existing behavior. There is no automatic 8080 fallback. HTTP and TCP still bind `0.0.0.0`; UDP uses IPv4 wildcard. Loopback HTTP binding, restricted origins and per-launch tokens remain a separate Step 3 security change.

UDP uses one JSON object per IPv4 datagram, with **no trailing newline**. Property order follows `protocol.PresencePacket`:

| Field | Type | Omission |
| --- | --- | --- |
| diagnosticId | string | Empty omitted |
| id, displayName | string | Always present |
| tcpPort | integer | Always present |
| status, hostname, advertisedIp | string | Always present |
| type | string | Empty omitted |
| message | MessagePayload object | Nil omitted |
| body, targetPeerId | string | Empty omitted |

A captured HELLO:

```json
{"id":"contract-instance","displayName":"Contract Station","tcpPort":32101,"status":"ONLINE","hostname":"Contract Host","advertisedIp":"127.0.0.1","type":"HELLO"}
```

HELLO/ONLINE announce; REPLY responds only to a HELLO-like packet, with the existing strictly-greater-than-2500 ms per-IP reply threshold. REPLY/PONG/ACK normalize to REPLY. BYE/LEAVING or status OFFLINE normalize to BYE. TYPING is recognized before the status check. Unknown/empty types default to HELLO. Self filtering compares instance identity and local addresses, not hostname alone. Placeholder advertised addresses fall back to the datagram source.

Broadcast BYE/LEAVING have status OFFLINE. Direct BYE has OFFLINE, but direct LEAVING still has ONLINE. The 2 s broadcast, initial 500 ms sweep delay, 6 s/30 s sweep periods and /24 sweep behavior remain unchanged. Appear-offline suppresses ONLINE/HELLO broadcasts and sweeps, not every direct packet.

UDP typing adds diagnosticId, type TYPING, body `"true"` or `"false"` (a string, not a JSON boolean), and optional targetPeerId. It carries no nested chat message and expects no ACK. Receiver event is transient; no typing history/outbox is created.

TCP uses UTF-8 JSON followed by exactly one LF byte (`0x0a`), on persistent connections where applicable. The buffered reader consumes a complete newline-delimited object, including long bodies. Buffer size 256 KiB is not a wire-message size limit. MessagePayload field order is:

```text
diagnosticId?, id, seq?, localReceiveTimestamp?, type, from,
senderPeerId?, to, targetPeerId?, body, timestamp, createdAt?,
nextRetryTime?, attemptCount?, outgoing, status, errorMessage?,
transport?, advertisedIp?, displayName?, tcpPort?
```

`?` means Go omitempty. id/type/from/to/body/status are strings; seq is uint64; times are integer epoch milliseconds; attemptCount/tcpPort are integers; outgoing is boolean. Required zero fields remain serialized. Control frames use the same DTO, so empty id/to/body/status and zero timestamp/outgoing may still be present.

A captured inbound text frame, followed by LF:

```json
{"id":"contract-text","type":"text","from":"Contract Peer","to":"station","body":"true","timestamp":1,"outgoing":false,"status":""}
```

| Input type after trim/uppercase | Reply / processing |
| --- | --- |
| PING or PROBE | MessagePayload with type PONG, status OK and self display/IP/port; then asynchronous peer learning |
| READ_RECEIPT | `{"status":"OK"}\n`; asynchronously learn peer and mark messages from the provided from identity as read |
| TYPING | `{"status":"OK"}\n`; asynchronously publish typing; body true or 1 means typing |
| CLEAR_CHAT | `{"status":"OK"}\n`; learn sender then clear matching history |
| Other types, including text | `{"status":"DELIVERED"}\n` before dedup and asynchronous memory storage |

The table's `\n` is one actual LF, not two backslash characters. Duplicate ordinary message IDs still receive the same ACK. The sender accepts **any nonempty reply line** as success; it does not validate ACK type or message ID. Typing's pooled write still does not consume its ACK. These defects are not repaired here.

The normal outbound message fills sender identity, sequence, stable ID, timestamps, target, SENDING and retry metadata. After ACK it updates local memory to DELIVERED. Initial persistence is debounced one second, so neither send return nor ACK means the receiver or sender has flushed to disk. Failed immediate attempts remain SENDING and trigger the existing outbox.

Pool dial timeout is 2 s. Pooled message write/read share one 2.5 s absolute deadline after acquiring the connection mutex. Fresh retry dials for 1.5 s then sets read/write deadlines using separate 2.5 s clock samples. It is still adopted and then closed by the retained defer. Heartbeat ticks every 10 s, skips connections used within 8 s, and uses 2 s read/write deadlines. These timers are configured constants, not measured LAN delays.

Typing starts are coalesced to 3 s; stopped sends immediately. TCP write deadline is 500 ms, fallback dial 800 ms. Receipt uses its own asynchronous connection with 2 s dial/I/O deadline; its type is READ_RECEIPT, id is the message ID, from is self's peer ID and to is the requested target. The receiver's receipt ACK is not consumed by that one-shot sender.

WebSocket endpoints are both `/ws` and `/ws-messenger` on the same HTTP listener. They use the existing RFC6455 upgrade and handwritten text-frame reader/writer. Server text frames are unmasked with FIN/text opcode. Client mask handling is retained. Close frames end the read loop. Large 64-bit-length frame decoding retains its low-byte defect.

The application protocol is the existing STOMP subset, **not raw JSON over WebSocket**:

```text
CONNECT
accept-version:1.2

<NUL>
```

Server response is exactly `CONNECTED\nversion:1.2\nheart-beat:10000,10000\n\n<NUL>`. SUBSCRIBE records destination; SEND republishes its JSON body (or its string body if JSON parsing fails) to the selected topic on the same backend. That local SEND is not a LAN typing transport. UNSUBSCRIBE and DISCONNECT commands have no implementation and are ignored; socket close ends the connection. A compatibility raw-JSON input branch also republishes objects to `/topic/<event-or-type>` or `/topic/events`. STOMP headers/heartbeats keep their existing minimal parsing rather than gaining full STOMP conformance.

A message event is encoded as:

```text
MESSAGE
destination:/topic/messages

{"contract":true}<NUL>
```

`<NUL>` denotes one zero byte. The backend emits an LF heartbeat every 10 s. Socket writes have a 5 s deadline. The hub subscription has capacity 512; each client has capacity 256.

| Topic | Payload |
| --- | --- |
| /topic/messages | MessagePayload / status event |
| /topic/peers | Peer array |
| /topic/typing | peerId/from/senderIp/targetPeerId/isTyping/event/timestamp, with transport diagnosticId/diagnosticTransport on received LAN paths |
| /topic/profile | Self profile/peer |
| /topic/messages/cleared | peerId object |

The local typing topic omits transport diagnostic fields. Receiver UDP and TCP typing keep both delivery paths and may publish duplicates. Electron main consumes /topic/messages independently of the renderer; its pre-existing ws dependency remains unchanged in Step 2.

HTTP routes retain their original methods, response field names/types and quirks. Health accepts other methods; malformed profile PUT still returns the unchanged profile; read routes are not method-restricted; missing clear scope remains empty; JSON decode failures retain their error bodies. CORS still reflects arbitrary supplied origins and permits credentials, while empty/null origin uses *. No launch token is enforced.

**NOT VERIFIED:** two-PC delivery order/latency, UDP per-datagram source interface, actual installed Electron notification delivery, visible Windows toasts, router/firewall behavior, and clock synchronization. Contract normalization removes volatile numeric values/identities and normalizes collection order/duplicates; it freezes types/fields and selected exact bytes, not every possible timing, ordering, error or concurrency behavior.

