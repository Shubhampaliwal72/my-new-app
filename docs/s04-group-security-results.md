# S04 secure groups — hardening checkpoint

Date: 2026-11-17. Starting commit `ec8f4a7`; working branch `dev`. The owner authorized starting S04. Previous/new F04 status: **PARTIAL → PARTIAL, with existing-path hardening implemented and tested**. The shared group-key lifecycle remains a design gate. Do not mark all F04 complete or start S05 automatically.

## Preserved functionality

Retained owner Ed25519 signatures, explicit S02 device approval, original-owner pinning, signed revisions, per-recipient TLS 1.3 fan-out, invitation consent, creator administration, leave/removal/rejoin generation checks, history/files and durable offline membership notifications. No new encryption, group key, trust model, schema/wire/ALPN change or frontend redesign. History remains schema 4, trust format 2, group security version 1 and envelope 3.

Only the desktop repository changed. No installed user's data, private identities, trust records or attachment bytes were opened/reset/migrated. Website, release version and installer are untouched. After verification the owner authorized committing this hardening checkpoint and preparing the remaining S04 group-key design. The commit containing this note is the tested hardening checkpoint; no push or new encryption implementation is authorized by that approval.

## Reproduced defects and fixes

1. **Tentative consent/revision and rollback loss.** Old group writes changed live state before checked persistence, then restored an older whole record on failure. A pre-fix regression observed tentative consent/revision. Such rollback could discard a concurrent arrival or delivery update. Extracted S03's staged transaction into a shared helper: independent snapshot, existing ordered locks held through replacement, live state published only after success. Regression tests cover blocked readers plus preserved concurrent arrivals/ACKs on success and failure. S03 semantics/failure guards remain.
2. **Explicit retry kept stale pairing consent.** A real paired fixture reproduced failed delivery after explicit retry following mutual re-pair. Message/control retry now refreshes only current approval for the original signed member key, commits the reviewed outbox and then enqueues. Stale background work remains denied. IDs, payloads, recipient scope and applicable revisions remain; removed recipients are skipped and replacement/blocked/unapproved keys are not substituted.
3. **Creation succeeded before durable owner state.** A pre-fix injected write failure reproduced successful creation before a checked owner-record save. Creation now commits signed owner metadata and invitation outbox before dispatch; invitation retry uses the same boundary. Failure yields no tentative owner record/orphan invitation.
4. **Stale worker results could overwrite queue bindings.** Delivery updates reject mismatched membership revision, target key or pairing token. Shared status aggregation preserves truthful per-member retry/delivery state without restoring old metadata.

Expected pre-fix failures are in ignored `.build/s04-baseline-{group-transaction,retry,creation}.log`; current regressions pass. A new fixture initially compared a nil delivery map to the repository's normalized owned empty map; the fixture now captures the actual stored baseline. No timeout or existing assertion was relaxed.

## Group-key lifecycle review — still requires a decision

There is no shared application-layer group secret/ratchet today. Each sender sends directly to signed intended members over approved TLS connections; existing TLS manages transport session keys. Owner membership signing uses the stable installation identity. This patch neither rotates that identity nor distributes epoch keys or retroactively protects plaintext history.

A device applying removal refuses old membership traffic and invalidates pending old-revision work. An offline device cannot know an owner revision it has not received. Already received history cannot be recalled; already admitted in-flight transfers are distinct from future sends. Existing UI describes asynchronous removal/closure and pending updates. No verified group E2EE, historical forward-secrecy, post-compromise recovery or global atomic-revocation claim is justified.

Before new cryptography, review/approve: (1) the intended threat model and whether direct TLS fan-out suffices or an established application group-encryption protocol is needed; (2) owner authority, epoch transitions, offline synchronization, removal/rejoin and historical access; (3) provisioning/storage/destruction, identity replacement, restart/rollback/migration; (4) version negotiation, coordinated upgrades, test vectors/adversarial review and honest UI claims. Do not invent bespoke cryptography or silently downgrade. This is remaining F04 work, not an automatically authorized protocol.

## Exact changed files

Paths are relative to the desktop repo; braces enumerate filenames.

| Files | Purpose |
|---|---|
| `backend-go/internal/storage/{history_transaction.go,clear_transaction.go}` | Shared staged persistence extracted from S03; preserve clear behavior |
| `backend-go/internal/storage/{group_management.go,group_security.go}` | Durable staged group metadata/consent/outbox; no destructive rollback |
| `backend-go/internal/storage/{groups.go,group_delivery_state.go}` | Reject stale worker bindings; shared delivery aggregation |
| `backend-go/internal/messaging/{groups.go,group_management.go,group_retry.go}` | Save creation/invitation/reviewed retry before dispatch; original-key explicit approval refresh |
| `backend-go/internal/storage/{group_transaction_safety_test.go,group_commit_fault_test.go,group_delivery_binding_test.go}` | Tentative reads, concurrent arrival/ACK, I/O failure/restart and stale worker protection |
| `backend-go/internal/security/group_revision_security_test.go` | Owner signature binds ID/name/owner/revision/closure/creation/membership/rejoin/key/version; blocked owner refusal |
| `backend-go/cmd/messenger/{group_admission_security_test.go,group_creation_safety_test.go,group_retry_security_test.go}` | Actual paired TLS owner/removal/file denial, durable creation, re-pair message/control retry and blocked target |
| `docs/{s04-group-security-plan.md,s04-group-security-results.md,feature-progress.md,security.md,security-threat-model.md,manual-multi-pc-test-plan.md}` | Scope, implementation/results, security limits, approval and manual gates |

## Tests

All writes used generated temporary directories, loopback peers or isolated workspace profiles.

| Check | Result |
|---|---|
| Three pre-fix regression reproductions | Expected FAIL before each fix; PASS on current code |
| `go vet ./...`, `go build ./...` | PASS |
| `go test -p 1 ./... -count=1 -timeout=180s` | PASS all packages, including architecture, direct/files/groups/integration/storage/security and S03 |
| Signature and actual paired TLS admission | PASS: tampered owner update/valid other-member takeover rejected; removed-member text/file refused, file absent |
| Group commit faults/concurrency/restart | PASS: pre-replacement write/sync/close/rename failure preserves bytes/live state; uncertain replacement blocks stale flush; restart keeps disk revision/history; arrivals and ACKs survive |
| Real re-pair message/control retries | PASS: stale background generation denied; explicit retry keeps original ID/key/payload and peer dedup; blocked target refused |
| `npm run lint`, `npm run typecheck:frontend-tests` | PASS |
| `npm run test:frontend`, `npm run test:composer` | PASS 75/75 and composer assertions |
| `npm run build:frontend` | PASS production build |
| `npm run test:desktop` | PASS 30/30, including Electron TypeScript |
| `node --test electron/tests/security.test.cjs` | PASS 8/8 |
| `node scripts/run-security-native.cjs` | PASS explicit Windows OS-storage assertions on two isolated launches |
| `npm run test:local-access` | PASS explicit `passed: true` |
| General `npm run test:electron-renderer` | PASS `passed: true`, `errors: []`; production renderer/preload, group and S03 UI with fixture backend |
| `LYMORA_GROUP_MANAGEMENT_ONLY=1` renderer | PASS `passed: true`, `errors: []`; creator rename/add/remove/close/delete and member leave in both themes |
| `npm run test:installer` | PASS 3/3 fixture/config checks; no installation |
| `npm run build:backend`, `npm run stage:backend` | PASS matching ignored development binary/manifest, no installer |
| `npm run test:build` | PASS 43 archived build-014 metadata/preload artifacts at `beff686`; NOT an S04 packaged upgrade |
| `npm run test:versioning` | Existing unrelated failure 17/18: fixture expects 1.0.0 while project is 1.0.1 (`test/versioning.test.cjs:209`); unchanged |
| `git diff --check` | PASS |

The full Go suite passed before and after the final creation/concurrent-ACK additions. Final log `.build/s04-go-final.log`, with individual `.build/s04-*.log` evidence. Native assertions were checked explicitly because the existing harness exit-propagation weakness remains.

## Remaining/manual gates and progress

NOT VERIFIED: physical three-PC/offline removal/rejoin, actual office/firewall/tray behavior, packaged coordinated S04 upgrade, hardware power interruption, race detector (`CGO_ENABLED=0`) or independent cryptographic review. Ordinary messages retain existing memory-acceptance versus disk-durability semantics; this patch does not invent globally atomic delivery. Snapshot cloning/commit costs scale with history; broader resource bounds and profiling remain F06/R03/R04. Existing at-rest plaintext, intended-recipient/same-user compromise and deliberate whole-profile rollback limits remain.

Running list: F37 defect fixed (`c5c26ff`, broader reliability partial) → S01 verified (`abbd11a`) → S02 implemented (`a5decfe`) → S03 implemented/pushed (`ec8f4a7`) → **S04 existing-path hardening committed locally on dev as `a70c7c8`; group-key proposal prepared** → S05 not started. Counts remain **5 implemented, 23 partial, 9 missing, 0 broken**; original audit unchanged.

**Current stop gate:** the owner approved the hardening commit and subsequently the isolated MLS prototype. Its [feasibility report](s04-mls-feasibility-report.md) records separate research results and remaining gates. No production crypto/dependency/schema changes, push, publication or S05 implementation are authorized. Research and documentation prepared after `a70c7c8` remain uncommitted.

**Subsequent checkpoint:** isolated research is committed locally on `dev` as `f976105`. The approved [architecture review](s04-mls-architecture-decision.md) now defers production MLS due to substantial complexity, preserving the tested authenticated TLS group system. F04 remains PARTIAL; S05 handoff is next and awaits the required post-report implementation approval. Only the new architecture documentation remains uncommitted; no push or release.
