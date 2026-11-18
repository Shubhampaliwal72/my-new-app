# Security model and implementation decisions

This document records security decisions after F37. Existing audit evidence is in [feature-audit.md](feature-audit.md); current runtime behavior is in [security.md](security.md). Approval paragraphs below describe successive historical checkpoints; the current S03 decision is recorded immediately below.

**Current decision (2026-11-18):** S05 saved-approval controls are committed locally as `137ab7a`; the owner approved the [S06 resource plan](s06-attachment-protection-plan.md). Its [implemented/tested batch](s06-attachment-protection-results.md) adds ingestion admission, count/depth bounds, available-disk/future-write accounting, cancellation and owned temporary cleanup, preserving current trust/TLS/history/wire rules. Reservations are process-local, not an OS quota or full DoS/fairness guarantee. S06 is uncommitted; no push/release. [S07](s07-compatibility-handoff.md) is a proposal only. Production MLS remains **DEFERRED** under the [S04 decision](s04-mls-architecture-decision.md), preserving paired TLS and owner signatures. Names/presence never approve a key; membership does not approve replacements; a saved paired badge does not attest a live socket. F04 and broader F06 remain PARTIAL. Profile rollback and deferred secret/history/MLS guarantees remain unproved. No installed data was accessed.

**Current S03 decision:** the owner explicitly approved all four durable-clear foundations and then the fixed-scope prepare/commit amendment. S03 is implemented with authenticated control-only admission, durable immutable scopes/order/outcomes, checked schema-4 migration and honest acknowledgement UI. See [exact changes/results/limits](s03-durable-clear-results.md). No S04 design or implementation is authorized by S03 approval; no push or release occurred.

S01 identity verification is complete and committed as `abbd11a`. The owner approved the three choices in the [S02 pairing design](s02-pairing-design.md) on 2026-11-16. S02 is implemented in the current source; automated results and remaining manual gates are in `feature-progress.md`. No S03 or later roadmap task is authorized by that approval.

**Current checkpoint:** the owner subsequently approved committing S02 (`a5decfe`) and starting S03. The [S03 review](s03-direct-security-review.md) adds transport/replay/file/reload tests and records the remaining durable destructive-control replay gap. F03 remains partial; new destructive-control wire/storage decisions and S04 remain approval-gated. The S02-only authorization described above is historical.

The S03 verification checkpoint is now committed locally as `597dc13`. The owner approved preparing the [concrete durable-clear design](s03-durable-clear-design.md). Its four protocol, ordering, persistence/migration and UI decisions await implementation approval; the current runtime still uses the S02 policy and in-memory clear duplicate cache.

Subsequently the owner approved those four foundations with stronger scope/newer-message safeguards and a mandatory preflight stop for significant changes. The [scope preflight](s03-clear-scope-preflight.md) found that the draft's first-delivery, application-time deletion cannot satisfy those safeguards. Fixed-scope prepare/commit with persisted message-instance identity needs amendment approval before production work. No runtime policy, schema or user data has changed.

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
| Spoofed group administration | Original owner signatures, paired actor/recipient binding, signed revisions and local consent; S04 staged durable metadata/queue changes | Actual paired owner takeover/removed-member text/file tests pass. Key lifecycle, distributed revocation and role changes need reviewed design; no group E2EE claim |
| Hostile attachments/resource use | Existing path/checksum/decoder/interface guards plus approved S06 file/path/ingestion/disk budgets and pre-READY admission | Synthetic concurrent/low-space/failure/cancel and actual Windows query/TLS tests pass; broad traffic fairness/rates, persistent retention, physical low-disk/packaging qualification remain. No fixed 25 MiB cap or comprehensive DoS claim. |
| Local history loss | F37 now fails closed on invalid/unreadable/future history | Preserve-copy recovery tests now; fault injection/durable archive design later |
| Stale destructive-control replay | S03 fixed instance scopes and durable per-direction sequence/outcome ledger; legacy clear refused; scoped history/outcome committed together | Automated delayed/duplicate/out-of-order/restart/cache-eviction/crash/failure tests pass. Physical packaged/power-loss gates remain; intentional profile rollback and genuinely new authorized operations are separate threats |

## Recorded approval and remaining boundaries

The owner approved S02's necessary pairing, verification UI and compatibility gates using existing APIs, Settings, TLS and Ed25519 primitives. Pending requests, comparison confirmation, decline/block, durable approval and actual-state notices are implemented. This does not mark all F03/F04/F05/F06/F07 work complete or authorize another feature.

Accepted S02 decisions:

1. Require mutual code comparison and explicit confirmation; a request alone grants nothing.
2. Preserve contacts/history/keys and blocks, migrating v1 keys to legacy-unverified. Re-approval is required; queued work needs explicit retry/resave.
3. Pending/legacy peers may use bounded pairing/discovery controls only. Upgrade both PCs together; use trust format 2 and versioned TLS admission without plaintext/automatic-trust fallback.

Automated S02 coverage now exercises request → comparison → decision → persistence → protected messaging, migration, restart, blocked keys, concurrent requests, stale proofs and explicit retries. See `security.md` for current wire/state details. Physical validation, group cryptographic redesign and new shared message actions remain separate gates/proposals. S03 begins only after the next owner approval.
