# Composer and attachment fixes - 2026-10-30

These changes address the UI issues before further feature expansion. No Phase 2 identity/pairing/encryption work, installer build, public version change or commit is included.

## Result

- Direct and group chats render the same `ComposerInput`: attachment menu, emoji picker, text field, reply preview, Enter/Shift+Enter/Ctrl+Enter handling and Send button. Direct typing still calls the existing `changeInputText` path. The old group-specific input markup and CSS overrides are removed.
- Both file pickers and Explorer drops use `FileDropZone`'s single review queue. Selecting files or a folder does not send them. Users confirm Send files or discard/remove the selection. Folders with readable files are sent as ZIP attachments, preserving relative paths. The recipient downloads the archive; the app does not automatically extract or execute it.
- Queue items show local-upload percentage, folder preparation, then pending delivery. They remain visible until delivery acknowledgement or an error. Failed/stopped attempts clear their spinner and retain the selection. Stopping after acceptance cannot recall a transfer already queued on the backend. Repeating a queue attempt reuses the original message/file ID rather than uploading it again.
- `Notifications` is the shared themed transient-feedback provider above onboarding and the messenger. Picker/drop validation, upload failures, local message-action failures, group-send errors and attachment-download errors use it. Existing delivery diagnostics/firewall actions remain available through the same notification surface. Field validation in dialogs remains beside its input.
- In-chat image previews fit within 260 x 176 CSS pixels, with a bounded attachment card. Opening the image retains the larger viewer. All, Online, Unread and Favorites have visible numeric badges and accessible labels; the filter grid remains readable in a narrow sidebar.

## Transfer changes

The old 25 MiB product limit was removed from client validation, message metadata, HTTP upload and LAN attachment validation. Raw files stream from the browser's `File` body to disk. Folder uploads stream multipart entries into a ZIP on disk using Go's standard library. Existing multipart file clients remain supported. No new dependencies were added.

LAN data still uses dedicated connections and checksum/storage acknowledgements. The 60-second deadline now measures inactivity between chunks, with a fresh acknowledgement deadline after the bytes finish; a progressing large transfer is not stopped merely because its total duration exceeds one minute. Existing retry windows remain. Downloads use Chromium/Electron's disk download path instead of creating a potentially huge in-memory Blob.

There is no application file-size cap, but available sender/receiver/temporary disk space, platform file limits and connectivity still apply. ZIP preparation needs temporary disk space in addition to the stored attachment. Preview decoding remains intentionally bounded to 32 MiB encoded data and 16 megapixels; larger originals can still be transferred/downloaded. Files are not read into RAM simply to bypass the old cap.

Group attachments reuse the existing member fanout/outbox and per-member acknowledgement states. The new `LYMORA_GROUP_FILE_V1` offer prevents older peers from acknowledging file metadata as though the bytes arrived. Existing group membership/routing checks run before accepting bytes; checksum-verified files must exist before the group message is inserted. Group files remain separate from direct histories and are included in local attachment search. This does not add cryptographic authentication or change the pending Phase 2 proposal. Update both computers for group-file support and removal of the old receiver size limit.

## Source map

| Area | Files |
| --- | --- |
| Shared input and feedback | `frontend/src/features/messaging/ComposerInput.tsx`, `MessageComposer.tsx`, `components/ui/Notifications.tsx`, `app/App.tsx`, `styles/ui.css` |
| Selection, review and progress | `fileQueue.ts`, `FileDropZone.tsx`, `useFileSharing.ts`, `services/fileTransfer.ts`, `ConversationWorkspace.tsx`, messaging styles |
| Group integration | `GroupWorkspace.tsx`, `GroupsPanel.tsx`, group `types.ts`/`useGroups.ts`/styles, `app/MessengerPage.tsx` |
| Compact images and filter counts | `AttachmentCard.tsx`, messaging styles, `types/guards.ts`, contact filter/sidebar/styles |
| Upload/storage | Go `httpapi/attachments.go`, `folders.go`, `router.go`, `app/attachments.go`, `domain/attachment.go`, `storage/thumbnails.go` |
| Group/transport | Go `domain/group.go`, messaging `groups.go`, `group_attachments.go`, `group_receive.go`, `group_delivery.go`, transport `attachments.go`/`receive.go`, storage `search.go` |

## Verification

- `go test ./...`: passed, including architecture boundaries, existing messaging/group/file compatibility tests, a real 26 MiB raw upload and LAN transfer, folder ZIP delivery to two group members with byte/path checks, outsider-offer rejection, separate direct history and group attachment search.
- `npm.cmd run test:frontend`: 53 passed. Raw-file streaming/progress, folder multipart paths, metadata beyond the old cap, existing composer, message-state, typing and theme tests passed.
- `npm.cmd run typecheck:frontend-tests`: passed after correcting shared-composer prop types and removing obsolete props.
- Isolated source-renderer Electron suite: 155 checks passed with the updated picker confirmation, group emoji/files, folder ZIP, loading/acknowledgement, image bounds, filter counts and existing light/dark/zoom checks. Detailed checks/screenshots are in ignored `.codex-backup/frontend-smoke/`.
- Source screenshots were inspected for the shared group composer, attachment cards and readable filter counts in the existing themes. The fixture changes accent preferences during its tests; it does not change the application's orange default.

The initial sandbox test attempts could not access the Go cache or start Chromium's GPU process; reruns with normal execution permissions passed. No two-physical-PC, installed-build, multi-gigabyte, disk-full or interrupted-large-transfer test is claimed. The backend test fixtures use temporary stores; the Electron suite uses source UI/preload and mock HTTP/STOMP services, not production LAN discovery/main notifications. The user should verify both PCs after rebuilding them.
