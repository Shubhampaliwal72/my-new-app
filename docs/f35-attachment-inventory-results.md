# F35 attachment inventory slice

## Scope

Added an on-demand, read-only attachment storage inventory to Settings. It reports aggregate recognized file count/bytes, count referenced by direct or group messages in the current saved state, unreferenced review-candidate count/bytes, and incomplete or unreadable attachment entries. The endpoint is part of the local application API and therefore remains behind the existing local-token access boundary.

The response contains no attachment names, message text, device names, paths, or file bytes. The UI never offers deletion. A review candidate only means the attachment ID was not found in the current direct/group message snapshot; it may still be required by transfer recovery or another retained state. The feature does not claim safe cleanup, inspect free disk space, or provide a retention quota. The original F35 audit remains PARTIAL.

## Files changed

- `backend-go/internal/domain/attachment.go`: aggregate inventory response type.
- `backend-go/internal/storage/attachments.go`: synchronized read-only scan; only valid opaque IDs and regular data/metadata pairs are counted. Incomplete and malformed entries are counted without repair or mutation.
- `backend-go/internal/app/service.go`, `backend-go/internal/app/queries.go`: optional store capability exposed through the app service.
- `backend-go/internal/httpapi/router.go`, `backend-go/internal/httpapi/attachments.go`: GET-only local inventory endpoint.
- `backend-go/internal/storage/attachment_inventory_test.go`: referenced/unreferenced, incomplete-file preservation, and empty-directory cases.
- `backend-go/internal/httpapi/file_resources_test.go`: authenticated GET and method-boundary checks.
- `frontend/src/features/settings/StorageInventorySection.tsx`: on-demand summary and explicit candidate caveat.
- `frontend/src/features/settings/SettingsDialog.tsx`, `frontend/src/features/settings/styles.css`: Settings integration and narrow-screen layout.

## Verification

- PASS: `go test ./...`.
- PASS: `go vet ./...`.
- PASS: backend `go build ./...`.
- PASS: focused rerun `go test ./internal/httpapi ./internal/storage ./internal/app` after the authentication assertion was added.
- PASS: frontend lint (`tsc --noEmit`).
- PASS: frontend unit suite, **105/105**; frontend test typecheck.
- PASS: composer/message-state regression suite.
- PASS: Vite production build.
- NOT VERIFIED: Electron renderer smoke. It could not launch in this environment (`os_crypt_win` encryption failure and GPU process exit `-1073741515`), then the file URL load failed. This is an environment launch failure, not a passing UI smoke result.
- NOTE: production build retains the existing >500 kB chunk-size advisory.
- PASS: `git diff --check`.

No installed profile, production attachment, history, identity, or trust data was accessed. The automated storage tests use disposable temporary directories. Nothing was deleted, migrated, committed, pushed, or released.
