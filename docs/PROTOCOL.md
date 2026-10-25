# Protocol — Step 3A, version 2

MEASURED: source and real loopback captures. This is still newline-delimited JSON; the bidirectional length-prefixed protocol belongs to checkpoint 3B. Both PCs must install this build together. A v1 status-only reply is rejected as an invalid ACK; no compatibility or version-mismatch UI is claimed yet.

Defaults: local HTTP/WebSocket 8085, LAN UDP discovery 8888, LAN TCP 8889. HTTP_PORT takes precedence over BACKEND_PORT, with no automatic 8080 fallback. Local HTTP binding is addressed in 3A; token/origin restrictions remain in FOLLOWUP_PLAN.md.

## Version 2 changes and reasons

- TCP messages and control payloads carry protocolVersion:2. Message acknowledgements are exactly {"protocolVersion":2,"type":"ACK","id":"the-message-id","status":"DELIVERED"} followed by LF. The sender validates all four fields on both pooled and fresh retry connections. READ_RECEIPT and CLEAR_CHAT return the same ACK envelope with status OK. PING/PROBE return a versioned PONG.
- Receiver order: parse, atomic ID-only dedup and owned memory insertion, ACK, publish events, queue debounced persistence. Repeated IDs are re-ACKed without a second insert/event. DELIVERED means stored in receiver backend memory; it does not promise disk durability, a rendered bubble, or an OS notification. A missing/empty message ID is not acknowledged.
- TCP identity carries the sender's advertised tcpPort and senderPeerId. The observed source address plus advertised listening port identifies the peer. The accepted socket's local/ephemeral port is never used as the remote listening port.
- TYPING is one-shot best-effort TCP, with no ACK, retry, history or outbox. It never waits on the message transaction lock; it is dropped if that connection is busy or another typing write is outstanding. typingCounter is an optional monotonically increasing sender counter. Receiver typing topic events include counter when supplied. UDP typing and the local typing topic echo are removed.
- UDP datagrams carry protocolVersion:2, use one JSON object without LF, and retain their existing discovery fields. Direct LEAVING now uses OFFLINE, matching BYE and broadcast departure. A newly learned/offline peer triggers HELLO back; HELLO replies remain rate-limited to avoid loops. Legacy UDP typing can provide a presence hint but never a typing indicator.

All other message DTO fields retain their names, order and omission rules. Version is injected only into wire copies, not HTTP/history message objects. Existing HTTP and WebSocket golden captures are byte-identical in this commit. A later 3A acceptance commit changes only the POST /api/messages response status to SENDING; delivery arrives through the existing messages topic/history.

The 256 KiB buffered TCP reader consumes complete LF frames. This checkpoint does not add the 3B 1 MiB length-prefixed framing or transport redesign. Existing dial, write/ACK, heartbeat and retry deadlines otherwise remain unchanged. RFC6455 framing and STOMP topics are unchanged; the two reproduced hub/framing defects are explicitly deferred to 3C.

## Golden changes in this version commit

MEASURED: regenerated through real loopback contract tests, not hand-edited expected output. Three removed captures describe traffic that is no longer sent: tcp-reply-TYPING and both udp-typing captures. The others add version, validated ACK identity, advertised listening identity, or correct LEAVING status.

- tcp-outbound-heartbeat.golden
- tcp-outbound-message.golden
- tcp-outbound-receipt.golden
- tcp-outbound-typing.golden
- tcp-reply-CLEAR_CHAT.golden
- tcp-reply-PING.golden
- tcp-reply-PROBE.golden
- tcp-reply-READ_RECEIPT.golden
- tcp-reply-TYPING.golden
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
- udp-typing-false.golden
- udp-typing-true.golden

Evidence: [wire capture regeneration](step3a-evidence/06-wire-goldens.txt), [failing baseline](step3a-evidence/03-delivery-before.txt), [passing regressions](step3a-evidence/06-protocol-after.txt). These prove behavior on local test sockets, not two-PC performance or a diagnosis of the user's LAN.

## Immediate HTTP acceptance (Step 3A)

POST /api/messages validates the target/body, assigns an ID and per-peer sequence, stores SENDING, enqueues without waiting for sockets, and returns an owned SENDING snapshot. A full lane retains the pending message for the scanner. One per-peer worker handles initial attempts and persisted retries; the scanner does no network I/O. The legacy synchronous dispatcher capability has bounded admission/result waits. The only changed HTTP golden is http-send-message.golden: DELIVERED becomes SENDING; all other bytes/fields remain identical. WebSocket goldens remain unchanged. DELIVERED is published only after the matching receiver-memory ACK.

## Peer/typing repair after the 3A checkpoint

The local HTTP/WS peer DTO optionally includes aliases (an array of retired endpoint IDs). Peers with a discovered hostname/listening-port match and at most one live endpoint are presented through a preferred address; raw records remain available for persistence/history. Partial TCP updates preserve hostname. This does not alter TCP/UDP frame bytes or protocol version 2, and all existing golden files remain unchanged. The renderer uses a single increasing counter stream, so each peer receives an increasing subsequence even when its address changes.
