# M01 / F08 — reply and original navigation

Approved 2026-11-18 after S07 commit `9c92b03`. Implement only M01, then test/document and stop for commit/next-task approval. No push, main update, release, installed-profile access or M02 shared editing.

## Verified existing behavior

Direct/group send, backend conversation-scoped reference validation, wire IDs, stored replies and local edits/deletions already exist. Direct `MessageBubble` uses a real quote button and `useMessageWindow` reveals a bounded context around the original. Group `GroupWorkspace` renders a plain quote div; it has a search-driven bounded context/return-to-latest path but no quote navigation. Group history is already loaded for the selected group, so no new API, database, schema, protocol or network request is needed.

Group search focus currently re-runs on every history snapshot and can fight bottom-following or steal focus after a refresh. Its focus highlight is assigned imperatively without clearing the preceding target. The M01 change will use one group history navigation state for both search and reply targets; keep context stable during incoming messages and unchanged refreshes.

## Implementation

1. Reuse one small quote view for direct/group: real button, original accessible label, attachment/local-edit preview, explicit disabled missing/deleted original. Preserve direct jump behavior and existing styles.
2. Extract group history-window/focus behavior into a local hook. Keep the existing 60-message latest page and bounded original context, repeatable jumps, scoped selectors, keyboard focus and existing highlight. Return to latest must reach the bottom. Paging must preserve reading position; focused context must survive new messages without forced scrolling.
3. Resolve originals only from the current group's non-deleted messages. Switching groups resets workspace state through the existing group key. Do not restore deleted content or select another conversation with a matching message ID.
4. Verify quotes outside the latest window, repeated/keyboard jumps, chained replies, unavailable/deleted originals, attachment/local-edit previews, search and return-to-latest, incoming refreshes, group switches, composer draft and both themes/narrow widths/reduced motion. Preserve all direct reply behavior.

Run existing frontend lint/test types/unit/composer/build and actual isolated renderer checks, plus relevant Go reply/history/security regressions. Broaden only when changes or failures justify it. Keep tests meaningful and record scope honestly: renderer HTTP/STOMP are fixtures, not physical LAN proof. Update progress with exact results; do not commit automatically.
