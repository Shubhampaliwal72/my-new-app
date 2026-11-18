# M02 — required verification before completion

**Acceptance matrix retained from the approved design.** Actual automated results, exact covered cases and unverified manual/toolchain areas are recorded in [M02 results](m02-shared-edit-results.md); this matrix alone is not a claim that every combination or physical scenario passed. 2026-11-18. Read [architecture and approval choices](m02-shared-edit-design.md). Use isolated/disposable profiles and temporary copies only. No real installations, production keys, trust/history migration, release or future security claim.

## Source and compatibility gates

- Current standard text/group/file/typing/receipt/clear flows continue with the existing data protocol. Exact new edit ALPN uses the same approved key guard; old/missing/future/multi-protocol offers never reach edit handlers.
- Execute supported old decoder/archived reader fixtures with originals carrying optional editOrigin metadata. Verify unchanged text, IDs, reply/file/group behavior, queue/retry and harmless omission of unsupported metadata. Inspect the actual archived supported code/binaries, not only Go's unknown-field documentation. Failure stops the proposed rollout for redesign.
- Old/future edit payload versions, generic TLS alerts/EOF, no ALPN, wrong certificate/key and unsupported replies never trigger a plaintext/legacy/data EDIT fallback or a confirmed indicator.
- Schema-4 reader must refuse a migrated schema-5 copy without starting writer/altering bytes. Validate malformed/future/null/unknown shapes, exact backup conflicts/unreadability/symlink handling and repeated failed restarts.
- Legacy ordinary data EDIT-looking frames cannot mutate author overlays; existing normal text interpretation must not be advertised as edit support.

## Authorization and exact-original binding

| Case | Required result |
|---|---|
| Own eligible delivered direct text | New local author revision/outbox committed before send; exact recipient commits and ACKs |
| Paired peer edits someone else's message | Refuse; original body, local/shared overlays, delivery/read state and ledgers unchanged |
| Spoof author name, address, outgoing flag, target, group ID or operation hash | Refuse; admitted key and stored original provenance are authoritative |
| Missing origin, historical group author known only by endpoint, unsupported metadata or rebound replacement key | No shared eligibility; preserve reading/replies/Edit for me and existing base retry semantics |
| File/system/pending/deleted/clear-hidden message | No shared action or remote mutation; existing original remains intact/unavailable |
| Same message ID or content in another conversation | Never touch other scope; fingerprint includes exact original identity |
| Reused ID after local/remote clear, same original timestamp/body, restarted process | Old nonce/edit/ACK cannot affect new occurrence or recreate deleted one |
| Original missing at receiver; edit arrives first | No chat creation/orphan buffering; unconfirmed/unavailable result |
| Duplicate base delivery with changed nonce/provenance | Cannot rewrite already captured original identity or grant legacy edit eligibility |
| Block/reset/re-pair during author/receiver commit | Serialize to valid before/after outcome; pause old queued generation, no key retarget |
| Group owner/member edits another author's message | Refuse despite genuine pairing/owner privileges |
| Group revision change, removal, leave, close, hidden history, same-key rejoin or replacement member | Scope/current join-generation gate; cancel/pause invalid audience, no new-member history disclosure |

## Revision, offline and status ordering

1. Concurrent editors with the same expected revision: one valid commit, one conflict; stale form keeps its unsaved draft. Local-only CAS remains independent.
2. Revisions 1/2/3 in every delivery order: full higher snapshot wins; lower cannot regress. Equal revision/equal hash is idempotent; equal revision/different hash conflicts. Refuse malformed/unsafe/exhausted counters; test beyond JavaScript's safe integer using decimal strings.
3. ACK for revision 1 arriving after revision 2 is queued cannot confirm revision 2. Reply with wrong operation, original, key, scope, revision/hash or current generation cannot confirm anything.
4. Lost ACK after successful durable apply: same operation after restart returns already-applied; no repeated history entries, duplication, timestamp/quote movement or delivery/read reset.
5. Author offline after queue, receiver offline, abrupt process exit, reconnect and multiple revisions while offline: frozen recipients and highest desired full revision persist, with at most one in-flight snapshot plus latest intent per recipient. Supersession never allows an obsolete ACK to confirm current text. No ordinary 30/120-second expiry silently drops edits. Queue limits reject before altering local shared text.
6. Partial group confirmation and incompatible member: report exact current revision counts; never imply all members updated/read simultaneously. New/rejoined member gets no old edit. Concurrent unknown revision pauses rather than broadening a group manifest.
7. Clear/delete races on either side and ACK after cancellation: exact-origin edit jobs invalidated, no text resurrection. Retained local tombstones and S03 clear scopes/epochs stay valid after restart.

## Durability and failure injection

- Use existing HistoryIOFault stages for write, short write, sync, close, rename and after-rename uncertainty. Pre-commit failure preserves previous bytes/live state and reports no applied result; uncertain replacement blocks stale writer until recovery.
- Exit subprocesses before/after original capture, author outbox commit, receiver apply, ACK write, sender confirmation commit, clear invalidation and membership change. Reopen each exact saved fixture and validate IDs, original raw body, provenance, high-water/outbox/ACK state and no duplicate effect.
- Concurrent ordinary arrivals, existing delivery/read updates, local edits, group admin, clear, queued schedules, attachments and background debounce must survive snapshot commits. Verify all clone/apply paths include shared state; no separate writer or stale snapshot can erase it.
- Preserve identities/trust, attachments/checksums, original local edits/deletion markers, group membership evidence and settings across valid migration and recovery. Never synthesize proof for historical originals.
- Invalidated-origin records cannot be auto-pruned in a way that revives replay eligibility. Admission/disk/payload refusal must leave pending state reviewable and bounded. OS/storage power-loss and external profile rollback remain separate manual/unproved limits.
- Stress lock ordering/revocation and concurrent group updates; no network under storage/security locks or recursive security lock acquisition. Race detector if supported by a configured toolchain; otherwise explicitly record the gap.

## UI and regression acceptance

- Separate Edit for me/Edit for everyone labels/dialogs. Shared editor starts with shared text; it never broadcasts an existing private correction by default. Preserved local overlay stays visible and distinguishable when a shared edit arrives.
- Show Edited plus per-revision pending/confirmed/unconfirmed/paused or partial group detail; preserve original delivery/read indicators. Conflict/network/save failure keeps draft and accurate retry state.
- Stale localStorage/history/socket snapshots cannot undo a higher shared revision or revive deleted originals. Quotes/copy/search use the same appropriate display model and original IDs. Keep local original restore literal; any latest-shared restore is explicit.
- M01 old-context jumps, one highlight, search, paging, group switches, incoming refresh and draft/focus preservation remain. Check dark/light, keyboard, reduced motion, desktop supported widths and read-only group gating.
- Run frontend lint/test types/unit/composer/build, focused new tests and existing full/dedicated renderer scopes; Go vet/build/all tests; Electron desktop/identity/native/local-access plus installer/build-metadata/versioning checks appropriate to changed paths. Logs/results distinguish a mocked UI endpoint from actual paired Go/TLS execution.
- Recheck the known D01 version fixture separately; do not modify app version or weaken tests to hide it. Do not claim a newly packaged build from the existing archived build-014 metadata check.
- Physical paired two/three-PC Windows upgrade/restart/sleep/firewall and actual storage power-loss need disposable manual pilot results before rollout. No real user-profile migration is a test shortcut.

## Design walkthroughs checked against the proposed rules

These are architecture reasoning, not automated proofs: (a) r3-before-r2 stays at r3; (b) r1-ACK-after-r2 does not confirm r2; (c) old edit after clear/reused ID fails nonce/invalidation; (d) same name/address with a new key fails author/recipient binding; (e) new group joiner is outside original audience; (f) local override survives a higher shared author revision; (g) after-rename uncertainty cannot return applied/flush stale live state. Each must become an executable regression in its implementation stage. Any contradiction blocks implementation acceptance and requires revised design approval.
