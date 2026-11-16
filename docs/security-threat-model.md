# Security model and implementation decisions

This is a planning document following the F37 history-safety fix. It changes no runtime policy. Existing evidence is in [feature-audit.md](feature-audit.md); current behavior is documented in [security.md](security.md).

S01 identity verification is complete and committed as `abbd11a`. The owner approved the three choices in the [S02 pairing design](s02-pairing-design.md) on 2026-11-16. S02 is implemented in the current source; automated results and remaining manual gates are in `feature-progress.md`. No S03 or later roadmap task is authorized by that approval.

**Current checkpoint:** the owner subsequently approved committing S02 (`a5decfe`) and starting S03. The [S03 review](s03-direct-security-review.md) adds transport/replay/file/reload tests and records the remaining durable destructive-control replay gap. F03 remains partial; new destructive-control wire/storage decisions and S04 remain approval-gated. The S02-only authorization described above is historical.

## Assets and boundaries

- Preserve device-key continuity, contacts/trust decisions, direct/group history, attachments and private local API credentials.
- Electron owns OS-protected identity storage and supplies the owned Go process through stdin. The React renderer reaches protected loopback HTTP/WebSocket and typed IPC. LAN discovery/address metadata is untrusted routing input.
- Current source uses TLS 1.3 with installation-key pinning and explicit mutual comparison/approval. Automatically learned v1 keys migrate to legacy-unverified; private identity and history remain. Group membership signatures and per-device transport encryption do not establish a reviewed group E2EE protocol. Older published binaries retain their old policy until separately upgraded.
- JSON history and attachments are not encrypted at rest. Same-user malware/compromised endpoints and a malicious intended recipient are outside current guarantees. F37 protects failed-load originals, not every disk/power failure or privileged external modification of a file while the service is running.

## Threats and proposed next acceptance gates

| Threat | Current boundary | Next-stage decision/test |
|---|---|---|
| First-contact LAN impersonation | S02 requires mutual code confirmation; no automatic learning path | Users must compare through a trusted channel; physical-PC and independent adversarial review remain |
| Changed/revoked/blocked key | Existing pins and local block controls | Preserve history while refusing replacement; test both directions, reconnect and restart |
| Mixed versions/downgrade | Versioned `lymora-data/4` / `lymora-pair/2`, unchanged message envelope 3; old automatic paths refused | Coordinated upgrades required; physical mixed-version rollout remains manual, broader F07 review pending |
| Spoofed group administration | Signed creator revisions and membership checks | Review trust dependencies before role/key changes; no new group E2EE claim |
| Hostile attachments/resource use | Existing path, checksum, decoder and interface guards | Agree explicit byte/count/disk bounds as a separate F06 slice; no silent cap in this patch |
| Local history loss | F37 now fails closed on invalid/unreadable/future history | Preserve-copy recovery tests now; fault injection/durable archive design later |
| Stale destructive-control replay | TLS records reject network replay; current clear-request duplicate ring is bounded and in memory | Review durable authenticated action ordering/idempotency and atomic persistence before changing clear-chat semantics; do not claim restart-safe control replay prevention |

## Recorded approval and remaining boundaries

The owner approved S02's necessary pairing, verification UI and compatibility gates using existing APIs, Settings, TLS and Ed25519 primitives. Pending requests, comparison confirmation, decline/block, durable approval and actual-state notices are implemented. This does not mark all F03/F04/F05/F06/F07 work complete or authorize another feature.

Accepted S02 decisions:

1. Require mutual code comparison and explicit confirmation; a request alone grants nothing.
2. Preserve contacts/history/keys and blocks, migrating v1 keys to legacy-unverified. Re-approval is required; queued work needs explicit retry/resave.
3. Pending/legacy peers may use bounded pairing/discovery controls only. Upgrade both PCs together; use trust format 2 and versioned TLS admission without plaintext/automatic-trust fallback.

Automated S02 coverage now exercises request → comparison → decision → persistence → protected messaging, migration, restart, blocked keys, concurrent requests, stale proofs and explicit retries. See `security.md` for current wire/state details. Physical validation, group cryptographic redesign and new shared message actions remain separate gates/proposals. S03 begins only after the next owner approval.
