# Lymora security — direct LAN messaging

Current policy, 2026-11-01: **select a nearby device and message directly**.
Device approval, Connect/Accept requests, fingerprint checkboxes and the chat
shield button are removed from the normal application interface. The user
explicitly requested this change after the earlier pairing implementation.

## What stays protected

- Messages, typing, delivery/read receipts and file/folder streams use TLS 1.3.
  There is no plaintext fallback and no internet account or certificate service.
- Each installation retains its Ed25519 device identity. Electron `safeStorage`
  protects the private seed using Windows OS-backed storage. The seed reaches
  the owned Go child through its private stdin pipe, never discovery, URLs,
  command-line arguments, diagnostics or chat history.
- The first encrypted connection learns the other device's public key
  automatically. Subsequent connections must use that same key. An unexpected
  replacement key cannot silently take over an existing saved conversation.
- Local HTTP/WebSocket remain loopback-only, token-protected and origin/host
  validated. Privileged IPC still validates the trusted application renderer.
- Message recipients, sender identities, signed group membership, bounded
  framing, attachment paths/checksums and existing history boundaries remain
  enforced. A blocked key cannot restore its own access by reconnecting.

This is **trust on first use (TOFU)**, not independent verification of a person's
identity. Any reachable nearby device can establish its first encrypted
connection and message you while LAN access is enabled. Names/IPs/discovery do
not authenticate a person. An active attacker on the first connection can
impersonate a device; encryption alone does not prevent that. Use a network you
trust. Discovery metadata remains visible on the LAN, and local history and
downloaded files remain unencrypted on disk. Malware controlling an endpoint or
the signed-in Windows user remains outside this protection.

## Automatic encrypted connections

1. Before an outgoing message is accepted, `DeviceFor` finds an existing saved
   key or opens a short TLS connection using ALPN `lymora-direct/1`.
2. Both endpoints prove possession of their Ed25519 certificate keys. Bounded
   encrypted hello frames exchange display names, listening ports and nonces.
   They are validated before a public key is saved. Certificates do not provide
   independent human authentication on first use.
3. Each side checks existing key/address bindings and block records, persists
   any new public key atomically, and exchanges readiness acknowledgements.
   Identity-only exchanges close without reaching the application-frame reader.
4. Message/file connections use the same TLS protocol and a pinned expected
   recipient key. Application frames are admitted only after the automatic
   exchange, with the sender/recipient checks still enforced.
5. Later launches reuse the saved keys. Discovery only suggests routes; a new
   route must present the saved key. Existing accepted keys are preserved.

The initial TLS dial/handshake has a two-second limit for key learning; the
encrypted hello/readiness exchange has a separate three-second deadline.
Inbound TLS capacity remains 32 operations. New identities are limited to five
attempts per source per minute with 128 tracked sources and 4096 saved records.
Known devices bypass the new-identity rate limit. File sizes have no new cap.

Both PCs need an updated build supporting the direct-connection ALPN. Older
approval-only builds cannot establish the new direct path. The old manual
pairing protocol/API remain for compatibility and characterization; current
messaging never depends on a pairing request, user confirmation or its timers.

## Privacy controls and changed keys

**Settings → Privacy → Device privacy** is optional. It lists known devices and
offers Block/Unblock. Blocking persists locally, closes active connections and
stops later messages/files from that saved key. Unblocking permits that same
saved key to communicate again, with no fresh approval workflow. Neither
operation deletes chat history or recalls a delivered copy.

If another PC deliberately replaces its identity, such as reinstalling after
deleting all app data, its new key is rejected for the old conversation. Check
with its owner, then use **Device key changed after reinstalling? → Review
saved key reset** and confirm. Reset releases that conversation's old binding
for a new first-use key, keeps history and leaves the old key blocked. It does
not silently redirect messages already bound to the old key. A failed direct
message now shows **Reconnect device**, which opens the matching reset controls
without navigating through Settings. After confirming the reset, explicitly
choose **Retry** to bind only that failed message to the new key. Automatic
outbox retries retain their original recipient. Reset keys cannot be restored
through Unblock.

Opening ordinary chats does not poll device-security state or show a security
banner. Privacy metadata is fetched when the optional settings panel opens.

## Groups, old history and queued work

New group creation learns members' device keys automatically and retains the
creator's signed, versioned membership. Only that creator can sign a rename,
member change or closure; authenticated members can leave. Older revisions and
conflicting definitions cannot restore removed members or reopen closed groups.
Offline management notices persist and retry until acknowledged (blocked or
invalid destinations expose a retryable failure). A recipient still explicitly joins a
group invitation; this is group membership consent, not device approval.
Joining/sending can learn other members' keys automatically, but each must match
the key in the owner's signed membership before being saved. A paired or
automatically learned member cannot impersonate another member.

Old groups retain history. Their original creator still enables the signed
membership format, and recipients accept the resulting group invitation.
Unsigned legacy history is never retroactively authenticated. Delegated admin roles,
remote message editing/deletion, shared polls and group ratchets are not added.

The first new key uses the selected/current conversation address. This preserves
local history without an approval dropdown, but does not prove who authored old
records. Already pinned conversations cannot automatically move to a new key.
Recipient-bound outbox jobs and schedules retain those bindings; blocked or
changed keys cannot redirect them. Old unbound queued messages still require
an explicit Retry, rather than silently sending historical drafts.

`DEVICE_KEY_CHANGED` and `DEVICE_BLOCKED` are distinct local error codes, carried
in failed-message history, WebSocket status events and HTTP errors. They drive
the recovery action without falsely marking a discovered peer offline. Existing
history with the older combined error text also gets the reconnect action;
text matching affects presentation only and never changes trust.

## Local files, startup and recovery

The existing userData layout and trust-file version remain unchanged:

| Path beneath userData | Purpose |
| --- | --- |
| `security/device-key-v1.json` | OS-encrypted private seed. |
| `security/device-id-v1.txt` | Public identity marker detecting loss/replacement. |
| `data/trust-v1.json` | Saved public keys, routes, conversations and block records. |
| `data/messengerdb.json` | Existing local messages, profile, groups and jobs. |
| `data/messengerdb.json.before-security-v1.bak` | Retained pre-security history backup. |

Missing/corrupt protected keys still stop startup instead of silently replacing
an identity. The owned-child PID/protocol/key readiness checks and parent-EOF
shutdown remain. Back up the entire userData directory with the app closed,
including Electron's `Local State`. OS-backed recovery may require the original
Windows user/machine. Keeping app data through reinstall preserves keys; deleting
it removes identity/history. There is no portable plaintext private-key export.

## Implementation and verification

`internal/security/automatic.go` owns automatic hello exchange, atomic key
learning, expected signed-group-key checks and new-identity rate limits.
`tls.go`, `store.go`, `control.go`, `groups.go` and production composition use it
while preserving key binding and block/reset actions. The renderer removes the
approval components, provider/poller and composer gate, and reuses the existing
dialog, theme tokens and HTTP client for optional privacy controls. Onboarding,
Help, README and the installer's security description reflect this policy.

See [SECURITY_VERIFICATION.md](SECURITY_VERIFICATION.md) for measured test results
and limits. Go tests cover actual loopback encryption and composed messaging;
renderer tests use isolated API fixtures. Physical two-PC deployment, hostile
LAN captures, power-loss recovery and independent security review remain checks
outside those automated results. No security certification is claimed.
