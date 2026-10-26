# Shared LAN groups, tooltip placement and rounded selection

Implemented in the working tree on `dev`, following the user's confirmation
that group conversations must be shared between physical PCs.

## Using groups

Select the new **Groups** icon in the navigation rail. Choose **Create group**,
enter a name, and select known devices. The creator is included automatically.
Groups support 2–32 members and names up to 80 characters. Selected members
receive the group over the existing TCP transport; their renderer need not be
open for the backend to accept and save it.

Select a group to open its text conversation. Click the member count or member
icon in the header to see everyone, the creator, current known presence, and
invitation status where available. The creator can resend failed invitations.

Any member can send to every other member directly. The creator does not relay
subsequent messages. Each destination acknowledges independently. The sender
sees `delivered / recipients`, with Retry for failed recipients. A late response
cannot undo an acknowledged delivery. Retrying uses the same group-message ID
and does not resend to already acknowledged members. Group delivery is not a
claim that members have read the message.

Group messages use the same Enter/Ctrl+Enter send and Shift+Enter/
Ctrl+Shift+Enter newline helper as direct messages. The initial group feature
provides text conversations and a member list. Group file attachments, typing
events, remote read receipts, membership editing, leaving/deleting groups, and
group-wide clear-chat commands are not implemented by this change. Existing
direct-chat file, emoji, typing, read/clear and notification features remain.

## Delivery and storage

- Group definitions, local member identity, message history, read/unread state,
  and per-recipient pending envelopes are separate from direct-message history.
  They persist in the existing atomic JSON database under an additive `groups`
  section. Repository reads return owned copies of maps and slices.
- Each destination has a unique envelope ID. Existing per-peer dispatch lanes,
  bounded queue admission, ACK validation and the 30-second recovery window are
  reused. Saturated or reloaded pending envelopes are recovered by the outbox.
  Expired sends remain available for manual Retry; failed invitations can be
  resent from the creator's member list.
- The additive wire envelope is a `PROBE` with body `LYMORA_GROUP_V1` and group
  data. Updated receivers validate membership and the actual socket source,
  store before acknowledging, and deduplicate by group-message ID. Conflicting
  definitions and non-member posts are rejected. Membership uses the existing
  peer endpoint/alias identity model; group definitions are immutable in this
  first implementation.
- Older peers answer an ordinary PONG. This fails group ACK validation and
  does not create a direct-message bubble. Every participating PC needs an
  updated backend and renderer to use groups.
- Group changes use one additional subscription, `/topic/groups`, on the same
  renderer socket. A bounded refresh request owner coalesces event bursts;
  reconnect/focus and a visible-window five-second refresh recover missed
  events. The conversation renders the newest 60 messages initially, with
  earlier history available through its button.
- Incoming group notifications include the group and sender name. Desktop
  notification suppression and click routing use `group:<id>`, so a group
  notification opens the group rather than the sender's direct conversation.

## Requested visual changes

Tooltip placement now prefers the **right**, then left, then below/above when
space requires. Placement is clamped to the viewport and remains rounded,
theme-aware, hoverable and keyboard accessible. The positioning helper is
independently checked at viewport edges.

Active rail buttons use a consistent 18 px corner radius and their existing
selected background. The inset left stripe was removed. Selected conversation
rows also use a uniform rounded surface without that stripe. Keyboard focus
outlines remain available.

## Main files

- `backend-go/internal/domain/group.go`: group types and narrow repository/action
  contracts. `storage/groups.go`, plus JSON snapshot/load additions: ownership
  and persistence. `messaging/groups.go`, `group_receive.go`, `group_delivery.go`:
  creation, fanout, validation, deduplication and retry. `app/groups.go` and
  `httpapi/groups.go`: `/api/groups` and group message/read/invitation routes.
- `frontend/src/features/groups/`: typed API boundary, refresh/state owner,
  group list, creation dialog, conversation and member list. Shared socket and
  desktop lifecycle owners integrate group events and notification navigation.
- `frontend/src/components/ui/tooltipPosition.ts` and `Tooltips.tsx`: adaptive
  tooltip placement. Navigation/layout/identity styles remove the selection
  stripe. `features/messaging/composerKeyboard.ts` owns both composers' keys.
- `electron/src/notifications.ts` and `main.ts`: group-aware notification context.

## Verification

Go formatting, vet, build, architecture/contract tests and all Go tests pass.
New loopback tests run three independent backend instances, create a group
through HTTP, exchange creator and member messages, verify independent delivery
counts, reject non-members/conflicting definitions, deduplicate repeated IDs,
check unread state and database reload, preserve partial failure, and verify
old peers cannot accidentally store group traffic as a direct conversation.

Frontend and test TypeScript pass; **38 frontend tests**, **6 Electron tests**,
frontend production build, Electron TypeScript build and **71 hidden renderer
checks** pass. Renderer checks cover group creation, selected membership,
Enter-send, per-recipient delivery counts, inbound group refresh, member list,
creator label, both themes, rounded selection, right-side tooltips, and returning
to an unaffected direct conversation. Existing messaging, emoji, attachments,
read receipts, clearing, settings and one-socket checks also pass.

Outputs and visually inspected screenshots are in [groups-evidence](groups-evidence/).
The renderer uses an isolated HTTP/STOMP fixture; real transport/persistence
is covered separately by the Go loopback tests. No physical multi-PC or
OS-visible toast measurement is claimed. No installer has been rebuilt, no
installed app/data was modified, and no commit/push has been made for this task.
