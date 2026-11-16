# Security decision baseline — next stage not approved

This is a planning document following the F37 history-safety fix. It changes no runtime policy. Existing evidence is in [feature-audit.md](feature-audit.md); current behavior is documented in [security.md](security.md).

## Assets and boundaries

- Preserve device-key continuity, contacts/trust decisions, direct/group history, attachments and private local API credentials.
- Electron owns OS-protected identity storage and supplies the owned Go process through stdin. The React renderer reaches protected loopback HTTP/WebSocket and typed IPC. LAN discovery/address metadata is untrusted routing input.
- Production uses TLS 1.3 with installation-key pinning. First contact automatically learns a key (TOFU); that does not verify a person's identity. Group membership signatures and per-device transport encryption do not establish a reviewed group E2EE protocol.
- JSON history and attachments are not encrypted at rest. Same-user malware/compromised endpoints and a malicious intended recipient are outside current guarantees. F37 protects failed-load originals, not every disk/power failure or privileged external modification of a file while the service is running.

## Threats and proposed next acceptance gates

| Threat | Current boundary | Next-stage decision/test |
|---|---|---|
| First-contact LAN impersonation | First key is learned automatically | Approve explicit consent and independent fingerprint comparison; test no sensitive application action before the selected approval policy |
| Changed/revoked/blocked key | Existing pins and local block controls | Preserve history while refusing replacement; test both directions, reconnect and restart |
| Mixed versions/downgrade | LAN protocol 3, direct-connection ALPN, no plaintext fallback | Agree office upgrade/legacy-pin treatment; test clear refusal rather than bypass |
| Spoofed group administration | Signed creator revisions and membership checks | Review trust dependencies before role/key changes; no new group E2EE claim |
| Hostile attachments/resource use | Existing path, checksum, decoder and interface guards | Agree explicit byte/count/disk bounds as a separate F06 slice; no silent cap in this patch |
| Local history loss | F37 now fails closed on invalid/unreadable/future history | Preserve-copy recovery tests now; fault injection/durable archive design later |

## Approval required before implementation

Propose one F02/F05/F07 slice using existing pairing APIs and Settings, not a new crypto protocol: pending requests, Accept/Decline/Block, fingerprint comparison, persistent verification state, and accurate connection notices derived from real session state.

Settle these first:

1. Keep automatic first-use trust, or require explicit first-contact approval? Recommendation for the documented security target: explicit approval, with fingerprint comparison explained separately from approval.
2. How should existing TOFU pins migrate? Recommendation: retain contacts/history/keys and label them unverified until explicitly reviewed; agree any resulting communication restriction before rollout. Never silently promote them to human-verified status.
3. Which capabilities may a pending/legacy peer use, and must offices update together? Recommendation: no messaging/file/destructive shared actions until approved; disclose mixed-version incompatibility and retain no plaintext fallback.

After approval, implement a small tested path: request → review/fingerprint → decision → persisted trust → protected send/receive → restart/revoke. Cover concurrent requests, spoofed identities, replays, key changes, block/unblock, negative authorization, existing data migration and offline reconnect. Group cryptographic redesign and new shared message actions remain separate proposals.
