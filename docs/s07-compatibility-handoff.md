# S07 / F07 — proposed compatibility review after S06

Prepared 2026-11-18; subsequently approved by the owner after S06. The bounded review/guidance batch is implemented and tested, uncommitted: [results](s07-compatibility-results.md), [matrix](s07-compatibility-matrix.md). This original proposal is retained as scope history. Preserve current explicit pairing/TLS/current-key admission and schema-4 history safety. Do not introduce MLS, an automatic-trust option, silent fallback, new security rollout or real-profile migration from this handoff.

## Existing evidence to reuse

Current `security/tls.go` pins device identity, requires TLS 1.3 and exact supported ALPNs. S02 uses `lymora-pair/2`/trust format 2, S03 uses `lymora-data/4` and `lymora-control/1`, while the ordinary message envelope stays version 3. Legacy automatic paths are refused. `security/store.go` preserves/migrates old trust as unverified; F37 and S03 refuse future history/older readers without overwriting. These already have security/composition tests; do not rebuild them from baseline audit wording.

`frontend/src/features/security/connectionIssue.ts` classifies saved-key/blocked errors for targeted recovery; broader protocol incompatibility is currently explained through generic connection/update error text. S05 exposes saved approval honestly; it does not claim that a discovered version guarantees an admitted session. S06 keeps file ACK/version formats unchanged and refuses unsafe file admission rather than downgrading.

## Proposed next bounded task

1. Inspect exact supported version/capability/discovery paths and tests. Build a concrete current/old/future/missing-version matrix for pairing, direct data, clear controls, groups and files; use archived fixture readers where appropriate.
2. Improve only evidenced missing incompatibility explanations using existing errors and UI. Distinguish unreachable/offline, mismatched protocol, unpaired/blocked and changed key without certifying discovery-provided version metadata. Preserve actionable update-both-PCs and copy-preserving recovery guidance.
3. Test downgrade refusal, unknown/future capabilities, reconnect/restart, old queued work, trust/history continuity, accurate frontend guidance and absence of plaintext/legacy fallback. Keep successful current-version direct/group/file flows.
4. Document an office upgrade procedure using copies/backups and disposable profiles, preserving matching identities/trust/history/clear ledgers. Do not run installations, downgrade profiles or publish a release as a test shortcut.

Present a design gate before any new ALPN/wire version, trust-policy change, migration or incompatible rollout. Review S06's remaining broad rate/fairness/manual checks separately; they are not silently marked complete by S07. After that one task and verification, stop for commit/next-feature approval as requested by the owner.
