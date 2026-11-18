# M01 / F08 — reply and original navigation results

2026-11-18. Owner approved starting M01 after S07 commit **`9c92b03201a630a92b2f831de484ef226e561209`** on local desktop `dev`, then approved its tested commit **`792cc1f906f20adbe81484a21c3159fb0010338e`**, `feat(messaging): navigate group replies to original messages`. No push, main update, release/installer, website work, installed-profile access or M02 implementation. Original uncommitted/approval notes below are historical; the subsequent authorization is for M02 design preparation only.

**F08 PARTIAL → IMPLEMENTED at the source/automated-fixture boundary.** Existing direct/group reply IDs, send validation, persistence, local edits/deletions and direct jump behavior were reused. The missing group quote action is now implemented. Broader physical/packaged/screen-reader and large-scale qualification remain manual. Target rollup: **7 implemented / 21 partial / 9 missing / 0 broken**; existing-feature baseline stays 12 implemented / 4 partial. The baseline audit remains unchanged.

## Existing evidence and actual changes

Direct `MessageBubble` already had a real quote button, and `useMessageWindow` already opened a bounded original context. Group sends already preserved `replyToMessageId` through `useGroups`, the API and Go messages. `GroupWorkspace` displayed quotes as a non-interactive div. Its existing search window could refocus on each refreshed history snapshot, and its bottom-following could compete with historical context. See the pre-code [plan](m01-reply-navigation-plan.md).

| Files | Change and purpose |
|---|---|
| `frontend/src/features/messaging/ReplyQuote.tsx` | Shared real button for both views. Existing label, quote styles, filename/local text preview, safe HTML text and explicit disabled unavailable state. No new CSS/dependency. |
| `frontend/src/features/messaging/MessageBubble.tsx` | Use the shared quote without changing direct reference lookup or navigation hook. Current direct attachment/own-name/missing-original behavior retained. |
| `frontend/src/features/groups/useGroupMessageWindow.ts` | One search/reply context, latest 60 rows and up to 25 surrounding rows each side. Repeatable jumps focus the target; scoped CSS-escaped selector. Latest returns to bottom; earlier paging preserves the old row position. Incoming/history refreshes do not refocus an unchanged target or force its context to the bottom. No smooth-scroll animation or scroll locking; native instant navigation works with reduced motion. |
| `frontend/src/features/groups/GroupWorkspace.tsx` | Resolve originals through a memoized map of the selected group's non-deleted history. Group quote becomes actionable; one declarative highlight follows the target and clears on return. Shared search focus uses the same hook. Return restores composer keyboard focus, or the history region when read-only. Existing group key resets local navigation on group switches. Draft, send, files, scheduling, security gating and local actions remain. |
| `frontend/tests/reply-navigation.test.ts` | Three semantic test groups: safe native/disabled quote, older/current-group/local-edit/attachment previews with deleted/foreign content excluded, and preserved direct quotes. |
| `frontend/tests/reply-navigation-smoke.cjs`, `electron-smoke.cjs` | Dedicated `LYMORA_M01_ONLY=1` actual renderer/preload scope with disposable HTTP/STOMP fixtures. Exercise original outside 60 rows, a quoted/bracket-containing ID, keyboard/chained/repeated jumps, one highlight, unchanged incoming refresh/draft/focus/scroll, page anchoring, same-ID other group, search/latest, themes/reduced motion and direct original navigation. |
| Plan, results, manual tests and feature progress | Record exact scope, verification, limitations and approval checkpoint. |

Unavailable/deleted originals remain disabled and show “Original message unavailable”; navigation never resurrects removed text or resolves another conversation's matching ID. An older available original is read from history already loaded for the group, so clicking a quote adds no HTTP/network request. The memoized original map avoids a full history scan for every rendered quote. The existing group history API still loads full history into memory; this is a bounded display window, not a new virtualization or scalability claim.

## Verification

| Command/check | Result |
|---|---|
| `npm run lint` | PASS final frontend TypeScript check |
| `npm run typecheck:frontend-tests` | PASS |
| `npm run test:frontend` | PASS **89/89** (86 previous + three new groups) |
| `npm run test:composer` | PASS existing input/send/composer contracts |
| `npm run build:frontend` | PASS final production Vite build |
| `go test ./cmd/messenger ./internal/integration ./internal/storage ./internal/security -count=1 -timeout=180s` | PASS all four packages, including existing direct/group loopback reply-reference/cross-conversation tests, paired production messaging/group/control/file fixtures and storage/trust/history safety. No Go production/test code changed in M01. |
| `LYMORA_M01_ONLY=1 npm run test:electron-renderer` | Final PASS `errors:[]`, one socket. Keyboard real Enter, older/chained/repeated original jumps, one highlight, disabled missing/deleted/foreign originals, filename/local-edit preview, preserved draft/focus/scroll on incoming refresh, paging anchor, group switch/search, return-to-bottom/focus, dark/light 900-window layout, reduced motion and existing direct jump. |
| `npm run test:electron-renderer` | PASS full general messaging/files/replies/search/local edits/deletion/groups/settings/reload regressions, `errors:[]` |
| `LYMORA_GROUP_MANAGEMENT_ONLY=1 npm run test:electron-renderer` | PASS lifecycle/member/read-only/settings regressions, `errors:[]` |
| Diff, whitespace and local Markdown links | PASS |

The first dedicated renderer run passed all group cases but exposed an incorrectly constructed direct fixture: its incoming message omitted the real sender conversation ID. Corrected the fixture to use actual sender/recipient fields and added an enabled-quote assertion. The final direct action passes without changing production direct routing. Tests/timeout thresholds were not relaxed. Logs are ignored `.build/m01-*.log`; inspected screenshots are `.codex-backup/frontend-smoke/m01-group-original-{light,dark}.png`.

Go verification used normal compiler-cache permissions; renderer runs used the existing isolated Electron harness. No installed keys/trust/history or real LAN peers were used. No backend/security/protocol/schema change, so prior S07 vet/build/native-key/Electron-unit/packaging evidence is retained, not represented as rerun. The known D01 versioning fixture issue (17/18, 1.0.0 fixture versus 1.0.1 application) remains untouched and was not rerun for this frontend-only change.

## Remaining and next task

Physical two/three-PC and packaged upgrade/restart, assistive-technology certification, 125%/multiple-monitor combinations beyond this renderer's environment and very large histories remain unverified. R03 owns broader history memory/virtualization and accessibility/scale work. Deleted originals intentionally stay unavailable; no recovery feature or new quote synchronization is added. S04 production MLS remains deferred; S06/S07 broader hardening/manual gates remain partial.

Running list: F37 defect fixed → S01 verified → S02 implemented → S03 implemented → S04 hardening/research/design, MLS deferred → S05/S06/S07 committed → **M01 implemented/tested, uncommitted**. After M01, 29 feature checkpoints plus five existing-feature validation groups remain in the master roadmap; some already exist and need verification/completion, not rebuilding.

Stop for M01 commit/next-task approval. Proposed next is **M02 / F09 Shared Edit Message**: preserve Edit for Me, inspect current evidence and propose authenticated ownership/revisions/offline/replay handling before any shared wire/storage behavior change. No M02 implementation or rollout is authorized by completion of M01.
