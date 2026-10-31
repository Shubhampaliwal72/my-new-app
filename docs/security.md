# Lymora device security

Implemented on the `dev` working tree after explicit approval on 2026-10-31.
This documents the implementation, its migration requirements and its limits.
It is not an independent security audit or a certification.

## What changes for a user

1. Update **both PCs** with a fresh build of this code. Old plaintext peers cannot communicate with this secure version. No installer was generated during this task.
2. Open a conversation and choose its shield icon, or open **Settings → Privacy → Paired devices**.
3. Request pairing with the other PC. Both users open Paired devices and compare **all eight groups of the full 64-character session fingerprint**, in person or through another channel they already trust. Do not approve a mismatch.
4. Each user explicitly selects the existing conversation to link, checks the fingerprint comparison and history-link confirmations, then chooses Confirm match. One user's approval is insufficient.
5. If confirmation is interrupted, cancel and repeat pairing on both PCs. A local success display alone cannot prove that the other computer has retained its state; a subsequent authenticated connection also requires its current trust.
6. Unpair device closes active local connections and prevents further communication until explicitly paired again. It retains chat history and cannot recall copies already delivered elsewhere.

Existing onboarding completion, LAN consent, notification settings, startup settings and download preferences remain in their existing local stores. No new account, email, phone, internet service, camera permission or automatic contact approval is introduced.

## Identity and private-key storage

Each installation has an Ed25519 key. Its stable device ID is `device-v1-` plus SHA-256 of the version label and the 32-byte public key. The public-key fingerprint uses the complete SHA-256 digest. Names, hostnames, IPs, ports and discovery packets are not identity proofs.

Electron main creates/loads the key after the OS key store becomes available. The existing Electron 32 API `safeStorage` encrypts the seed using its OS-backed storage. On Windows this uses DPAPI; another process running as the same Windows user is outside this protection. Unavailable encryption, Linux `basic_text`, corrupted ciphertext, a missing previously-created key, a changed public marker or a mismatched trust-store identity stops startup. There is no silent plaintext storage or key regeneration fallback. See [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage).

Files beneath Electron's existing userData directory:

| Path | Contents and purpose |
| --- | --- |
| `security/device-key-v1.json` | Versioned OS-encrypted private seed. Never part of chat JSON. |
| `security/device-id-v1.txt` | Public identity marker; detects loss/replacement before a new key is generated. |
| `data/trust-v1.json` | Version, this installation's device ID, paired public keys/fingerprints, explicit conversation links, last verified routing addresses and revocation state. No private keys. |
| `data/messengerdb.json.before-security-v1.bak` | Durable pre-security history backup, created before opening the production LAN listener. |
| `data/messengerdb.json` | Existing history, preferences/profile and groups. Historical records are retained. New outbound jobs contain recipient identity bindings; secure groups contain signed membership and local invitation consent. |

Private startup material travels once through the owning Electron child's stdin pipe. It is excluded from command-line arguments, environment variables, URLs, discovery, HTTP responses, diagnostics and launch logs. Go clears the decoded seed/startup buffer after deriving its key. JavaScript strings and runtime-owned crypto objects cannot be guaranteed to be zeroized immediately.

The same buffered stdin reader then monitors owning-parent EOF. An independently launched old backend cannot substitute for the owned secure child: Electron verifies the announced secure protocol and expected public device ID in addition to PID and bound ports.

Back up the **entire userData directory with Lymora closed**, including Electron's OS-key-store metadata such as `Local State`, the security directory, trust state, database and attachments. Backing up the encrypted seed alone is insufficient. OS protection may bind recovery to the original Windows user/machine; this is not a portable plaintext key export. Uninstall/reinstall while retaining app data preserves the identity. Explicitly removing app data removes keys as well as local chats. Lost-key recovery requires the original protected state or a deliberate new identity and re-pairing; automatic rotation and a portable key-export/reset wizard are not implemented.

## Pairing protocol

Pairing uses its own TLS ALPN, `lymora-pair/1`. Before trust exists, a self-signed certificate proves possession of its key but does **not** establish trust.

The comparison digest binds a version/domain label, initiator/responder roles, both full public keys, both independently generated 256-bit nonces, advertised names and listening ports. Both sides display the same complete digest. Each user's approval produces an Ed25519 signature over that session-specific transcript digest. Neither an unsigned confirmation nor a signature for a previous transcript is accepted. No six-digit truncated code is used.

Both valid confirmations are required before durable trust is written. A stored-confirmation exchange follows; detected disconnects revoke the affected local pairing. As with any distributed exchange, a final acknowledgement can be lost: the UI does not treat one endpoint's status as proof of the other endpoint's storage. TLS data admission independently checks current local trust on both endpoints, so a partial state cannot silently authorize communication at the unpaired endpoint. Repeat explicit pairing after an interrupted exchange.

Pairing controls are length-prefixed and limited to 16 KiB. Requests are limited to five per source IP per minute, at most eight displayed sessions, at most 128 current rate-limit sources, and 32 concurrent inbound handshakes/control operations. These are abuse limits, **not address-based trust**. Initial handshakes/control greetings have short deadlines; comparison expires after two minutes. Requests can be rejected/cancelled and completed notices dismissed.

## LAN transport and authorization

Production composition always requires a protected identity and security manager before starting transport. It uses Go's standard-library TLS 1.3 with mutual Ed25519 certificates, disabled session tickets/resumption, and application public-key pinning. It never falls back to plaintext, TLS 1.2, public certificate authorities or hostname matching. Ordinary LAN use does not require internet connectivity, OCSP or a shared remote wall clock. See [Go crypto/tls](https://pkg.go.dev/crypto/tls) and [Go crypto/ed25519](https://pkg.go.dev/crypto/ed25519).

`InsecureSkipVerify` appears deliberately inside the configuration because Web PKI/hostname verification is replaced by mandatory `VerifyConnection`: it checks TLS version, exact ALPN, a self-signed Ed25519 certificate, possession through TLS, the expected public-key-derived device ID, and the current local trust record. Omitting that replacement verifier would be unsafe.

| Path | Protection |
| --- | --- |
| Direct chat, replies and delivery ACKs | Pinned mutual TLS on pooled/fresh connections; protocol 3 and message-ID/status ACK checks. |
| Typing | Dedicated short TLS connection with the same pairing policy; no plaintext UDP typing bypass. |
| Read receipts and clear-for-both | TLS, authenticated sender-to-conversation binding and existing command handling. |
| Files/folder ZIP streams | Dedicated TLS connections, existing streamed transfer, safe metadata/path handling and checksum/storage ACK. No new file-size cap. |
| Groups and group files | Per-recipient pinned TLS, owner-signed immutable membership and authenticated actor/recipient checks. |
| Discovery | UDP remains advisory and publicly observable. It carries presence/routing/public identity hints, not private message/file content. TLS discovery ALPN reveals only the already-public display name. |
| Renderer/main to local service | Existing loopback-only HTTP/WebSocket, random per-launch bearer token, host/origin validation and trusted-window IPC validation remain in force. Security management is inside this boundary. |

Every application payload must name the TLS-authenticated sending device and intended receiving device. JSON cannot populate the internal authenticated-context fields. Actor addresses supplied in messages do not override that context. Incoming chat/control frame reads are bounded to 1 MiB, including unterminated frames; file bytes stream separately.

Addresses only locate a candidate for the pinned identity. A discovery hint can suggest a changed address after the last verified route fails; the expected device key must still authenticate before the route is promoted. A hint cannot replace a public key or select a different recipient for a queued message. Secure-mode history/read/status/dedup operations use explicit conversation namespaces, with no automatic hostname, IP-only or port-fallback history merging. Historical contacts remain visible for explicit linking.

Existing isolated plaintext characterization fixtures retain an injectable transport without a manager. This is test composition compatibility, not a production option, environment switch or handshake fallback. Production refuses missing identity material and Electron rejects an old plaintext child binary.

## Groups and migration

New groups require paired members. Their creator signs the full immutable group definition, including each member's device ID and the owner's public key. Receivers verify that the authenticated invite sender is that owner. Incoming messages/files must match an actor and recipient in the signed definition. A paired member cannot impersonate another member or change the membership signature.

An invitation is stored as **pending approval**. Its member list is available before accepting. Sending/receiving group content requires local acceptance and paired member identities. Existing groups keep their history and are initially unverified: the original local creator chooses **Secure existing group**, each participant pairs the necessary devices and explicitly accepts the signed invitation. Migration preserves old messages/local edits; it does not retrospectively authenticate their authorship.

This release deliberately keeps membership immutable. It does not add role changes, remote editing/deletion, polls, reactions, shared pins, owner transfer, a group ratchet or MLS. Pairwise TLS plus signed membership is the implemented group protection; it is not a stronger group E2EE claim.

## Queues, schedules and revocation

New outbound messages retain the recipient's cryptographic device ID. An unpaired/revoked or changed-key recipient is a user-action security failure, not a successful delivery or an endlessly retried network failure. Legacy queued messages with no binding fail with an explicit review/retry instruction. Explicit Retry after pairing can bind an old unbound failed message; an already-bound message cannot silently move to a different device key.

Schedules bind either a device ID or a hash of the signed group membership. Unpaired/revoked recipients, pending group consent, changed membership, and legacy unbound jobs pause sending. Editing and saving a job is the explicit confirmation step after migration. The existing UTC/timezone handling, local persistence and offline scheduler remain.

Unpair persists revocation and closes tracked inbound/outbound pooled, typing and dedicated file connections. Each later frame and connection admission checks current trust; resumption is disabled. Frames already admitted may be completing local processing, and already-delivered copies cannot be recalled. A filesystem failure is reported as a failed security action rather than a false success; resolve it and retry. Re-pairing uses fresh nonces and explicit confirmation. A replacement key requires unpairing the previous identity first, then a fresh comparison and explicit history-link consent. The old key remains revoked and old records are not relabelled. Messages already bound to the previous key cannot be reassigned by Retry; resend as a new message if appropriate.

## Source changes and why

| Files | Purpose |
| --- | --- |
| `README.md` | Replace obsolete standalone/plaintext startup guidance with the protected Electron startup and pairing instructions. |
| `electron/src/deviceIdentity.ts` | OS-protected key creation/loading, public marker and loss/corruption checks. |
| `electron/src/main.ts`, `backendStartup.ts` | Private startup handoff and refusal of an outdated/mismatched child; existing menus, branding, icons, installer/signing/version pipeline remain unchanged. |
| `backend-go/cmd/messenger/security.go`, `main.go`, `wire.go`, `startup.go` | Backup, private-frame decoding/EOF, production security composition, public identity/capability readiness and verified-route updates. |
| `internal/security/identity.go`, `manager.go`, `store.go` | Ed25519 identity, trust lifecycle, stable recipient binding and atomic public trust storage. |
| `internal/security/tls.go`, `routing.go` | TLS/ALPN verification, revocable connections, advisory-route handling and read-only discovery probe. |
| `internal/security/pairing.go`, `pairing_state.go`, `control.go` | Bounded full-fingerprint/signed pairing, explicit history linking/key replacement and token-protected local security actions. |
| `internal/security/groups.go` | Signed membership, group actor/recipient checks and scheduled membership binding. |
| `internal/transport/{service,secure,pool,send,receive,typing,receipt,attachments,heartbeat,listener,resolve,prober}.go` | Apply one security boundary to every production LAN path, bounded reads and current trust checks. |
| `internal/messaging/{service,accept,send,receive,group_security,groups,group_receive,group_delivery,group_attachments}.go` | Preserve delivery workflow while binding actors/recipients and enforcing explicit group consent. |
| `internal/domain/{security,message,peer,profile,registry,peer_addresses,group,scheduled}.go` | Public identity/security metadata, internal authenticated context, stable job targets and group consent. |
| `internal/storage/{group_security,secure_history,messages,history,profile}.go` | Durable group consent/migration and device-scoped histories/status/dedup without changing old content. |
| `internal/app/{service,security,group_security,scheduled}.go`, `internal/httpapi/{router,groups}.go` | Protected local pairing/group controls and scheduler policy. |
| `internal/discovery/{manager,broadcast,direct,sweep,receive,learn}.go`, `internal/protocol/{presence,tcp,limits}.go` | Public route hints, secure probes, protocol 3 and bounded framing. |
| `backend-go/go.mod`, `internal/architecture/dependencies_test.go` | Go 1.25 minimum and an explicit isolated security-package dependency boundary; no new Go dependencies. |
| `frontend/src/features/security/{api.ts,SecurityCenter.tsx,PairingSession.tsx,styles.css}` | Shared pairing UI, full fingerprint, two explicit consent choices and unpair controls using existing theme/dialog components. |
| `frontend/src/app/App.tsx`, `features/messaging/ConversationHeader.tsx`, `features/onboarding/{PermissionsSettings,NetworkStep}.tsx`, `features/settings/SettingsDialog.tsx`, `index.css` | Mount the shared security center, chat/settings entry points, accurate privacy copy and existing global stylesheet entry. |
| `frontend/src/features/groups/{types.ts,GroupWorkspace.tsx}`, `types/{messenger,guards}.ts`, `features/contacts/peerIdentity.ts` | Secure-group migration/acceptance UI and protection against name-based identity/history merging. |
| `frontend/src/features/support/content.ts`, `electron/resources/license.txt` | Explain actual transport protection and local-storage limitations without certification claims. |
| New Go security/migration/composition/protocol tests; Electron key/readiness/native tests; frontend security/unit/renderer fixtures and smoke tests | Exercise rejection, migration and existing functionality. Protocol golden fixtures now explicitly expect version 3. |
| `scripts/run-security-native.cjs` | New standalone test launcher for two real Electron OS-key-store launches; writes only ignored test data. |
| `docs/SECURITY_PHASE2_PROPOSAL.md` | Record approval of this foundation while retaining the broader historical proposal for reference. |

## Verification and remaining limits

See [SECURITY_VERIFICATION.md](SECURITY_VERIFICATION.md) for commands/results, initial failures corrected during validation, and tests that could not run. Tests exercise actual Go TLS/pairing and production composition on loopback, and actual Windows Electron key storage. Renderer fixtures test UI behavior, not the cryptographic protocol.

Two physical Windows PCs, real installer upgrade/uninstall, hostile-router capture, long-duration transfer interruption, and independent review of the pairing/migration design remain deployment checks. Automated loopback tests are not proof of every physical LAN or operating-system notification condition. Discovery metadata, traffic timing/size, local plaintext history, compromised endpoints and a malicious authorized recipient remain outside the stated confidentiality boundary. Local revocation is unilateral; it does not remotely erase another PC's trust/history.
