# Feature expansion implementation plan

The nine requested features are the scope. The current backend uses a debounced, atomic JSON history store and standard-library TCP transport, not SQLite. No SQLite conversion, cloud service, voice/video, screen sharing, or folder transfer is proposed. Existing light/dark/accent preferences and the 25 MiB file protocol remain.

## Independent work authorized now

| Feature | User flow and affected files | Data/network/migration | Validation and rollback |
| --- | --- | --- | --- |
| Replies | Message action opens a quote above the composer; quote opens the original. domain/message.go, messaging/accept.go, MessageBubble/MessageComposer/useMessageActions | Add optional replyToMessageId; old JSON and peers continue to work without a quote. Same message/outbox lane. | IDs and conversation scope validated; missing originals show an unavailable quote. Tests cover restart, long reply chains, old JSON. Removing the optional UI leaves bodies readable. |
| Delete for me | Direct-message action hides the message on this computer. MessageBubble/useMessageActions, local_messages HTTP/app handlers, storage/local_history.go | Persist local tombstones so late history/socket responses cannot restore the bubble. Incoming LAN packets cannot set this local field. No recall command is sent. | Restart and replay regression tests; errors restore the local bubble. Normal debounced history durability applies. |
| Drag/drop | Explorer files open a review list; explicit Send; remove/cancel/errors. FileDropZone, useFileSharing, fileTransfer | Reuse existing upload endpoint and 25 MiB binary transfer. No protocol/schema change. | Reject folders, too many/oversized files; bounded queue; no filename used as a path. Test no upload before confirmation and cancellation. |
| Search | Search conversation history with keyword, sender/date/type filters and jump to result. Search UI and local history index | Index existing JSON history; no assumed SQLite/FTS5 driver. Index is derived, not authoritative. | Unicode, deletion and chat isolation tests. Index can be rebuilt; history is preserved. |
| Images/gallery | Safe raster thumbnails, attachment gallery and keyboard viewer; original download remains available. AttachmentCard/media components | Read existing attachment IDs through the protected local API. No raw filesystem URLs or active SVG/HTML. | Byte/MIME/dimension limits; missing-file errors; object URL cleanup; no extra LAN fetch on preview. |
| Scheduling | Choose local date/time, review/edit/cancel pending jobs; overdue jobs wait for a reachable peer and a running backend. Scheduler domain/storage/app/HTTP and UI | Add versioned local jobs with UTC epoch and timezone, stable send IDs; same outbox. No new LAN command. | Restart, clock jumps, offline deferral, cancel/send race and dedup tests. Old JSON starts with no jobs. |

## Shared actions requiring the approved security foundation

Remote edit/delete, synchronized reactions/pins, poll votes and group administration need an authenticated actor and replay-safe events. Current address/hostname checks are not cryptographic identity and must not be presented as permanent trust. Local-only actions may be labelled explicitly; remote sensitive actions will not silently use address-based trust.

The user selected **prepare the separate Phase 2 plan for approval**. That is not approval to implement Phase 2. See SECURITY_PHASE2_PROPOSAL.md and its expansion decisions below. Shared event models are planned as: message.edit/message.delete with original-author ID and expected revision; reaction.set with message/actor/emoji; pin.set scoped to conversation; poll.create/vote/close with membership revision; group.membership with owner-issued revision and role checks. All need stable event IDs, durable offline queues, explicit unsupported-version responses, and tombstones so old history cannot resurrect deleted content.

## Final verification

Run relevant Go, frontend, TypeScript and isolated Electron UI tests after implementation. Record actual command outcomes and remaining gaps. Two physical Windows PCs, installed builds, firewall changes and real disconnects cannot be claimed from loopback fixtures. Ask before committing to dev. No installer or release version is created by this work; release CHANGELOG entries belong to an actual release.

Implementation results, source inventory and precise test boundaries are in [FEATURE_EXPANSION_STATUS.md](FEATURE_EXPANSION_STATUS.md). Planned tests above describe the intended scope; the status document records what actually ran.
