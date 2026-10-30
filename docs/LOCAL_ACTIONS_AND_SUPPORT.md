# Local message actions and support

Scope: independent features only, on `dev`. The user explicitly kept Phase 2 pending. No LAN authentication, encryption, shared author-edit/delete events, reactions, pins, polls or group administration were introduced. No release build or public-version change is part of this work.

## Edit for me

The same message menu and editor work in direct and group conversations. Only your delivered text messages offer the action. Incoming messages, pending/failed messages and attachments are not editable. The editor explains its local scope and preserves the main composer draft.

- `LocalMessageEdit` stores `body`, monotonic `revision`, and `editedAt`. Revision comparison detects conflicting local editors without trusting wall-clock order.
- `localEdits` is keyed by conversation and message ID in the existing JSON database. Direct address aliases resolve to the original conversation; groups use a separate `group:` namespace.
- Local API view types add `localEdit` while retaining the original `body`. The original message and group models are unchanged. Transport, retries and group delivery continue to use raw originals; local display metadata never enters LAN frames.
- The UI labels the override **Edited for me**. Copy, reply previews, search and sidebar previews use the local display text. The editor can restore the original while advancing the revision so a late response cannot reinstate an old edit.
- Successful edit responses follow an atomic database flush. A failed save restores the previous edit. Local history and search readers are held until that decision completes, preventing failed revisions from leaking into a renderer's merge cache.
- The existing local access token and origin/host checks protect the PUT endpoint. This authorizes the local app client, not another LAN device.

Self-station notes do not offer this backend-backed editor; they remain in their existing renderer-local storage. No edit is presented as an update to someone else's copy.

## Group Delete for me

Group messages reuse the shared message menu. Deletion removes the local history entry and persists a conversation-scoped tombstone. API views return that tombstone so late renderer history merges cannot restore the bubble. Storage rejects matching group-message replays, excludes deleted content from search/gallery/unread counts, and preserves other conversations.

Local deletion does not cancel already queued group delivery or remove another member's copy. Delivery envelopes remain managed by the existing outbox. This is not secure disk erasure: delivered envelopes, backups and other devices may still retain original content. A failed database write restores the original group entry and any local edit. Existing direct Delete for me behavior is retained; it removes the associated local-edit override too.

## Persistence and compatibility

The history schema advances from 2 to 3 for the optional `localEdits` field. Before modifying an older loaded database, the loader attempts an exclusive `<database>.before-local-actions.bak` backup alongside it. Existing history, profiles, schedules, peers and groups remain in the same file. A backup failure does not erase history, but users should still keep independent backups. Successful local edit/group-delete operations flush atomically; ordinary message delivery retains its existing durability semantics.

Downgrades may discard optional metadata on save. Stop the app and back up the current database/attachments before downgrading; restoring an older backup also discards later activity. Old peers need no protocol change for these local-only actions.

## Help & support

Settings has a new **Help & support** section with four keyboard-accessible tabs:

1. **Help:** searchable offline answers for discovery, delivery ticks, newlines, files, schedules, local actions, notifications and privacy. Security explanations describe the current release honestly.
2. **Contact:** visibly labelled demo values from `frontend/src/features/support/content.ts`. Demo addresses are plain text and never used for delivery.
3. **Feedback:** category, title and description. No name, email, account or personal information is required.
4. **Report a problem:** the same reusable form with impact, reproduction steps and expected/actual outcomes.

`ReportForm.tsx` owns form state and review controls; `reports.ts` owns validation, bounded versioned drafts, report preparation and JSON export. Both forms keep drafts in separate `lymora_support_draft_v1_feedback` / `lymora_support_draft_v1_problem` local-storage entries. Each entry has `schemaVersion: 1` and a bounded draft. Clear draft removes its user-entered content and review preview. These are renderer-local drafts; they are not sent to the backend, other computers or a cloud service.

Reports contain a random ID, kind, creation time, actual app version/build/channel and user-entered fields. Optional connection collection is off by default and runs only when the user chooses it and prepares a report. The export uses a strict allowlist of availability flags and counts; it does not copy raw diagnostic payloads, names, IPs, tokens, message text, file paths or logs. Collection failure is represented as unavailable. User-entered text is included as written; users must review it for private information before sharing.

The review pane shows the exact JSON to be saved/copied and clearly states it has not been submitted. Export uses the existing browser/Electron download flow and works without internet. No automatic sending, fabricated success confirmation, support backend, analytics or new permission is added. Existing theme/accent, focus, reduced-motion and compact settings styles are reused.

## Details needed for real support later

- Real support email and optional contact/help website.
- A feedback/problem-report destination: an email workflow, your ticket/issue URL, or a submission API you control. An API also needs its authentication, file-size/rate limits and response/error contract.
- Publisher/support display name, supported hours or response expectations if you want to publish them.
- Privacy notice covering who receives reports, which fields/diagnostics are collected, retention/deletion policy and consent requirements.
- Optional branded FAQ wording and screenshots. Offline report export already works without any of these details.

Do not mark demo contacts as live until a real delivery workflow is implemented and verified. A placeholder change alone does not connect form submission.

## Verification boundary

Tests cover revisions, originals on the wire, restart/migration, conflicting editors, validation, group deletion/replay, write failure rollback and local API authorization. A real loopback pair checks that edits/deletions do not change the receiver's copies. Renderer tests cover both action menus/editors and support review/export, draft persistence, explicit diagnostics opt-in, demo labels and small-window light/dark layouts.

These checks do not establish physical-PC behavior, OS toast visibility, installed-upgrade behavior or Phase 2 security. No app installer is built. The full shared feature set still requires the separately approved Phase 2 foundation.

### Final results

| Command/check | Result |
| --- | --- |
| `go test ./...` | Passed across all backend packages, including the seven new local-action tests. |
| `go test ./internal/storage ./internal/app ./internal/httpapi ./internal/integration ./internal/architecture` | Passed after the final search-result ownership fix. |
| `npm run test:frontend` | 62 tests passed, zero final failures. |
| Frontend application TypeScript `--noEmit` check | Passed. |
| `npm run typecheck:frontend-tests` | Passed. |
| Source renderer/preload Electron suite | 250 checks passed, zero errors; includes stale-editor conflict handling, report JSON download and both themes. |
| `git diff --check` | Passed. |

An initial frontend test run failed because support CSS was imported from a component. It now follows the existing single `index.css` entry. An intermediate UI run encountered asynchronous zoom/scroll timing in the menu fixture; the test now waits for Chromium's resize before opening that menu. Final checks passed after those fixes. The isolated source server was stopped. No application build or commit was created.

## Changed-file inventory

- `backend-go/internal/app/groups.go`
- `backend-go/internal/app/local_messages.go`
- `backend-go/internal/app/queries.go`
- `backend-go/internal/domain/local_message.go`
- `backend-go/internal/domain/search.go`
- `backend-go/internal/httpapi/local_messages.go`
- `backend-go/internal/integration/local_actions_test.go`
- `backend-go/internal/storage/expansion_test.go`
- `backend-go/internal/storage/groups.go`
- `backend-go/internal/storage/history.go`
- `backend-go/internal/storage/load.go`
- `backend-go/internal/storage/local_actions_test.go`
- `backend-go/internal/storage/local_edits.go`
- `backend-go/internal/storage/local_group_delete.go`
- `backend-go/internal/storage/messages.go`
- `backend-go/internal/storage/persistence.go`
- `backend-go/internal/storage/search.go`
- `backend-go/internal/storage/store.go`
- `docs/FEATURE_EXPANSION_STATUS.md`
- `docs/LOCAL_ACTIONS_AND_SUPPORT.md`
- `frontend/src/features/contacts/ConversationSidebar.tsx`
- `frontend/src/features/groups/GroupWorkspace.tsx`
- `frontend/src/features/groups/types.ts`
- `frontend/src/features/groups/useGroups.ts`
- `frontend/src/features/messaging/LocalMessageEditor.tsx`
- `frontend/src/features/messaging/MessageActions.tsx`
- `frontend/src/features/messaging/MessageBubble.tsx`
- `frontend/src/features/messaging/MessageComposer.tsx`
- `frontend/src/features/messaging/MessageSearch.tsx`
- `frontend/src/features/messaging/localMessages.ts`
- `frontend/src/features/messaging/messages.ts`
- `frontend/src/features/messaging/styles.css`
- `frontend/src/features/messaging/useConversations.ts`
- `frontend/src/features/settings/SettingsDialog.tsx`
- `frontend/src/features/settings/usePreferences.ts`
- `frontend/src/features/support/ReportForm.tsx`
- `frontend/src/features/support/SupportSection.tsx`
- `frontend/src/features/support/content.ts`
- `frontend/src/features/support/reports.ts`
- `frontend/src/features/support/styles.css`
- `frontend/src/index.css`
- `frontend/src/types/guards.ts`
- `frontend/src/types/messenger.ts`
- `frontend/tests/electron-smoke.cjs`
- `frontend/tests/floating-ui-smoke.cjs`
- `frontend/tests/groups-smoke.cjs`
- `frontend/tests/local-actions-smoke.cjs`
- `frontend/tests/local-actions.test.ts`
- `frontend/tests/support-smoke.cjs`
- `frontend/tests/support.test.ts`
- `scripts/run-electron-smoke.cjs`
