# Manual desktop verification gates

Automated results and scope are in [feature-progress.md](feature-progress.md). This document is a plan, not a claim that physical-PC tests passed. Do not test corruption against installed user data.

## F37 recovery pilot

Use an isolated development/test profile with copied fixtures and no real identity/history. Build the complete matching Electron/Go application; do not replace a production executable during testing.

1. Start with no history; enter normal setup, send a fixture message, close through the tray, reopen and confirm the message survives.
2. With the test app closed, preserve its folder, then use an intentionally truncated test history. Reopen: recovery guidance appears, no messaging becomes ready, and the fixture file hash stays identical after close/retry.
3. Repeat with schema 99 and future-only data. Confirm compatible-version guidance and unchanged bytes.
4. Hold the test history exclusively in another fixture process. Confirm access-error guidance; release the handle and reopen successfully without data reset.
5. Follow [history-recovery.md](history-recovery.md) with a known-good compatible **fixture** backup. Confirm messages, groups, local edits/deletions, schedules and attachment references; preserved damaged bytes remain available.
6. Confirm keyboard access/readability of the existing startup error display. A packaged error-screen usability check remains manual; automated checks verify the Go startup and Electron message parser.

## Separate release/security gates

On two isolated Windows PCs verify offline direct/group text, files, receipts, retries, discovery/manual IP, restart, block/reconnect, tray and OS notifications. Check matching and mixed versions, port/firewall failure and sleep/network changes. Use test-only data and compare original/preserved files before any restoration. This plan does not authorize installer publication, installed-data recovery or new security claims. S02 source implementation was separately approved by the owner.

## Approved S02 implementation: manual rollout checks still required

The owner approved the S02 source change. No physical or packaged upgrade test, or real-profile migration, is claimed here.

Use two isolated Windows test profiles and the matching newly built Electron/Go application. Preserve closed-app fixture profiles before upgrade; do not corrupt or migrate installed user data as part of the test.

1. Discover a device/open old history: messages remain readable but sending/files are unavailable until pairing. A request alone and one person's confirmation must not permit application traffic.
2. Compare codes through an independently trusted channel, confirm both, then test direct/group text, files, typing, receipts and clear authorization. Restart: saved approvals remain, with no second prompt for the same key.
3. Decline, let requests expire, block a requester, click repeatedly and request simultaneously from both PCs. Confirm one current comparison; replacing that comparison must clear the checkbox. A blocked key cannot pair itself back into access.
4. Upgrade a copied v1 profile: compare original trust backup bytes; verify keys, links, history, attachments, schedules and group records remain. Saved keys require review. Old work must wait for explicit retry or schedule edit/save after pairing.
5. Simulate replacement with a separate fixture identity. Without explicit reset/pairing, it must not receive old-key work. After pairing the replacement, an explicit retry must retain its original message ID and historical entries.
6. Try an old automatic-trust peer and older ALPNs: refuse application traffic with update guidance. An old reader must not silently open version-2 trust. Do not downgrade real profiles to bypass the policy.
7. With only fixture files, reproduce unreadable/migration-write failure, then release the lock: startup stops safely, original bytes persist and recovery succeeds. Abrupt power-loss/fsync fault injection remains a separate unverified gate.
8. Check request notifications without focus stealing, comparison/fingerprint readability, keyboard-only confirmation/cancellation, focus restoration, small-window/zoom containment, both themes, reduced motion, tray/sleep/wake and real OS notifications. Renderer fixtures do not prove the OS/physical behaviors.

## S03 durable Clear Chat — remaining manual gates

Use only disposable copied test profiles on two Windows PCs. This list is NOT evidence that physical, packaged or power-loss checks passed. No installer release or installed-user migration is authorized.

1. Upgrade a copied schema-3 profile with the same test identity/trust; compare the exact pre-v4 backup and verify messages, attachments, groups/settings and pairing remain. Reopen schema 4; no instances/scopes are regenerated. Test a post-F37 schema-3 reader against a copy and verify future-schema refusal without overwrite.
2. Open Clear Chat: local-only defaults, preparation removes nothing, both-device confirmation waits for connected updated apps and shows both counts. Cancel/reopen and exercise keyboard focus, small windows, zoom and light/dark themes.
3. Prepare A/B on both devices; send C before final confirmation, then delay first commit. Confirm A/B are cleared and C stays visible. Send another message with a test-only reused public ID: old-scope retry must preserve the new instance. Check another conversation and attachment files remain untouched.
4. Interrupt after preparation, after local deletion, after receiver commit and before ACK. Restart both: no automatic destructive work; Not Confirmed is honest. Explicit same-operation retry gets the retained outcome, with no broader deletion. Expired unapplied scopes require new review.
5. Deny/drop ACK, disconnect, revoke/block/re-pair, click repeatedly and attempt unsupported older peers. Never claim peer completion without ACK; legacy clear must not be tried. Verify ordinary paired messages/files and groups remain usable under the existing data policy.
6. Hold only the fixture history with a real incompatible file handle, fill a disposable test volume or use an approved fault harness. Initialization/clear must fail safely. Preserve all snapshots before recovery; do not restore an older ledger into current pairing authorization. Abrupt-process tests do not replace controlled physical power-loss validation.
7. After safe recovery, verify later message events, authoritative history refresh and delayed UI responses cannot restore cleared rows or hide newer ones. Verify tray shutdown joins network/control work before final writer exit.

Follow `history-recovery.md` for non-destructive recovery. Hardware/filesystem durability, independent security review, race testing and an actual packaged S03 upgrade remain release gates beyond current automated evidence.

## S04 existing group security — manual rollout gates

Use three isolated Windows test profiles and copied fixture data. These checks are a plan, not evidence of physical-PC success. Do not migrate real user data, publish an installer or alter group cryptography under this checklist.

1. Pair all devices explicitly, create a group, review/accept invitations and send text/files in both directions. Restart with the same test identities/history and verify owner signatures, local consent and per-member delivery remain.
2. Inject a fixture-only group creation/consent/revision write failure: no success or invitation publication before the checked commit. Release the obstruction and retry safely; history, local edits, files and queued membership controls remain.
3. Hold a message/control in FAILED state, mutually re-pair the same device keys, then observe no automatic old-generation resumption. Explicit Retry must keep original IDs/key/payload and recover. Block/reset/replace a member key and verify an old queued item cannot silently retarget it.
4. Remove an offline member, apply the signed revision on a reachable peer, and test rejection of removed-member text/files there. Reconnect remaining peers and watch pending-update statuses converge. Do not infer that a peer still unaware of removal already enforces it, or that past copies/in-flight bytes can be recalled.
5. Remove and explicitly re-invite a member: preserve local history, require fresh local consent, reject delayed pre-rejoin departures and old signed revisions. New members must not automatically receive old history. A different paired member must not replace the original signed owner.
6. Verify creator rename/add/remove/close, member leave/decline and local deletion, both themes, keyboard/focus, small windows/zoom, tray shutdown and packaged upgrade behavior. Automated renderer fixtures cover UI, not real tray/office/firewall behavior.
7. Preserve whole closed-app fixture profiles before recovery. Review group-key lifecycle and compatibility separately before introducing epoch keys or any stronger encryption claim. Hardware power loss, independent cryptographic review and race detection remain unverified gates.

## S05 trust controls — remaining manual validation

Use two/three isolated Windows test profiles and a matching newly built application. Automated fixtures passed; this checklist does not claim physical or packaged S05 success. Do not change installed user profiles to perform these tests.

1. Open unpaired, legacy, pending, expired/failed and blocked conversations. The header and notice must explain the actual state; history stays readable and existing backend send restrictions apply. Compare codes/approve on both PCs, restart and confirm saved approval/fingerprint/time persist without a new identity.
2. Turn the paired peer offline. Header saved-key approval remains separate from Offline presence; no UI claims an active TLS connection or delivery. Pairing actions/reviews should not create another socket or hide the history.
3. Block/unblock/reset in Device privacy while status refreshes. Observe no stale paired badge after a committed block. Use only fixture identity replacement; failed-message recovery must preserve history/old-key evidence and require reviewed re-pairing plus explicit retry.
4. Switch conversations while requests are pending; each header/dialog must target the right saved key and code. Use general Privacy to review all requests. Replaced transcripts must clear the comparison checkbox; expired requests must not retain active approval controls.
5. Open group security details: creator-signed revision, exact member-key status, invitation/pairing/delivery distinctions, and local-storage limits must be clear. Pair a fixture replacement at the same address; this must not approve the previous signed member. Device review should leave exactly one dialog/focus trap.
6. Test keyboard-only opening/closing, focus return, long names/fingerprints, narrow window/125% zoom, both themes, reduced motion, tray/sleep/network return and packaged upgrade from copied fixture data. Test local-service failure/recovery without bypassing backend trust. Real OS/physical results remain NOT VERIFIED until executed.

## S06 file resources — remaining manual validation

Only disposable Windows profiles/copied files and an explicitly approved disposable low-space volume. Do not fill a user's working disk or delete installed data. Current automated evidence does not claim these physical checks passed.

1. Use matching staged test builds on two/three PCs. Pair normally, send zero-byte and large direct/group files/folders, verify checksums, delivery/read state, retry IDs and downloads. Ordinary text/control traffic should continue while a file is admitted or refused.
2. Review a 10,000-file folder, then 10,001, depth 32/33, duplicates/case collisions and malformed paths. Drop multiple folders whose combined count exceeds 10,000; stop enumeration, switch conversation, and let late filesystem callbacks arrive. No partial or stale selection should be sent.
3. Start concurrent files: at most four ingestion jobs overall and one incoming receive per authenticated identity. Refused jobs must not send READY or record a successful delivery. Release/cancel a fixture transfer and retry explicitly; original identities/history remain.
4. On an approved disposable volume, verify low available space, quota/mount errors, unavailable drive and another test process consuming space after admission. Check truthful local errors and safe reservation release. A logical reservation cannot prevent outside consumption; never claim a peer acknowledged when it did not.
5. Interrupt only fixture uploads during ZIP preparation, copy, publication and acknowledgement; restart and inspect preserved bytes. Normal cleanup owns its paths only. Ambiguous retained work must remain for reviewed inventory; do not use a broad recursive cleanup or restore an old history/clear ledger to bypass a warning.
6. Check cancellation before/after queueing, last-byte cancellation, keyboard/readability in both themes and a packaged upgrade using copied fixture data. Fully stored unqueued files may remain; cleanup/retention requires separate review. Native Windows drive queries are tested locally, but real power loss, SMB/mounted-volume/quota combinations, large scale, race detection and independent adversarial review remain separate gates.

## S07 compatibility — remaining manual validation

Use disposable/copied Windows profiles, approved test artifacts and the [office procedure](s07-office-upgrade.md). Do not downgrade a real profile or publish a build as a shortcut. These cases are NOT VERIFIED physically by source/renderer fixtures.

1. Record actual artifact hashes and public fingerprints on two/three PCs. Verify compatible current pairing/text/typing/receipts/files/groups/clear, exit/restart and retained approvals/history/clear scopes. A matching app version is not sufficient proof of matching protocols.
2. Test a known older installer only in a separate disposable profile. It must not exchange plaintext, gain automatic approval, silently process unsupported clear or receive file bytes without READY. Test unsupported future-version fixture gates separately; do not call them certification of a future release.
3. Distinguish closed/unreachable PC, reachable incompatible/failed TLS peer, one-sided pairing, blocked/changed key, invalid ACK, and successful reconnect. Failed direct explanations must be visible in both themes, wrap within the window, keep original IDs/content, and clear after explicit retry/success. A generic handshake failure must not assert an exact remote version/cause.
4. Restart with pending/expired direct and group envelopes. Confirm last-attempt categories survive without changing delivery status/expiry policy. Review old queued bindings explicitly; never silently retarget signed members or replay destructive clears. Group UI retains existing aggregate delivery status; new causes live in envelope diagnostics.
5. Pilot closed-app profile backups/migration using copies, then confirm original public fingerprints, trust records, messages, attachments/settings and clear ledgers. Corrupt/future data must stop startup without replacement. Keep failed copies and use recovery documentation; do not strip schema fields, restore old clear counters or create empty trust to bypass refusal.

## M01 reply navigation — remaining manual validation

Use disposable paired Windows profiles and approved test builds. Source/renderer tests passed; these physical/packaged/assistive-technology cases are not certified.

1. Send direct/group text and attachment replies between PCs, restart and click/keyboard-activate the quotes. Originals outside the latest 60 rows must open within their own conversation; a repeated ID in another group must not become the target.
2. Read an older group original, type a draft, receive new traffic and reconnect. The focused window, draft and keyboard focus must remain stable. Check Load earlier, search/quote chaining and Return to latest; the latter reaches the bottom and restores composer focus, or history focus when read-only.
3. Locally edit/delete only fixture originals, refresh and restart. Quotes show the retained local text or attachment name; deleted/missing originals remain unavailable without exposing deleted/foreign content. Confirm existing read-only/removed/closed group gating.
4. Check actual screen readers, keyboard order, zoom/multiple monitors, both themes/reduced motion and very large histories. The existing group API still loads full history into memory; bounded rendering is not proof of virtualization or broad scale support.
