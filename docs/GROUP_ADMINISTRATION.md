# Group controls, profile names and installer progress

The Group settings button in the conversation header replaces the old member-list-only dialog. It reuses the existing dialog, buttons, presence labels, theme tokens and shared member picker.

| Action | Who can use it | Result |
| --- | --- | --- |
| Rename / add members | Current owner of an active signed group | A signed revision reaches existing devices; new devices receive an invitation and explicitly accept. Old history is not sent to new members. |
| Remove a member | Current owner | Both remaining and removed devices receive the new membership. The removed copy is read-only and retains its previous history. |
| Leave / decline invitation | Member | Sending and receiving stop locally immediately. A durable request asks the current owner to publish the updated member list when reachable. |
| Close for everyone | Current owner | Signed closure stops messaging on each device once received. Previous history stays available. A closed group cannot reopen. |
| Delete for me | Anyone after leaving, removal or closure | Removes local history, local edits and message delivery payloads, and hides the conversation. Minimal group state and any outstanding membership notices remain to prevent old invitations restoring deleted history. Files saved outside the chat are not deleted. |
| Transfer ownership | Current owner and selected, already-paired successor | Owner authorizes one exact next revision; successor explicitly accepts; successor signs the resulting definition. The previous owner remains a member. Offers can be declined or canceled, and duplicate/delayed controls are replay-safe. |
| Retry group changes | A device with failed notices | Retries an authenticated control that failed, without bypassing blocked keys or changing saved device identities. |

There is one owner; delegated roles are not implemented. Ownership can move to an existing paired member only through a durable offer, explicit successor acceptance, and a successor-signed next group definition. A transfer retains the previous owner as a member. Both devices persist the signed transition before acknowledging it, and recipients validate the previous-owner authorization, successor acceptance, identity chain, exact revision, and signed definition. Pending offers can be accepted, declined, or canceled. Canceled operation IDs persist so delayed offers cannot revive them. Older clients reject the new ownership signature and retain their last verified group state; there is no fallback. The current owner closes the group instead of leaving an ownerless group. Destructive actions have separate confirmations explaining local versus shared effects. The UI shows pending/failed synchronization. This follows the familiar distinction between owner/member controls and leaving versus deleting local history described by [Discord](https://support.discord.com/hc/en-us/articles/223657667-Group-Chat-and-Calls) and [Signal](https://support.signal.org/hc/en-us/articles/360050427692-Manage-a-group).

## How revisions work

`Group.revision` and `closedAt` are covered by the current owner's Ed25519 signature. `GroupMember.joinedRevision` prevents a delayed departure from removing a later re-invitation. `GroupEnvelope.revision` associates messages and management notices with a membership version. Existing definitions with absent fields are revision zero and retain their original signature bytes. Ownership-enabled definitions use a separate signature domain and retain an ordered transition chain. Each transition records the reviewed snapshot, previous owner authorization, and successor acceptance. The current definition must be signed by the current owner. Offline members can validate a chain of successive transfers from their last accepted owner state.

The local management request includes the revision the user reviewed. Stale requests fail rather than overwriting a newer change. Only the existing authenticated TLS identity and pinned owner signing key authorize shared edits; a matching name or IP is insufficient. New members still accept invitations locally, including re-invitations after leaving/removal. Older invitations cannot undo a newer removal.

Metadata and its outgoing control notices are committed together through the existing atomic JSON persistence before acknowledgment. Pending control notices survive restart and do not use the ordinary 30-second message expiry. Later revisions coalesce notices, retaining unacknowledged removals for offline devices. Removed/left/closed groups reject messages and attachments. Pending ordinary sends from older memberships are marked failed rather than silently retargeted; explicit retries exclude removed recipients. Scheduled work is cancelled when its local group becomes inactive, and existing recipient-binding checks continue to pause schedules after group changes for review.

This is an offline LAN system: an unreachable device cannot learn a removal or closure until it reconnects. Previously downloaded data cannot be remotely erased, and messages already in flight cannot be recalled. An offline owner must return before a departure is reflected in everyone else's signed membership. Update every participating PC before using the new controls; older backends do not understand the signed revision or ownership evidence.

## Display-name fixes

The profile's saved display name is primary; the hostname is separate device metadata. Network refresh no longer treats legitimate values such as `User-Alex` or `My Station` as placeholders. A profile edit prevents an older in-flight refresh from restoring its previous name. The rail/self conversation follows the canonical profile instead of keeping its initial placeholder forever.

Discovery marks names substituted from missing profile data as fallbacks, and these no longer overwrite an already known profile name. Startup changes to `DEVICE_NAME` do not replace a saved friendly name. Group message display names come from the already-authenticated sender's current profile; device authorization still uses signed identities. Historical messages are retained, not rewritten to manufacture new authorship.

## Tooltip and installation UI

Tooltips use 12px text, 6px × 10px padding, a 240px maximum width and a lighter shadow. Their current theme colors, keyboard descriptions, positioning, edge flipping and reduced-motion behavior remain.

The assisted installer keeps its native, real extraction progress. The installation page now has a clear Lymora heading, the existing details pane is visible, and shortcut/uninstall-support completion has readable status messages. No artificial percentage, delay, custom extraction engine, signing or upgrade change was added. [electron-builder's NSIS hooks](https://www.electron.build/nsis/) are used rather than editing installed framework templates.

The flow is Welcome → Agreement → Installation scope (when offered) → Destination → Start Menu folder → Shortcuts → Review → Installing/progress → Finish. Uninstall/data-retention choices remain unchanged.

## Verification scope

Go tests exercise real encrypted loopback group creation, renaming, adding/removing members, leaving, closure, unauthorized edits, stale revisions, history preservation, local deletion and restart snapshots. Offline replay additionally reopens the receiver's original identity/pins and feeds persisted signed control bytes through the production validator; it does not claim physical-PC execution.

The isolated Electron renderer exercises creator/member controls, cancellation, readonly states, both themes, compact tooltips and profile refresh. The full frontend and desktop regressions, TypeScript checks and NSIS installer/uninstaller syntax checks are run. Installer checks compile temporary fixtures only; no distributable installer or deployment is produced. Physical two-PC verification remains a release check.

Results on 2026-11-06:

| Command (repository root unless noted) | Result |
| --- | --- |
| `go test ./... -count=1 -timeout=180s` in `backend-go` | Passed all packages, including real TLS management, re-invitation/old-departure rejection, closed-group replay, current sender names, offline persistence and failed-save rollback tests. |
| `npm run test:frontend` | 68 passed, 0 failed. |
| `npm run typecheck:frontend-tests` | Passed for application and frontend tests. |
| `npm run test:desktop` | 23 passed, 0 failed; Electron TypeScript compilation passed. |
| `npm run test:installer` | 3 passed, 0 failed; temporary installer/uninstaller syntax fixtures only. |
| `npm run test:electron-renderer` with the existing Vite development server | Existing full renderer regression passed. |
| Same renderer command with `LYMORA_GROUP_MANAGEMENT_ONLY=1` | New group actions and profile polling checks passed, including a network response that omits the display name. |
| `git diff --check` | Passed. |

The focused UI test enables Chromium focus emulation for its hidden test window so keyboard tooltips receive real focus events. Initial fixture timing/focus failures were corrected; there are no remaining failures in these checks. These results do not establish physical LAN delivery or an interactive run of the finished installer.
