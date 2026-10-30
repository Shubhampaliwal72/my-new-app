# Feature expansion checkpoint - 2026-10-28

Historical checkpoint: the subsequent [2026-10-30 composer/attachment fixes](UI_ATTACHMENT_FIXES.md) add group files/folder ZIPs, remove the former 25 MiB transfer cap and record newer verification. The matrix and limits below describe the earlier checkpoint.

The later [local actions and support work](LOCAL_ACTIONS_AND_SUPPORT.md) adds explicitly local direct/group text editing, group Delete for me, and offline Help/Contact/Feedback/Report a Problem screens. Shared actions and Phase 2 remain pending at the user's explicit request; the historical matrix below is not the current local-action inventory.

This is a partial implementation of the nine requested features, on `dev`. No application build, installer, release-version change, staging or commit was performed. The existing JSON store, local API protection, message/outbox transport and attachment protocol remain in use. No SQLite dependency was introduced.

## Feature status

| Requested feature | Implemented now | Remaining work |
| --- | --- | --- |
| Reply, edit and delete | Direct/group replies, quote preview and original-message navigation. Persistent **Delete for me** in direct chats; failures restore the bubble. | Shared editing/deletion and group deletion await the authenticated event design. `editedAt` is a compatible model field, not a working edit feature. |
| Drag-and-drop files | Explorer drop review, explicit Send files, remove/discard, cancel, errors and directory rejection. Existing 25 MiB transfer reused. | Direct conversations only: the existing group protocol does not support attachments. Two-PC transfer checks remain. |
| Reactions | Not implemented. | Authenticated actor events, persistence, offline synchronization and UI after Phase 2 approval. |
| Pinned messages | Not implemented. | Authenticated shared permissions/events and UI after Phase 2 approval. |
| Full-text search | Unicode keyword search over a derived local word index; sender/date/chat/attachment filters, pagination, direct/group result navigation and bounded history windows. | This is an in-memory index over JSON, not SQLite FTS5. Production-sized performance measurement remains. |
| Image previews/gallery | In-chat safe raster thumbnails, conversation gallery, large viewer, keyboard navigation and original download. | Direct-chat attachments only. The viewer uses the safe preview, not an automatically decoded full-resolution original. |
| Group polls | Not implemented. | Authenticated membership, voter identity, replay-safe votes/closure and UI after Phase 2 approval. |
| Scheduled messages | Persistent direct/group text jobs; UTC time and timezone, edit/cancel pending jobs, terminal-entry removal, offline deferral and stable send IDs. | Application/backend must run; group sends wait until all other current members are reachable. Two-PC timing/recovery checks remain. |
| Group administration | Not implemented. | Explicit invitations, signed membership/roles, removal/leave/ownership semantics after Phase 2 approval. |

The user selected **prepare the Phase 2 security plan for approval**. That does not authorize implementing it. [SECURITY_PHASE2_PROPOSAL.md](SECURITY_PHASE2_PROPOSAL.md#feature-expansion-decisions-proposed-for-approval-2026-10-28) records the proposed identity, pairing, TLS, event, group-authority and compatibility decisions. Current LAN messages are not made encrypted or cryptographically authenticated by this checkpoint. IP/name matching is not presented as permanent trust.

## How the implementation works

- A reply stores the original message's ID, rather than copying another user's text into authoritative metadata. Sending validates that the reference belongs to the same conversation. Missing/deleted originals display an unavailable quote. Older peers may ignore the optional field while retaining the reply body.
- Delete for me stores a local tombstone: an ID and deletion time that prevent a late history response or duplicate incoming message from restoring the bubble. No request to delete the other computer's copy is sent. This uses the normal debounced history writer, so abrupt power loss before a flush is not covered.
- Dropped files stay in a bounded review queue until explicit confirmation. Maximum 10 pending files, each at most 25 MiB. The upload uses the existing protocol, stable message IDs and an AbortSignal; cancellation cannot recall a file already accepted/delivered. The existing plus-button file picker retains its previous behavior.
- Search derives an index from local direct/group history and rebuilds it when the history fingerprint changes. It is not a second authoritative database. Deleted records are excluded. Result navigation opens a bounded window around the original instead of mounting the entire conversation.
- Preview requests resolve opaque attachment IDs through the protected local API. Only decoded PNG/JPEG/GIF rasters up to 16 megapixels are accepted; the first GIF frame is re-encoded to PNG at a maximum of 640 x 480. Active SVG/HTML is not rendered. Missing, invalid or unsupported images have an error/fallback. Derived thumbnail files are disposable.
- Schedules use a fixed UTC instant plus an IANA timezone, with timezone data embedded for offline Windows. Client-generated stable IDs make a repeated save request idempotent. A job keeps the same message ID when handed to the existing sender/outbox, supporting deduplication after interruption. The status **Sent to chat** means queue handoff, not proof of delivery/read.
- Schedule save/edit/cancel/removal takes the application job lock and the serialized persistence writer, flushes to disk, and rolls back the in-memory change if saving fails. Pending jobs wait for reachable peers. Terminal entries can be removed to stay within the 500-entry bound. Once handed off, an item cannot be recalled through the scheduler. Quitting pauses the scheduler; tray operation does not.
- Optional fields preserve old history. The persistence snapshot includes `schemaVersion: 2`, schedules and local tombstones. This data-schema number is independent of the public application version. There are no new dependencies or internet requirements.

## Migration and rollback

The loader attempts a one-time exclusive backup next to an older JSON database, named `<database>.before-feature-expansion.bak`, before the next schema-2 write. Existing profiles, peers, messages and groups remain in the same file. Schedule write failures return actionable errors; the backup is not a substitute for a user-managed backup and the app does not promise recovery from filesystem corruption or sudden power loss.

Before downgrading, fully stop Lymora, copy the current database and attachment directory to a safe location, and restore a verified pre-expansion database if needed. Old binaries may ignore/drop new fields on saving. Restoring the old snapshot discards changes made since that snapshot; keep the current copy. Thumbnails can be regenerated. No existing user database or attachments were used by the automated fixtures.

## Verification performed

| Check | Result and boundary |
| --- | --- |
| `go test ./...` in `backend-go` | Passed. Existing integration/architecture checks and new feature tests. Final pending-job-restart addition also passed targeted storage/app/architecture checks. |
| `go test ./internal/httpapi` | Passed, including missing-token rejection on each new local endpoint. |
| `npm.cmd run test:frontend` | Passed: 52 tests. Includes queue/date/reply/merge regression tests and existing frontend tests. |
| `npm.cmd run typecheck:frontend-tests` | Passed, including the final composer/schedule callback changes. |
| Source-renderer isolated Electron suite | Passed: 140 checks, no recorded errors. Run with `LYMORA_RENDERER_URL=http://127.0.0.1:3000` and `npm.cmd run test:electron-renderer`, using an isolated source Vite server without production build-manifest hooks. |
| `git diff --check` | Passed. Git reports existing LF/CRLF conversion notices, not whitespace failures. |

New Go coverage includes direct/group loopback replies; same-IP/different-port conversation isolation; Unicode/deletion/group search and 10,000 synthetic messages; raster/active-format/path/dimension validation; offline scheduling, stable-ID retries, queued/pending restart, cancellation/removal, failed-write rollback, schema backup; persisted local deletion and replay rejection. See `storage/expansion_test.go`, `integration/expansion_replies_test.go` and `httpapi/expansion_access_test.go`.

The Electron fixture uses the actual source renderer and preload with isolated HTTP/STOMP responses. It exercises replies, confirmed/rejected drops, image/gallery UI, search navigation, schedule creation/edit/cancel, local deletion, and existing onboarding, messaging, typing, themes, groups and preference paths. It does not run production Go discovery, production Electron main/tray notifications, or another physical PC. The fixture's generated images/data are not product content. Local screenshots and the 140-check JSON are in ignored `.codex-backup/frontend-smoke/`.

Earlier development failures (a TypeScript inferred UUID parameter type and an asynchronous UI-test click before a button became enabled) were corrected; the final checks above passed. An initial sandbox Go-cache permission failure was resolved by rerunning the test with appropriate execution permissions. The race detector was not run: this environment has `CGO_ENABLED=0` and no GCC. No installer/build was created and no hardware/production-performance guarantee is claimed.

## Remaining verification on two Windows PCs

1. Update both PCs together. Verify old history remains, direct/group replies work in both directions, and missing originals are clear. Verify Delete for me survives a normal restart while the other PC retains its copy.
2. Drop multiple files, an oversized file and a directory; confirm no transmission before Send, validate cancel/errors, and verify downloaded bytes on the other PC. Check existing picker transfers still work.
3. Preview genuine PNG/JPEG/GIF images, missing files and unsupported/invalid images. Open gallery/download originals without active-content rendering.
4. Search Unicode, deleted messages, direct/group histories and each filter, then navigate back to the latest messages.
5. Schedule direct/group text; test offline recipients, tray mode, quit/restart before and after due time, missed schedules, time changes, edit/cancel and no duplicate bubbles. Verify existing delivery/read state, notifications, clear-chat, history and discovery in both directions.

The guide's two-physical-PC definition of done is **not verified** by this checkpoint. The remaining shared features require explicit approval of the separate security proposal before implementation.

## Changed-file inventory

The list below records every modified/new tracked-source candidate in this task; ignored test outputs are excluded. Existing production Electron main/packaging files, app metadata and release changelog are unchanged.

### backend-go/cmd/

- `backend-go/cmd/messenger/main.go`
- `backend-go/cmd/messenger/wire.go`

### backend-go/internal/app/

- `backend-go/internal/app/local_messages.go`
- `backend-go/internal/app/media.go`
- `backend-go/internal/app/messages.go`
- `backend-go/internal/app/queries.go`
- `backend-go/internal/app/scheduled.go`
- `backend-go/internal/app/search.go`
- `backend-go/internal/app/service.go`

### backend-go/internal/domain/

- `backend-go/internal/domain/group.go`
- `backend-go/internal/domain/message.go`
- `backend-go/internal/domain/requests.go`
- `backend-go/internal/domain/scheduled.go`
- `backend-go/internal/domain/search.go`

### backend-go/internal/httpapi/

- `backend-go/internal/httpapi/attachments.go`
- `backend-go/internal/httpapi/expansion_access_test.go`
- `backend-go/internal/httpapi/local_messages.go`
- `backend-go/internal/httpapi/router.go`
- `backend-go/internal/httpapi/scheduled.go`
- `backend-go/internal/httpapi/search.go`

### backend-go/internal/integration/

- `backend-go/internal/integration/expansion_replies_test.go`

### backend-go/internal/messaging/

- `backend-go/internal/messaging/accept.go`
- `backend-go/internal/messaging/group_receive.go`
- `backend-go/internal/messaging/groups.go`
- `backend-go/internal/messaging/receive.go`
- `backend-go/internal/messaging/replies.go`

### backend-go/internal/storage/

- `backend-go/internal/storage/expansion_test.go`
- `backend-go/internal/storage/history.go`
- `backend-go/internal/storage/load.go`
- `backend-go/internal/storage/local_history.go`
- `backend-go/internal/storage/messages.go`
- `backend-go/internal/storage/persistence.go`
- `backend-go/internal/storage/schedule_remove.go`
- `backend-go/internal/storage/scheduled.go`
- `backend-go/internal/storage/search.go`
- `backend-go/internal/storage/store.go`
- `backend-go/internal/storage/thumbnails.go`

### frontend/src/app/

- `frontend/src/app/App.tsx`
- `frontend/src/app/MessengerPage.tsx`

### frontend/src/components/

- `frontend/src/components/layout/AppHeader.tsx`
- `frontend/src/components/ui/Dialog.tsx`

### frontend/src/features/contacts/

- `frontend/src/features/contacts/ConversationSidebar.tsx`

### frontend/src/features/groups/

- `frontend/src/features/groups/api.ts`
- `frontend/src/features/groups/GroupsPanel.tsx`
- `frontend/src/features/groups/GroupWorkspace.tsx`
- `frontend/src/features/groups/types.ts`
- `frontend/src/features/groups/useGroups.ts`

### frontend/src/features/messaging/

- `frontend/src/features/messaging/AttachmentCard.tsx`
- `frontend/src/features/messaging/ConversationWorkspace.tsx`
- `frontend/src/features/messaging/FileDropZone.tsx`
- `frontend/src/features/messaging/fileQueue.ts`
- `frontend/src/features/messaging/MediaGallery.tsx`
- `frontend/src/features/messaging/MessageBubble.tsx`
- `frontend/src/features/messaging/MessageComposer.tsx`
- `frontend/src/features/messaging/MessageList.tsx`
- `frontend/src/features/messaging/messages.ts`
- `frontend/src/features/messaging/MessageSearch.tsx`
- `frontend/src/features/messaging/ScheduledMessages.tsx`
- `frontend/src/features/messaging/styles.css`
- `frontend/src/features/messaging/useFileSharing.ts`
- `frontend/src/features/messaging/useMessageActions.ts`
- `frontend/src/features/messaging/useMessageWindow.ts`

### frontend/src/services/

- `frontend/src/services/fileTransfer.ts`

### frontend/src/types/

- `frontend/src/types/guards.ts`
- `frontend/src/types/messenger.ts`

### frontend/tests/

- `frontend/tests/electron-smoke.cjs`
- `frontend/tests/expansion.test.ts`
- `frontend/tests/expansion-ui-smoke.cjs`
- `frontend/tests/groups-fixture.cjs`
- `frontend/tests/render.test.ts`

### docs/

- `docs/FEATURE_EXPANSION_PLAN.md`
- `docs/FEATURE_EXPANSION_STATUS.md`
- `docs/SECURITY_PHASE2_PROPOSAL.md`
