# F11 — Shared message reactions: implementation results

**Status:** Implemented in source and automated fixtures; not committed. This is a scoped F11 completion, not a claim that all messaging/security follow-ups or release gates are complete.

## Behavior added

- Adds message reactions for messages with verified immutable author/scope evidence. Supports a fixed, validated set of eight emoji and per-device absolute active/inactive values.
- Sends changes over the dedicated pinned-TLS `lymora-reaction/1` channel. It does not fall back to a legacy message/edit path. Existing authenticated pairings and signed group membership/revision checks authorize recipients.
- Persists reaction values, monotonic actor counters, operation IDs, and delivery outbox state in history schema 7. The schema-6-to-7 migration makes an exclusive exact-byte backup before one final schema write; a conflicting/unwritable backup or invalid schema-7 ledger fails closed without replacing history.
- Receivers deduplicate operations, apply newer counters, safely supersede delayed older state, and reject conflicting same-counter operations. Offline delivery remains pending and is retried through existing authenticated connectivity.
- Displays local reaction state and eligibility through existing direct/group message views. Local/shared deletion and hidden groups prune only reaction state scoped to the removed message/conversation.

## Files

Backend changes are in `backend-go/internal/domain/shared_reaction.go`, `internal/security/reaction.go` and the TLS protocol router, `internal/storage/reaction_*.go` plus history migration/snapshot/transaction and deletion hooks, `internal/messaging/shared_reactions.go`, `internal/httpapi/shared_reactions.go` and router, app wiring, and local message view types. The frontend adds `frontend/src/features/messaging/ReactionStrip.tsx` and updates direct/group message rendering, message parsing/types, guards, and messaging styles. Automated coverage is in backend storage/security tests and `frontend/tests/reactions.test.ts`.

## Validation

- Focused Go reaction, TLS, migration and replay tests: PASS.
- Full Go tests (`go test ./... -count=1 -timeout=180s`): PASS across all packages; `go vet ./...`: PASS; `go build ./cmd/messenger`: PASS.
- Frontend lint and test typecheck: PASS; frontend unit tests: **98/98 PASS**; composer tests: PASS; production frontend build: PASS (1,791 modules).
- `git diff --check`: PASS.

## Boundaries and remaining verification

Automated fixtures verify the source behavior, schema backup/failure path, ordering/replay rules, group membership scope, and a dedicated pinned-TLS delivery fixture. No physical multi-PC LAN session, packaged old/new client interoperability, power-loss test on real hardware, Windows race-detector run, or independent security review was performed. Reactions are not end-to-end encrypted beyond the existing authenticated TLS transport. Older clients will not receive the dedicated reaction protocol; no downgrade is attempted. No installed profile, production key, trust record, or user history was accessed. No production deployment, installer, push, or release occurred.
