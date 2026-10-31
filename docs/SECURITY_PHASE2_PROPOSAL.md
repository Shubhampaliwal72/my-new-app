# Phase 2 security architecture — proposal only

Status: **device-security foundation approved and implemented on dev, 2026-10-31**. The user approved persistent device identities, explicit full-fingerprint pairing, TLS-only LAN transport, revocation, local access protection and testing. See [security.md](security.md) for the actual implementation, migration, limits and remaining checks. The sections below retain the historical wider proposal; they are not a claim that every proposed feature is implemented or independently reviewed.

## Goals and threat boundary

Current usability policy (2026-11-01): the user explicitly removed device approval. Messages and files now establish TLS and learn first-use public keys automatically, with later key-continuity checks and blocking retained. There is no Connect/Accept or fingerprint-comparison workflow. This does not authenticate a person's identity on first contact and permits nearby devices to initiate messaging. See [security.md](security.md) for the current behavior; pairing requirements below describe the historical proposal.

Protect LAN conversations against passive observation, impersonation, message modification, and unauthorized device access. An IP address, hostname, display name, discovery packet, existing conversation, or successful TCP probe is never proof of identity.

Compromised endpoints, malware running as the signed-in user, screenshots, and files already delivered to another device remain outside transport protection. Pairing does not identify a legal person. Local API access tokens from Phase 1 are separate credentials and must never become LAN identity keys.

## Persistent cryptographic identity

- Generate a persistent Ed25519 device identity using a supported cryptographic library. Derive the stable device ID from a versioned hash of its public key. Names and addresses become mutable metadata associated with that identity.
- Store the private key outside chat-history JSON, protected by the operating system's credential storage and application-user file permissions. Transfer it to the Go service through an authenticated, private process channel; never put a long-term private key in command-line arguments, discovery, diagnostic snapshots, or logs.
- Evaluate Electron/OS key-storage guarantees on every supported platform. Refuse silent plaintext fallback when a secure key store is unavailable. Windows protection does not defeat other processes running as the same user; Linux `basic_text` is not acceptable for identity-key protection. See [Electron safeStorage platform guarantees](https://www.electronjs.org/docs/latest/api/safe-storage).
- Reinstall/backup/restore and deliberate identity reset need explicit UX. A different key is a different identity even when its name/IP matches an old contact. Never silently replace a pinned key.

Ed25519 is a signature algorithm, not an encryption algorithm. It would authenticate the device's public key and signed protocol data. See [RFC 8032](https://www.rfc-editor.org/info/rfc8032/).

## Authenticated pairing

Suggested states: `discovered → pairing → paired → revoked`, with expiry/cancellation returning to unpaired. Neither discovery nor clicking a name completes pairing.

1. A user explicitly starts pairing; the receiver explicitly accepts the request to compare identities.
2. Establish a temporary, bounded pairing session. Bind both public keys, fresh nonces, protocol versions, and role labels into an authenticated transcript. Do not treat an initially self-signed certificate as trusted merely because the handshake succeeded.
3. Verify the full key/session fingerprint through an out-of-band channel: scan a QR code or compare a sufficiently strong, reviewed human-verifiable representation on both devices. No camera permission is required for a manual comparison path. The current app requests no camera access.
4. Both users confirm the match. Persist the pinned public keys only after the protocol's authenticated mutual-confirmation step. Partial pairing, mismatched fingerprints, and lost confirmation must not leave one endpoint silently marked trusted.
5. Rate-limit requests and attempts, expire sessions, bound pending state, and allow dismissal/blocking without accepting messages or file bytes.

Do not invent a six-digit pairing algorithm by truncating a hash. A short-code alternative requires a reviewed commitment/SAS or PAKE design, a vetted implementation, and explicit analysis of online guessing and active MITM probabilities. A QR/full-fingerprint path is the conservative initial proposal; final UX/protocol selection needs approval.

## Encrypted and authenticated transport

Use supported TLS 1.3 implementations with mutual device authentication and pinned public keys. Use application-specific identity verification rather than public-web hostname matching: addresses locate a candidate; the pinned cryptographic identity authorizes it. Public certificate authorities, internet connectivity, OCSP, cloud accounts, and external clocks/services must not be required for ordinary LAN communication.

TLS 1.3 provides authenticated encryption and ephemeral key exchange. The current specification is [RFC 9846](https://www.rfc-editor.org/info/rfc9846/), which supersedes RFC 8446. Before implementation, audit the chosen Go toolchain/library against current requirements; this repository currently declares Go 1.19 even though local verification uses a newer toolchain. Do not claim standards compliance merely because a connection says TLS 1.3.

Cover **all** application traffic: messages, typing, receipts, clear commands, file offers/content, group invitations/membership changes, and delivery acknowledgements. Unauthenticated discovery may remain minimal and advisory; do not send private message/profile payloads in discovery. UDP typing must move to authenticated sessions or use a separately reviewed authenticated datagram design; plaintext UDP cannot remain an alternate bypass.

Disable 0-RTT for state-changing messages. Keep stable message IDs and deduplication inside authenticated identity namespaces, bound frame sizes and deadlines, validate sender identity against the connection, and separate discovery/prewarm/pairing operations from data authorization. Retain dedicated file streams and verify byte limits/checksums in addition to TLS.

Keep the existing message states, outbox behavior, and timing diagnostics. Security errors must not be reported as successful delivery or retried indefinitely as network errors. Store pending outbox targets by device identity rather than old IP address, and pause sends when pairing is absent/revoked.

## Groups

The current group implementation fans messages out to members. Pairwise authenticated TLS can protect each direct member connection, but it does not by itself establish group membership authority, prevent sender impersonation by a group member, or provide a group ratchet.

Define signed, versioned group membership state, explicit invitation acceptance, creator/admin authority, sender binding, replay protection, and removal semantics. A paired member cannot automatically authorize unrelated new devices. Evaluate whether pairwise protected delivery plus signed envelopes meets the product requirement; a shared encrypted group protocol such as MLS would be a separate larger design decision. Do not advertise stronger group end-to-end security than the chosen implementation actually delivers.

## Revocation, rotation, and loss

- Local revocation must immediately reject new sessions, close existing pooled sessions, stop incoming/outgoing data, and pause queued messages/transfers for that identity.
- Clear any session tickets/resumption state that could bypass revocation; consult current trust on every authorization decision. Do not trust a connection simply because it was opened earlier.
- Preserve history by default. Revocation cannot retract already delivered messages/files or force an offline peer to delete its copy.
- Key rotation requires proof from the old key plus explicit policy/user confirmation, or complete re-pairing. An IP/name match is never an automatic recovery path.
- Losing the private key requires a new identity and re-pairing. Avoid silent key regeneration while continuing to show old contacts as paired.

## Existing-contact and protocol migration

1. Back up the local database and add a versioned trust store keyed by cryptographic device IDs. Existing contacts/history remain intact but initially **unpaired**.
2. Let users associate an old conversation with a new identity only after pairing and explicit confirmation. Keep address aliases as routing hints, never authorization rules. Do not merge equal names automatically.
3. Display an unobtrusive pairing action when attempting communication with an unpaired contact. Pairing should not require a new account or unrelated personal data.
4. Use an explicit secure protocol version/capability negotiation that resists downgrade. The secure release should not silently fall back to plaintext for older peers; explain that the other device needs updating/pairing.
5. Preserve old history locally, while marking old records as historical/unverified where appropriate. Never relabel historical plaintext messages as encrypted or authenticated.
6. Make interrupted migrations resumable and reversible before activation. Avoid a partially migrated trust store that silently permits legacy plaintext traffic.

Blocking old plaintext peers is an intentional Phase 2 compatibility change requiring separate approval and a coordinated rollout to both PCs. It is **not** enabled by Phase 1.

## Approval and verification gates

Before coding: choose the pairing protocol, identity/key-store ownership, secure transport/protocol version, group security model, and legacy-client policy. Produce a threat model and review the dependency/toolchain support. Obtain explicit approval.

Then test spoofed names/IPs, address changes, active MITM pairing, fingerprint mismatch, timeouts/restarts, replay, oversized frames, downgrade attempts, concurrent pairing/revocation, session resumption after revocation, identity loss/rotation, offline startup, file integrity, group membership authority, database migration, and outbox/history preservation. Packet captures on both physical PCs must show that every intended protected data path is actually encrypted. External security review should precede encryption/pairing claims in the product UI.


## Feature-expansion decisions proposed for approval (2026-10-28)

Status: **security foundation approved; broader shared feature expansion remains pending**. Remote message editing/deletion, reactions, pins, polls, mutable group roles and membership administration are not implemented by the security-foundation task. Current implementation details take precedence in [security.md](security.md).

1. **Identity and storage:** Go standard-library Ed25519 identity with stable SHA-256 public-key device IDs. Electron safeStorage protects the private-key file on Windows; send decrypted startup material through the managed child's private stdin startup frame, never command-line arguments, discovery, logs, HTTP diagnostics or history JSON. Fail closed if OS protection is unavailable. Preserve the parent-EOF shutdown behavior after the startup frame.
2. **Pairing:** Explicit requests accepted on both computers, full SHA-256 fingerprint/QR comparison, then signed mutual confirmation with fresh session nonces. Do not implement a shortened six-digit scheme. Discovered devices remain unpaired until both confirmations complete. Pairing is offline and needs no camera or account.
3. **Transport:** TLS 1.3 with mutual certificates and public-key pinning on the current LAN port. Before pairing, only bounded pairing requests are allowed. After pairing, bind every sender, ACK, typing event, file and group envelope to the authenticated connection. No plaintext fallback or 0-RTT mutation requests.
4. **Protocol:** A new secure protocol version and explicit capabilities. A peer without the required capability receives a clear update/pairing message; no mutation is disguised as a normal message or accepted on an unverified PONG. Persistent event IDs and actor sequence/revision checks reject replays without relying on remote wall clocks.
5. **Messages:** Only the original authenticated author may edit/delete for everyone. Use expected revisions and durable tombstones; receipts/history merges cannot restore deleted text. Local delete remains local and cannot imply recall. Existing unauthenticated historical messages remain historical/unverified; do not retroactively assign cryptographic authorship.
6. **Reactions/pins/polls:** Signed actor-bound events with membership revision. Each voter has one current vote per poll; poll creator can close it. Current members react; owners/admins manage shared group pins. Direct shared pins require the authenticated conversation participants. Bound sizes and counts and persist pending events for offline delivery.
7. **Groups:** Owner issues signed, monotonically versioned membership snapshots. Admins can request invitations/removals through the owner; owner grants/revokes admin roles. This avoids inventing multi-writer membership consensus. If owner is offline, administration waits; existing members can continue messaging. Leaving is explicit; owner must transfer ownership or close the group before leaving. Removal affects future delivery, not files/history already received.
8. **Migration/revocation:** Back up JSON first. New versioned trust/event stores; old contacts start unpaired and are linked to history only after explicit verified pairing. No automatic IP/name trust or group approval. Revocation closes sessions, pauses jobs/outbox/transfers for that identity, rejects stale membership, and preserves local history.
9. **Release verification:** Security review and tests for spoofing, replay, downgrade, revoked keys, interrupted pairing, identity loss, unsafe paths, unauthorized edits/admin changes and owner-offline conflicts. Two real Windows PCs and packet capture must verify all intended traffic paths are encrypted before any encryption/authentication claim.

Approval requested: identity/key ownership, full-fingerprint mutual pairing, TLS-only migration with no plaintext fallback, owner-authoritative group administration, and the historical-data policy above. This changes compatibility with old clients and requires updating both PCs together.
