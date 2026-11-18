# Lymora security — explicit device pairing

Current source policy (S02, owner approved 2026-11-16): **compare the code and approve on both PCs before messaging**. This supersedes the earlier automatic first-contact policy. It is not a published release or independent security certification.

## What the application enforces

- Windows installation identities and their OS-protected private seeds remain unchanged. Electron supplies the owned Go child through stdin, not renderer IPC, argv or environment variables.
- LAN application connections require TLS 1.3 and an explicitly paired, non-blocked installation key. Unknown, legacy-unverified and pending devices cannot send messages, files, receipts, typing, group controls or remote-clear commands. Discovery exposes only its existing bounded metadata.
- Both people compare the same 256-bit transcript code through an independently trusted channel and explicitly confirm. Codes bind keys, hello versions, nonces, initiator/responder roles and the pairing protocol. Merely requesting pairing does not approve either endpoint.
- The backend persists a pending record after both signed confirmations, exchanges durable-store acknowledgements, then activates its approval. Half-completed records fail closed after restart. A dropped final exchange may require explicit re-pairing; this is not a claim of an atomic distributed commit.
- Saved approval survives restart. Blocking closes active connections and persists. Unblocking an already paired key preserves that key's approval; unblocking a never-approved key does not grant approval. An old/reset key cannot regain access by initiating pairing.
- Names, IPs, discovery and owner-signed group membership alone never approve a key. Group member acquisition uses the same pairing policy; existing group signatures and membership authorization remain. No group E2EE scheme or certification is introduced.
- Local HTTP/WebSocket token/origin checks, IPC ownership validation, attachment paths/checksums, consent and existing receiver authorization remain in force.

## Pairing UI

Open a conversation and choose **Review device**, or use **Settings → Privacy → Device privacy**. Request pairing, compare the displayed code on both PCs through a trusted channel, select the comparison checkbox, then confirm on each PC. The interface waits for the other person; one approval is insufficient. Incoming requests expose review, decline and block actions without silently stealing focus. Details show full fingerprints.

The shared poller performs bounded, non-overlapping local requests and does not create another STOMP connection. Histories stay readable while sending is paused. The notice describes pairing state; it does not assert that a person's real-world identity has been independently certified or that an offline connection is currently active.

## S05 security-status presentation

The conversation header's **Paired key** action reports saved mutual code approval, separately from online/offline presence. It does not certify a currently open TLS session, a person's identity, or disk encryption. Unknown/loading/unavailable, pending, expired/failed, legacy, blocked and reset states have different labels. A paired explanation appears for an empty conversation; other chats retain the compact header action while warnings remain visible. These are UI notices, never fake messages persisted into history.

Device privacy shows the saved approval time and fingerprint. Requests opened from a conversation or group member are scoped to that target; the general Privacy entry still lists all requests. Refreshes remain one bounded poller. After a successful security action, cached approval is invalidated, an older in-flight result is discarded, and a queued refresh checks the new state. Backend admission remains authoritative.

Group settings explain creator-signed membership and show each remote member's saved pairing against its exact signed device ID. A newly paired key at the same address is not the old signed member. Reviewing a member closes the group dialog before opening the shared Device privacy dialog. No group-wide secure badge or MLS/E2EE claim is added; membership, pairing, delivery and knowledge of offline changes remain separate.

## S06 attachment admission and storage limits

File ingestion is limited to four active preparation/receive jobs, with one incoming job per authenticated device. Before READY, a known incoming attachment reserves its size plus publication overhead against available disk and other outstanding writes, preserving a 256 MiB free-space reserve. Unknown-size folder/compatibility uploads check their writes through the same budget on the attachment volume. A disk query failure refuses the operation; there is no automatic insecure or unbudgeted fallback.

Folder/archive paths are validated, with 10,000 files and 32 segments maximum. Frontend enumeration/review shares its total file budget across dropped folders and limits directory visits too. Stop reading/cancel prevents partial review data from being submitted; already queued sends may still complete as explained by existing UI. Oversized/malformed, busy or low-storage uploads return actionable errors through existing review/notifications without changing the message ID for retry. There is no restored 25 MiB cap.

These process-local limits are not a guarantee against other processes filling disk, all resource exhaustion or compromised endpoints. A paired sender can occupy its allowed file job; broad traffic-rate/fairness and retention policy remain separate. No new wire status conveys precise remote disk details: an early sender-side refusal gives retry guidance, while the receiving PC's local diagnostics retain its actual error.

Normal failure cleanup removes only the temporary paths created by that job. Restart never sweeps ambiguous interrupted work or replaces an existing incomplete attachment pair. Preserve the profile and review retained work before manual storage cleanup. Fully saved files from a last-byte cancellation may remain unqueued; data inventory/retention is separate work. No history migration, trust reset, automatic orphan deletion or release occurs. See [S06 results](s06-attachment-protection-results.md).

## Protocol and compatibility

| Boundary | Current value |
|---|---|
| TLS | Exactly 1.3; no plaintext/TLS-1.2 fallback |
| Pairing ALPN / hello | `lymora-pair/2`, hello version 2 |
| Pairing domains | `lymora-pair-transcript-v2:lymora-pair/2`, `lymora-pair-confirm-v2` |
| Application ALPN | `lymora-data/4` |
| Clear-control ALPN | `lymora-control/1`, clear request version 1, fixed prepare/commit scope only |
| Discovery ALPN | Existing `lymora-discovery/1`, discovery controls only |
| Message-envelope / readiness version | Existing version 3; no encoding downgrade or claim that the old ALPN is accepted |
| Trust file | Same `data/trust-v1.json` filename, format version **2** |
| History | Existing `data/messengerdb.json`, schema **4**, validated 0–3 migration with exact-byte backup |

The application connection exchanges a bounded encrypted identity readiness acknowledgement before returning an admitted socket. Thus a TLS handshake alone is not reported as successful peer admission. Every actual application frame still passes the existing pinned-sender/recipient/version checks.

Old `lymora-direct/1`, `lymora-data/3`, `lymora-pair/1` application paths are refused. Update both PCs together. There is no hidden automatic-trust compatibility option. The unchanged message-envelope version is distinct from the newly versioned TLS admission policy.

S07 preserves these gates and adds conservative local recovery information. TCP unavailable, secure handshake unconfirmed, paired admission unconfirmed and invalid ACK are separate diagnostic categories; none certifies a peer's software version or changes trust. Retry expiry retains the last attempt's category in the existing local errorCode; wire copies omit local diagnostics. Direct failed-message explanations are visible without hover. Existing key-change/block recovery keeps priority. See the [protocol matrix](s07-compatibility-matrix.md), [verification](s07-compatibility-results.md) and [office upgrade procedure](s07-office-upgrade.md). Physical mixed-version rollout remains unverified.

Shared author editing remains unimplemented. Existing Edit for me changes only a private local overlay. The [M02 design proposal](m02-shared-edit-design.md) describes a possible dedicated edit purpose, original provenance and schema-5 state; these are **not active protocols or security guarantees** and require explicit implementation approval. See its [planned tests](m02-shared-edit-verification-plan.md). Current TLS/trust/history behavior above is preserved.

## Existing profile migration

The v1 file did not record whether a saved key came from automatic learning or human approval. All v1 accepted records therefore become **legacy-unverified**; no old key is promoted by assumption.

1. Validate the complete original trust file and local device identity.
2. Preserve its exact bytes in `trust-v1.json.before-explicit-pairing-v2.bak` with exclusive creation and checked write/sync/close. Never replace conflicting backup evidence.
3. Keep all public keys, fingerprints, links and block/reset decisions. Write version 2 atomically. History, attachments and private identity are not migrated or deleted.
4. On read, schema, backup or write failure, stop security startup instead of creating replacement empty trust. Electron gives copy-preserving recovery guidance.
5. Re-approve the same retained key on both PCs. For a changed identity, explicitly reset the saved link, pair the replacement, and retry intentionally. Background retries cannot change recipient keys.

Pending messages/group envelopes carry the locally reviewed pairing generation. Old work does not automatically resume after migration/re-pairing. Choose **Retry** after review. Direct schedules require edit/save to refresh the recipient approval; group schedule bindings include the reviewed member generations and require resaving if these change. Existing expirations and group delivery rules still apply. Pending legacy controls remain denied until the explicit applicable group action rebuilds/reviews them; they are not silently resent.

A v2 file is rejected by the old version-1 reader. Do not restore the old trust file as a compatibility bypass. Running an older executable with an intentionally restored older snapshot can restore its old policy; new code cannot control that executable. Any rollback needs a separate closed-app, copy-preserving review.

## Local files and recovery

| Path beneath Electron userData | Purpose |
|---|---|
| `security/device-key-v1.json` | OS-encrypted private seed, unchanged |
| `security/device-id-v1.txt` | Public identity marker, unchanged |
| `data/trust-v1.json` | Version-2 public keys, verification metadata, links and block state |
| `data/trust-v1.json.before-explicit-pairing-v2.bak` | Exact pre-migration trust snapshot |
| `data/messengerdb.json` | Messages, local overlays, groups, jobs and reviewed-queue metadata |

Close the app and preserve the entire actual user-data directory, including Electron `Local State`, security files, trust/history backups and attachments before manual recovery. OS protection may require the original Windows user/machine. No portable plaintext seed export or automatic key regeneration is provided. See `history-recovery.md` for non-destructive history recovery; a damaged trust file must not be replaced by an empty file or hand-edited into an approved state.

## Group security and S04 hardening

Existing groups use owner-signed membership/revisions and direct per-recipient approved TLS connections. The original owner key is retained across revisions; another genuinely paired member cannot take it over. Join/rejoin requires local consent. Signed removals reject old membership traffic after the receiving device applies the revision; offline devices learn changes asynchronously. Already received content cannot be recalled.

S04 now stages owner creation, consent, membership changes, invitations and explicit retry metadata through checked history replacement before publication/dispatch. A failed commit cannot expose tentative consent or roll back over a concurrent arrival/ACK. Post-replacement uncertainty retains the existing write-block/recovery guard. Explicit message/control retry refreshes only current approval for the original signed member key; background stale pairing tokens remain denied and no replacement key is silently substituted. Stale revision/key/pairing worker results cannot overwrite the reviewed outbox binding.

History schema, wire protocol and trust policy did not change. There is no shared application group key, epoch distribution or ratchet; do not label this verified group E2EE or instantaneous global revocation. New group cryptography needs an explicitly reviewed design. See [S04 results](s04-group-security-results.md) for evidence, remaining design and manual gates.

## Limits and verification

S03 transport verification is recorded in [s03-direct-security-review.md](s03-direct-security-review.md); the approved remaining clear-control fix is implemented in [S03 results](s03-durable-clear-results.md). Automated tests reject modified TLS records and captured ciphertext replay within/across sessions. Retained direct messages and tombstones deduplicate retries across history reload; this is not a permanent individual-message replay archive after intentional clear.

Both-device Clear Chat now uses a dedicated approved control channel and durable per-direction ordering/outcomes. Non-destructive preparation captures exact receiver-owned message instances before final confirmation; commit cannot include later arrivals or a new row reusing an old public ID. Duplicate preparation never expands scope, duplicate commit returns the recorded result, and stale/wrong-context operations are refused after restart. Production legacy `CLEAR_CHAT` and blind clear APIs are denied; no legacy downgrade is attempted. Both PCs need updated clear support, while ordinary paired data retains its current transport.

Pending/Confirmed/Not Confirmed describe actual local/peer acknowledgement state, not simultaneous deletion. Restart pauses unfinished work; retries require explicit action and retain scope. Schema 4 commits history and ledger together, with copy-preserving migration and fail-closed recovery. A missing history beside retained trust cannot silently reset the ledger. Recovery must not roll history back while keeping old remote-clear authorization; see [history recovery](history-recovery.md). These tests establish the documented scope only, not certification of all application-level replay or power-loss behavior.

History and downloaded files remain unencrypted at rest. Same-user malware, compromised endpoints and copies already received by another device are outside these protections. Blocking applies to a public-key identity, not every future key a hostile machine could generate; bounded request/rate controls remain necessary. Users must actually compare codes through a trusted channel; a checkbox cannot establish that a person did so honestly.

See `feature-progress.md` for current automated results and `manual-multi-pc-test-plan.md` for remaining physical/packaged gates. Automated loopback and renderer fixtures do not prove real office LAN, OS toast, packaged upgrade, power-loss or independent cryptographic properties. Historical results in `SECURITY_VERIFICATION.md` are retained as earlier snapshots, not proof of the current S02 policy.

## M02 author-edit development checkpoint

The owner approved and this source implements a separate `lymora-edit/1` pinned TLS purpose, schema-5 durable edit state and author-only edits to verified new originals. It preserves private corrections, original raw text, existing cryptographic identities/pairing and signed group membership. Direct/group scope, join generations, current owner trust and pairing gate delivery; old/unprovable originals remain local-edit-only. No plaintext/data-channel fallback or MLS was added. Older history readers refuse schema 5; migration preserves exact source bytes in an exclusive backup.

[Exact implementation, executed tests, rollback and manual limits](m02-shared-edit-results.md). This supersedes the earlier M02 design-only note for current development source, not the historical S04 checkpoint. No installer or production rollout is certified. Offline revocation is asynchronous; restored/cloned profiles, compromised endpoints and author equivocation remain limits. Stop for the owner before commit, push, release or M03.
