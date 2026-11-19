# M02 / F09 — shared author edits

2026-11-18. Approved implementation, **committed on local desktop dev as `029d73bb362562de357c0dbbdc7c53a5282db8bf`** at the owner's request. No push/main update, website work, installed-profile access, production MLS, installer packaging or publication. M01 remains `792cc1f906f20adbe81484a21c3159fb0010338e`. The immutable feature audit was not repeated or changed. Subsequent authorized M03 analysis is recorded in its [design](m03-shared-delete-design.md); no remote deletion implementation is implied by this M02 report.

## Behavior

- Existing **Edit for me** remains a private overlay with its separate local revision/CAS. New **Edit for everyone** starts from author text, never a private correction. Local display precedence is private correction → shared author text → immutable original.
- New authenticated plain text originals carry a random 128-bit occurrence nonce. Stored provenance binds the actual admitted author, exact original text/time/reply and direct recipient or signed original group snapshot. Old/unprovable/rebound originals stay readable, replyable and local-edit-only. Attachments, pending originals and Self Station gain no shared edit.
- Shared editing uses `lymora-edit/1` over the existing pinned TLS 1.3/current pairing guard. It never sends an EDIT through the ordinary data reader, legacy clear, plaintext or another compatibility fallback. Existing base protocol 3 / `lymora-data/4`, pairing and 16 KiB clear framing remain.
- Edit frames have their own 256 KiB length bound. Strict JSON rejects duplicate/unknown/wrong-case/missing/null fields, invalid types/UTF-8/trailing values and excessive depth. Author revisions are canonical uint64 decimal **strings**; replacements are complete snapshots. The new local API is distinct, token/origin protected and bounded.
- The wire's `original` fingerprint binds ID, nonce, author and original scope from retained provenance; it does not reconstruct missing originals from an edit. Full request echoes bind confirmations to operation, revision, text hash, recipient, pairing and current group revision. Hashes provide consistency, not substitute signatures or authentication.
- Author save uses expected-revision CAS. Queue acceptance and receiver applied ACK follow checked disk commit. Higher revisions win, equal matching text is idempotent, equal conflicting text is rejected and lower revisions cannot regress text. An old ACK cannot confirm a new desired revision.
- One durable latest intent per original/recipient, at most one immutable runtime send per device, four sends overall and 64 active original-message jobs. Explicit supersession replaces old desired text without accumulating old bodies. Capacity refusal happens before text changes. Offline work has no ordinary-message expiry and is recovered from history.
- Groups require original delivery to every original recipient, original author identity and retained signed audience. Current active membership, owner trust, exact device keys and join generations gate edits. New/removed/rejoined/replacement devices get no historical edit. A changed in-flight membership revision pauses that fixed intent. A new reviewed action can target the currently eligible original audience; it cannot silently shrink an old manifest. Base group retries rebased to a different original membership invalidate shared eligibility.
- Pending, Confirmed, Not confirmed and Paused describe the **current edit revision**, separate from original delivery/read. Groups show confirmed/intended counts and excluded-recipient information. Paused work can be explicitly reviewed/retried as a new revision without inventing a text change. Missing originals remain unavailable, never recreated or buffered as orphan messages.

## Persistence and recovery

History is schema **5**, still the existing JSON store, not SQLite or an extra writer. Migration validates prior clear/history state and keeps an exclusive exact-byte `messengerdb.json.before-shared-edits-v5.bak`. A conflicting backup, invalid/future state or failed commit stops initialization/writes; no installed user's history was migrated.

Signed original group evidence is stored once per digest and rehydrated/verified on load. Snapshot copies, clear/group transactions and read/search views retain the edit ledger. Direct and group local deletion now atomically remove the local copy/private overlay and invalidate pending edits; S03 clear invalidates the exact occurrence in the same transaction. Hash-only invalidation records prevent original replay from granting edit eligibility. No newer occurrence or unrelated conversation is deleted by an edit.

Pre-replacement write/sync/close/rename failures leave live/disk state unchanged and report no success. Uncertain post-replacement state blocks stale flushes until reopen/review. Lost ACK after durable receiver commit can safely return already-applied after restart. Normal original-message ACKs still mean memory delivery; M02 does not change that broader reliability contract. See [recovery instructions](history-recovery.md).

Lock order remains service/group sequencing → security authorization → LocalActionsMu → FlushMu → historyMu → header locks → Store.Mu. No LAN exchange or UI publication runs inside authorization/storage transactions. Scheduler shutdown cancels/joins owned work; immutable in-flight snapshots cannot be updated by a new editor save. Redundant retry outcomes do not emit repeated history invalidations.

## Changed files

| Layer | Files / purpose |
|---|---|
| Domain | `shared_edit.go`, `edit_json.go`, `group_evidence.go`; direct/group models and local views. Typed origins, evidence, revisions, fixed targets, strict parsing and shared text views. Existing group signing bytes factored without changing their encoding. |
| Security/protocol | `security/edit.go`, `edit_wire.go`, `manager.go`, `tls.go`, `groups.go`; `protocol/tcp.go`. Dedicated purpose, exact current-key authorization, strict framing/echo and stripping local provenance from ordinary wire frames. |
| Storage | `shared_origins.go`, `shared_evidence.go`, `shared_scope.go`, `shared_queue.go`, `shared_receive.go`, `shared_views.go`; `load.go`, snapshot/store/transaction and message/group/clear/local-delete/search paths. Exact backup, durable commit, high-water/outbox, invalidation, honest read models. History indexing avoids scanning every original for every record, and signed evidence is validated once per digest. |
| Messaging/composition | `edit_origin.go`, `shared_edits.go`, `edit_worker.go`, send/receive/group capture and group retry transaction handling; `cmd/messenger/wire.go`. Verified origin capture, author-only orchestration, bounded owned delivery and lifecycle wiring. |
| Local API | `app/shared_edits.go`, `httpapi/shared_edits.go`, `router.go`, local deletion facade. Distinct protected `/api/message-edits` PUT; existing local-edit API retained. |
| Renderer | `SharedMessageEditor.tsx`, `SharedEditStatus.tsx`, `sharedEdits.ts`; shared menu, direct/group bubbles, types/guards/merges, display/search/quote consumers and existing history hooks. One additional subscription on the existing STOMP connection; no additional poller/socket. No CSS/design/dependency change. |
| Verification/docs | New archived-reader runner, Go parser/protocol/storage/crash/paired/group/worker tests and frontend semantic/renderer fixtures. Existing schema assertions now expect 5 (future-schema fixtures use 6); socket checks include the one new topic. Progress, security and recovery docs updated. |

## Automated results

All profiles, identities and storage below are temporary fixtures/copies.

| Check | Result / precise boundary |
|---|---|
| `node scripts/verify-m02-compatibility.cjs` | PASS. Exports untouched source at actual archived `792cc1f...` into `.build/m02-compat-*`; executes that decoder's ordinary text/receipt/typing/group/file/reference encode/decode, queued text restart, and schema-5 refusal on two restarts with byte preservation. This is an archived source fixture, not a fleet certification of every shipped binary. |
| Go `vet ./...`, `build ./...`, `test ./... -count=1 -timeout=180s` | PASS. Existing security/storage/clear/group/message/file/integration architecture regressions retained. Production Go files remain within the 300-line/import-boundary checks. |
| New storage/strict-parser tests | PASS. Malformed/ambiguous/oversized frames; escaped 20,000-character body; malformed/exhausted/large decimal revisions; r3-before-r2, equal replay/conflict, missing/deleted originals, forged identities/pairing/hash, private override preservation, author CAS, stale ACK and coalescing/capacity. |
| Commit/recovery injection | PASS. Write, short-write, sync, close, rename, after-rename uncertainty; exact migration backup/conflict/failure; abrupt subprocess exit before replacement, after receiver replacement and after accepted author intent. Reopen preserves desired/high-water state and duplicate result; no failed commit claims applied. These are process/fixture tests, not hardware power-loss tests. |
| Actual paired TLS fixtures | PASS. Direct edits, durable HTTP/history views, exact confirmations/replay, paired non-author and wrong-recipient rejection; group non-owner author edits, owner cannot edit member text, membership pause, excluded removed and same-key rejoined devices, blocked-owner rejection, copied group-history restart and signed evidence references. Four concurrent recipient handlers and one per device demonstrated with eight jobs. |
| Frontend lint + test types | PASS. |
| Frontend unit tests | **93/93 PASS** (89 existing + four shared-edit groups). Large revision precision, stale direct/group snapshots, private precedence, tombstones, status labels and the existing single-socket subscription lifecycle. |
| Composer + production frontend build | PASS. Existing theme, layout and composer behavior retained. |
| Dedicated M02 renderer | PASS, `errors:[]`. Real renderer/preload + mocked HTTP/STOMP: distinct editor, correct initial body, private override, pending/confirmed, preserved conflict draft, group update/exclusion and dark/light 900px screenshots. It does not prove LAN/disk behavior; Go fixtures above cover those boundaries. |
| Existing M01 + general renderer | PASS, `errors:[]`. Reply navigation, older group context, focus/drafts, both themes/reduced motion, general message tools and socket/reload lifecycle retained. |
| Electron desktop / identity | **30/30**, **8/8 PASS**. Windows protected-key native fixture explicitly PASS on **both** launches; local-access smoke PASS. |
| Installer/build metadata | **3/3** installer fixtures PASS. **43** archived build-014 artifacts verified; this is the existing 2026-11-09 build, **not an M02 installer**. Current development Windows backend build/stage passes and source/binary manifest hashes match. |
| Versioning | **17/18**, same pre-existing D01 packaging fixture mismatch (`1.0.0` expected versus existing `1.0.1`, `test/versioning.test.cjs:209`). No app version or test weakened to hide it. |

Logs are `.build/m02-*.log`; renderer screenshots are `.codex-backup/frontend-smoke/m02-shared-edit-{dark,light}.png`. Initial expected schema/socket-topic assertion failures were updated for the intentional new schema/topic, then passed; no production gate was relaxed.

## Remaining limitations and rollout gates

- Race detector is **not verified**: this Windows environment reports `CGO_ENABLED=0`. Concurrency/locking, bounded real TLS handlers and crash fixtures pass; they do not replace a configured race-detector run or exhaustive adversarial interleavings.
- Physical paired Windows PCs, actual installed/packaged upgrades, sleep/reconnect/firewall behavior, assistive technology, every old binary and real power interruption remain unqualified. Use copied disposable profiles before rollout. Do not publish an installer on the basis of renderer mocks or archived build metadata.
- Full-profile rollback/cloned or compromised identities, malicious author equivocation, prior notifications/screenshots/backups and instant global membership revocation are not prevented. No MLS, group ratchet, new E2EE or anti-rollback claim is made. Offline devices enforce membership changes only after learning them.
- This slice stores no private key and changes no trust model. Historical eligibility is intentionally not synthesized. Broader F06 abuse fairness, F07 physical compatibility, F37 reliability/scale and R03 history scaling remain separate work.
- The acceptance matrix is a broader threat/test checklist; not every cartesian combination of concurrent clear/group/re-pair/power failure has been exhaustively proven. Existing regressions and the explicit new cases above passed. Human review and a disposable multi-PC pilot remain release gates.

**Checkpoint:** F09 PARTIAL → IMPLEMENTED at the automated source/fixture boundary. Target rollup **8 implemented / 20 partial / 9 missing / 0 broken**. M01 committed → M02 implemented/tested and committed `029d73b`. **28 feature checkpoints plus five existing-feature validation groups remain.** The owner authorized the next task; M03 has reached its design approval gate. No push, main update or release is authorized by this checkpoint.
