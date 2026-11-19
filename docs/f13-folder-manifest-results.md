# F13 — Drag/drop folder fidelity and incoming transfer control

**Status:** Implemented at the automated source/fixture boundary. Changes remain uncommitted on local `dev`.

## Delivered

- Explorer folder drops retain empty directories, including an empty selected root. Frontend validation bounds enumeration and rejects invalid or conflicting paths.
- Folder upload sends an explicit directory manifest; the Go receiver validates paths and adds directory entries to the archive without extracting user content.
- Active incoming file transfers expose byte progress only to the matching conversation through the authenticated local API. The transfer ID is a cryptographically random local-only identifier and is not added to the LAN protocol.
- A conversation can stop its active incoming transfer. The Go receiver marks the attempt canceled, closes its dedicated authenticated TCP/TLS connection, and makes the stream reader abort even if buffered bytes remain. The file job's existing cleanup path removes partial receive data before it can be published as a message.
- Cancellation is rejected after all advertised bytes have arrived and storage finalization is underway, avoiding a false “stopped” result. Cancellation is conversation-scoped and cannot affect another chat.
- The UI labels incoming progress in received/total bytes and states that the sender may retry its still-queued file. This cancels the current receive attempt, not the sender's durable message/outbox record.
- No protocol fallback, history deletion, restart-persistent cancel state, attachment quota, or resume behavior was introduced.

## Regression coverage

- Folder-manifest tests cover empty root/nested directories, path validation, conflicts, and resulting ZIP contents.
- Transport tests cover incoming byte counters, conversation filtering, active-socket closure, stream-reader abort, registry cleanup, and refusal to report a fully received file as canceled.
- HTTP API tests cover local-token authentication, progress retrieval, conversation-scoped cancellation, and the no-content response.
- Frontend lint/build validates the new API types and incoming transfer controls. Manual two-device LAN testing remains useful for release validation, especially disconnects and sender retry behavior.

## Scope and limitations

The progress snapshot is ephemeral and covers an active receive on this running instance; it is not persisted after completion or restart. Stopping a receive closes the current socket and prevents that attempt from publishing the attachment, but the sender's queued outbox entry is intentionally left intact and may retry. The UI says so. There is no pause/resume, cross-restart cancellation, or remote cancel protocol. No installed profile, production key, or existing chat history was read or modified by this work.
