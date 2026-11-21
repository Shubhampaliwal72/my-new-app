# Lymora desktop: feature audit

Baseline: clean `main`, commit `36dc533`, application 1.0.1. Scope: this desktop repository only. The supplied `LYMORA_DESKTOP_FEATURE_AUDIT_AND_IMPLEMENTATION.md` was read completely. Its descriptions and earlier checkpoint documents are requirements/history, not implementation evidence.

## Classification and scope

IMPLEMENTED: active path traced and relevant automated behavior verified. PARTIAL: exact working subset and gaps identified. MISSING: no corresponding product UI/API/protocol/storage path found in the inspected source. BROKEN: failing behavior reproduced. UNKNOWN: insufficient evidence. Automated implementation status does **not** certify physical LAN behavior, Windows toast visibility, production-scale performance or independently audited security.

Stage A baseline counts:

| Inventory | Implemented | Partial | Missing | Broken | Unknown |
|---|---:|---:|---:|---:|---:|
| E01–E16 | 12 | 4 | 0 | 0 | 0 |
| F01–F37 | 3 | 24 | 9 | 1 | 0 |

All 53 checklist IDs are covered. Existing and target inventories overlap; these are not 53 independent capabilities. This baseline remains intact when subsequent implementation deltas are recorded in `feature-progress.md`.

## Corrections to assumptions

1. **No SQLite exists in the active application.** `backend-go/go.mod` has no database dependency. `internal/storage/persistence.go` marshals `messengerdb.json`, schema version 3. Trust, identity and Electron preferences are separate files. Do not introduce a database migration based on an assumption.
2. **Production first-contact trust is automatic (TOFU).** `internal/security/automatic.go` saves a first key without human approval. Older explicit-pairing APIs/tests exist, but the current UI and production transport use automatic learning. Restoring mandatory verification changes existing behavior and needs approval.
3. **The old 25 MiB cap is already removed.** Streaming, SHA256 checks and group folder ZIPs exist. Configured receive/storage quotas and disk reservations do not.
4. Replies, search, media previews, schedules and creator-signed group management already exist. Individual edits/deletions are **local-only**, not synchronized actions.
5. Normal LAN messaging does not need an internet service. However, installed Windows releases attempt optional online update checks after setup/startup and every six hours. There is no explicit no-background-update setting or offline-package import workflow yet.
6. A corrupted or future-schema history overwrite was reproduced with **temporary fixtures only**. This is the first data-safety implementation priority.

## Architecture

```mermaid
flowchart LR
 R[React renderer] --> P[Typed Electron preload]
 P --> M[Owned-window IPC validation]
 M -->|per-launch local credential| H[Go loopback HTTP and STOMP WebSocket]
 R -->|owned renderer credential injection| H
 H --> A[app.Service and messaging.Service]
 A --> S[Versioned JSON and attachment files]
 A --> T[Go TLS 1.3 LAN transport]
 T --> B[Other PC: device-key and frame validation]
 B --> S2[Receiver history and attachments]
 B --> W[Receiver local WebSocket]
 W --> R2[Receiver React timeline]
 D[UDP discovery and manual endpoints] --> A
 K[Electron safeStorage identity] -->|private child stdin| A
```

- Entries: `frontend/src/main.tsx`, `electron/src/main.ts`, `electron/src/preload.ts`, `backend-go/cmd/messenger/main.go`.
- Startup requires managed execution and protected identity input; production wiring enables security before accepting application frames. Nil-security transport exists for legacy characterization fixtures, not a runtime fallback.
- Defaults: HTTP loopback 8085, discovery UDP 8888, LAN TCP 8889. Occupied-port logic advertises actual endpoints.
- Storage: `storage.New → LoadFromDisk → DBPersistenceWriter`. JSON holds messages, local overlays/tombstones, schedules, groups and group outbox. Opaque attachment IDs map to separate content/metadata/thumbnail files. Electron supplies the user-data directory. Audit tests did not open the installed profile.
- Reuse `frontend/src/styles/{tokens,themes,motion}.css`, shared `Dialog`/`FloatingLayer`, notifications, three-column layout and existing Settings screens.
- Windows x64 is the packaging target inspected. macOS/Linux configuration entries do not prove supported builds. No `.github` CI workflow directory was found; package scripts provide local gates.

## Evidence conventions

In the tables, `go/` means `backend-go/`; `ui/` means `frontend/src/`; `tests/` means `frontend/tests/`. Function/test names identify the behavior exercised. Automated coverage combines production protected Go composition, lower-level integration tests, unit tests and an isolated renderer host; their boundaries are listed below.

## Existing inventory

| ID | Feature | Current status | Evidence (files/tests) | Missing behavior | Priority | Proposed UI location | Next action |
|---|---|---|---|---|---|---|---|
| E01 | Direct offline LAN messaging | IMPLEMENTED | `ui/features/messaging/submitMessage.ts`, `services/api.ts`; `go/internal/messaging/accept.go`; `cmd/messenger/security_composition_test.go::TestSecureMessagingFilesTypingReceiptsAndRevocation` | Physical firewall/LAN pilot not verified; no messaging-cloud dependency found | P1 | Composer/timeline | Preserve and pilot |
| E02 | Discovery/manual IP | IMPLEMENTED | `ui/features/device-discovery/`; `go/internal/httpapi/peers.go::manual`, `internal/discovery/`; `internal/integration/peer_identity_test.go`, `cmd/messenger/ports_test.go` | Routed/VPN deployment not verified; broadcast is subnet-local | P1 | Network/Add device | Preserve; F22 lab |
| E03 | Presence/consistent IDs | IMPLEMENTED | `ui/features/contacts/peerIdentity.ts`, `tests/peerIdentity.test.ts`; `go/internal/domain/registry.go`, `internal/integration/step3a_presence_test.go` | Continuity is not first-contact human authentication | P0 | Contacts/profile | Preserve aliases and key bindings |
| E04 | Typing | IMPLEMENTED | `ui/features/messaging/useMessagingEvents.ts`, `typing.ts`; `tests/typing.test.ts`; `go/internal/integration/step3a_typing_test.go`, secure composition | Physical latency matrix pending | P1 | Typing strip | Preserve ordered ephemeral events |
| E05 | Message states | IMPLEMENTED | `ui/features/messaging/MessageBubble.tsx`; `go/internal/domain/status.go`; `internal/integration/read_receipts_test.go`, secure composition | ACK after memory insertion does not promise power-loss durability | P1 | Message metadata | Preserve forward-only transitions |
| E06 | Automatic/manual retry | IMPLEMENTED | `ui/features/messaging/useMessageActions.ts`; `go/internal/messaging/outbox.go`, `retry_window.go`; `internal/integration/retry_window_test.go`, `cmd/messenger/key_recovery_test.go` | Text expires at 30s, files 120s; not an indefinite queue | P1 | Retry/Reconnect device | Preserve recipient binding and IDs |
| E07 | Attachments/downloads | IMPLEMENTED | `ui/services/fileTransfer.ts`, `features/messaging/AttachmentCard.tsx`; `go/internal/transport/attachments.go`; `internal/integration/attachment_queue_test.go`, secure composition | Already exceeds 25 MiB; no quota/disk reservation/resume | P0 hardening | Attachment review/cards | Reuse; F06/F19 |
| E08 | Emoji picker | IMPLEMENTED | `ui/features/messaging/EmojiPickerPanel.tsx`; renderer checks for local library, focus and insertion at caret | No baseline gap in exercised flow | P2 | Composer | Preserve |
| E09 | History/load-earlier | PARTIAL | `go/internal/storage/{create,load,persistence}.go`; `ui/features/messaging/useMessageWindow.ts` | JSON, not SQLite; full history in memory; UI slice grows; invalid/future-history overwrite reproduced under F37 | P0 | Timeline/recovery | Stop unsafe load before storage expansion |
| E10 | Clear locally/both sides | PARTIAL | `ui/features/messaging/ClearChatDialog.tsx`; `go/internal/app/messages.go::ClearMessages`, `transport/receive.go` CLEAR_CHAT, `security/manager.go::CheckIncoming`; `integration/clear_control_test.go` | TLS-key scoped, but first-use key automatically trusted; no explicit verified-peer policy for destructive shared commands | P0 | Clear confirmation | Trust-policy decision before stricter remote actions |
| E11 | Groups/history/delivery | IMPLEMENTED | `ui/features/groups/`; `go/internal/messaging/{groups,group_delivery}.go`; `cmd/messenger/{security_composition,group_management}_test.go` | Max 32 members; broader roles and group key lifecycle incomplete | P1 | Groups/settings | Preserve signed revisions/durable controls |
| E12 | Unread/search/favorites/filters | IMPLEMENTED | `ui/features/contacts/ConversationSidebar.tsx`, `settings/usePreferences.ts`; `tests/conversation-layout.test.ts`; group storage and renderer counted-filter checks | Favorites are local preferences, not a directory | P1 | Sidebar | Preserve; distinguish contact/message search |
| E13 | Notifications/deep-open | PARTIAL | `electron/src/notifications.ts`, `main.ts::showDesktopNotification/restoreAndFocusWindow`; `electron/tests/notifications.test.cjs`, renderer fixtures | Actual OS toast visibility, production click routing and Windows DND pilot not verified | P1 | Notifications/Preferences | Interactive two-PC gate |
| E14 | Tray/background/window state | PARTIAL | `electron/src/main.ts::createTray/createWindow`, `windowChrome.ts`; `electron/tests/step3a.test.cjs` | Production tray/sleep/session lifecycle not exercised by fixture renderer | P1 | Tray/General settings | Packaged lifecycle pilot |
| E15 | Profile/settings | IMPLEMENTED | `ui/features/settings/ProfileDialog.tsx`, onboarding fields; `electron/src/desktopPreferences.ts`; `go/internal/app/profile.go`; `cmd/messenger/group_management_test.go::TestProfileDeviceNameDoesNotReplaceChosenName` | Local team field is not contact department management | P1 | Profile/Settings | Preserve friendly-name precedence |
| E16 | Consent/onboarding/local access | IMPLEMENTED | `ui/features/onboarding/FirstRunGate.tsx`; `electron/src/{setupController,localAccess}.ts`; `go/internal/httpapi/local_access.go`; native local-access recheck | Baseline guards do not imply complete resource hardening | P0 | First run/Privacy | Preserve consent and credential isolation |

## Target inventory

| ID | Feature | Current status | Evidence (files/tests) | Missing behavior | Priority | Proposed UI location | Next action |
|---|---|---|---|---|---|---|---|
| F01 | Cryptographic installation identity | IMPLEMENTED | `electron/src/deviceIdentity.ts::loadDeviceIdentity`; `go/internal/security/identity.go`; `electron/tests/security-native.cjs` passed two normal-permission launches | Stable protected key exists; lost key fails closed with restore guidance; lifecycle ergonomics can improve | P0 | Device privacy/recovery | Reuse; never regenerate silently |
| F02 | Explicit authenticated pairing | PARTIAL | `go/internal/security/{pairing,pairing_state,automatic}.go`; `automatic_test.go::TestAutomaticFirstConnectionEncryptsWithoutApproval`; `ui/features/security/SecurityCenter.tsx` | Pending/comparison backend exists; active workflow auto-learns keys without consent/fingerprint verification | P0 | Incoming request/Privacy Devices | Approve trust/compatibility change first |
| F03 | Authenticated encrypted direct/files | PARTIAL | `go/internal/security/tls.go::tlsConfig/Accept`, `manager.go::CheckIncoming`; secure composition and adversarial tests | TLS 1.3 and key continuity exist; human-authenticated first contact, full lifecycle/replay/rotation review incomplete | P0 | Real conversation security state | Retain TLS; complete F02 and threat matrix |
| F04 | Secure group membership/encryption | PARTIAL | `go/internal/security/groups.go::SignGroup/GroupActor`; `messaging/group_security.go`; group management tests | Signed membership/per-device TLS fanout exists; no epoch-key distribution/ratchet or independently verified first owner | P0 | Group security/system events | Approve reviewed group design; no group E2EE label |
| F05 | Trust/security controls | PARTIAL | `ui/features/security/SecurityCenter.tsx::DevicePrivacyContent`; `go/internal/security/control.go`; key recovery tests | Block/unblock/reset work; active UI lacks pending approval, fingerprint verification and live header security state | P0 | Existing Privacy/Device privacy | Extend after F02 approval |
| F06 | Local interfaces/attachment protection | PARTIAL | `electron/src/localAccess.ts`, `main.ts::setupIpc`; `go/internal/httpapi/{local_access,folders}.go`, storage attachments; native access test | Token/origin/IPC/path/checksum guards exist; total bytes/count/depth, disk reservation and comprehensive resource limits missing | P0 | Attachment review/Storage | Specify bounded policy and cleanup; no silent new size cap |
| F07 | Compatible security rollout | PARTIAL | `go/internal/protocol/tcp.go` version 3; security TLS ALPN and `automatic.go`; security migration tests | No plaintext fallback; strict legacy-to-pending migration and office upgrade/capability matrix absent | P0 | Compatibility/About | Approve coordinated rollout |
| F08 | Replies and original navigation | PARTIAL | `ui/features/messaging/MessageBubble.tsx` quote button; `groups/GroupWorkspace.tsx::GroupBubble` quote div; `go/internal/messaging/replies.go`; `integration/expansion_replies_test.go` | Direct/group wire references work; group quote has no interactive jump to original | P1 | Message menu/quote | Add group jump using existing IDs; no protocol rewrite |
| F09 | Shared edit-own-message | PARTIAL | `MessageActions.tsx`, `LocalMessageEditor.tsx`; `go/internal/storage/local_edits.go`, local-actions tests | Only Edit for me; no authenticated shared edit event/revisions/reconciliation | P1 | Existing menu/editor | Preserve local wording; shared event after security |
| F10 | Individual delete-for-me/everyone | PARTIAL | `ui/features/messaging/localMessages.ts`; `go/internal/storage/{local_history,local_group_delete}.go`, local-actions tests | Local tombstones exist; no per-message shared deletion/ACK/offline reconciliation; CLEAR_CHAT is different | P1 | Message menu/confirmation | Authenticated shared tombstones after F02/F07 |
| F11 | Reactions | MISSING | No reaction UI/event/state in messaging UI, `go/internal/domain/{message,group}.go` or HTTP command routes | Actor add/remove, counts, dedup and offline merge absent | P1 | Message menu/strip | After shared-event foundation |
| F12 | Full-text message search | IMPLEMENTED | `ui/services/historySearch.ts`, `MessageSearch.tsx`; `go/internal/storage/search.go::Search`; expansion Unicode/filter/10,000-row tests; renderer | Derived word index over JSON, not SQLite FTS; actual office-scale profiling pending | P1 | In-chat/all-chat search | Preserve functioning filters/pagination/jumps |
| F13 | Drag/drop files/folders | PARTIAL | `FileDropZone.tsx`, `fileQueue.ts::readDroppedSelections`; `go/internal/httpapi/folders.go`; attachment queue tests | Review/ZIP/direct/group work; no bounded traversal, empty-directory manifest or full receiver byte-progress/cancel guarantee | P1 | Composer queue | Reuse streaming; add limits and honest progress |
| F14 | Image previews/gallery | IMPLEMENTED | `MediaGallery.tsx`; `go/internal/storage/thumbnails.go::Thumbnail`; raster/path tests and renderer gallery | Validated local PNG/JPEG/GIF previews; no arbitrary active media; gallery uses safe thumbnails | P1 | Inline/media gallery | Preserve decoder limits/object-URL cleanup |
| F15 | Shared pinned messages | MISSING | No pin/unpin model/event/panel in message/group models or messaging controls; key pinning is unrelated | Authorization, navigation and offline sync absent | P1 | Header/pinned panel | After shared events; local bookmark is a separate option |
| F16 | Forwarding | MISSING | `MessageActions.tsx` has Reply/Copy/Edit for me/Delete for me; no forward picker/API/provenance | Destination confirmation and attribution absent | P2 optional | Message menu/picker | Defer pending product need |
| F17 | Screenshot/annotation | MISSING | No product desktopCapturer/capturePage IPC/editor in Electron or UI; capturePage occurs in test hosts | Consent/crop/redaction/preview absent | P2 optional | Attachment menu | Defer; no automatic capture |
| F18 | DND/richer presence | PARTIAL | Electron notifications/preferences; UI PreferencesSettings; Go discovery lifecycle | Global notifications/appear-offline exist; no per-chat mute, quiet-hours/DND scheduler | P1 | Profile/Notifications | Local-only preference slice |
| F19 | Large-file reliability | PARTIAL | `go/internal/domain/attachment.go::Validate`, transport/storage attachments; `TestRawFileLargerThanOldLimitStreamsToReceiver` | >25 MiB streaming/checksum works; no configured receive cap/storage quota/free-space reservation | P0 hardening/P1 | File queue/Storage | Resource policy before exposure expansion |
| F20 | Resumable transfer | MISSING | Transport attachments: PROBE/READY then whole-file `io.CopyN`; no checkpoint/offset schema | No persisted chunk resume/pause after restart; retry resends whole file | P1 | File card/queue | Reviewed versioned transport/checkpoints after trust |
| F21 | Long-lived offline send queue | PARTIAL | `go/internal/messaging/{outbox,retry_window}.go`, config timings, persistence and retry tests | Stored ordinary sends expire at 30s/120s; durable group controls/schedules are separate | P1 | Queue/message states | Extend existing outbox policy without retargeting keys |
| F22 | Multi-subnet/VPN | PARTIAL | Device-discovery UI; Go manual endpoints, `security/routing.go`, netinfo | Manual routed TCP exists; no real routed/VPN/relay validation/configuration | P1 | Add device/Network | Lab matrix first; broadcast is not routed discovery |
| F23 | Diagnostics | PARTIAL | `ui/features/diagnostics/`, security connectionIssue; Electron backendStartup; Go ports tests | Port fallback/reconnect/key messages exist; complete firewall/trust/protocol/disk fault UX and redaction incomplete | P1 | Existing Network/advanced | Extend existing statuses and safe exports |
| F24 | Group administration | PARTIAL | `GroupSettingsDialog.tsx`; `go/internal/messaging/group_management.go::ManageGroup`; real protected group tests | Creator rename/add/remove/close and member leave work; no delegated roles/ownership transfer | P1 | Existing Group settings | Preserve; approve role/ownership/key design |
| F25 | Invitation groups | PARTIAL | `group_security.go::AcceptSecureGroup/secureInvitation`; domain group; invitation expiry and paired owner-key verification tests | Consent/signed revisions/30-day expiry exist; initial owner TOFU remains | P1 | Existing invitation/settings | Preserve; separately review initial owner trust bootstrap |
| F26 | Broadcast announcements | IMPLEMENTED | Owner-only text announcement mode in accepted secure groups; existing group envelope/API, durable history/outbox and per-member acknowledgements | Group membership is the opt-in boundary; 2,000-character cap and 1/minute cooldown; older clients display the content as a normal group message | P2 | Owner-only Announcement composer mode in secure group | No general contact blast or legacy-group announcements |
| F27 | Department/contact organization | PARTIAL | Electron setup team; UI profile fields/favorites/filters; private per-contact labels in local preferences and contact sidebar | Per-contact labels now persist locally, can be edited in a conversation, appear in contact rows and participate in search; no shared directory or organization enforcement | P2 | Contact details/sidebar | Local labels only; no central-directory claim |
| F28 | Group polls | MISSING | No poll/vote/close model/event/HTTP/UI in inspected group paths | Identity, vote merge, close and offline conflicts absent | P2 optional | Group composer/panel | Defer until security/shared events |
| F29 | Scheduled messages | PARTIAL | `ScheduledMessages.tsx`; `go/internal/app/scheduled.go`; storage restart/defer/dedup tests | UTC/timezone persisted jobs work while app runs; job dashboard stops at queued, clock/multi-PC matrix pending; no app-closed wakeup | P1/P2 | Existing Schedule dialog | Preserve; clarify queued versus delivered |
| F30 | Quick templates | MISSING | No reusable-snippet picker/API/storage field in composer, routes or persistence schema | Local snippet management absent | P2 optional | Composer picker | Defer; no sensitive defaults |
| F31 | Enterprise Windows installation | PARTIAL | electron package NSIS/hooks/builder; installer tests; versioning test | Installer exists; versioning fixture stale; existing build-014 setup/app/backend NotSigned; MSI/physical clean upgrade not verified | P1 | IT docs/About | Repair test fixture separately; signing/deployment decision |
| F32 | Organization configuration | PARTIAL | `go/internal/config/config.go::Load`; Electron preferences/setup contracts | Local/env configuration exists; no validated IT template/enforced policy or Organization UI | P2 | IT config; UI only when real | Distinguish defaults from enforcement |
| F33 | Signed offline updates | PARTIAL | `electron/src/updates.ts::UpdateController`; main startup/6h checks; updates tests | Online optional updater exists; no offline import/signature/rollback workflow; inspected build unsigned | P1 | Existing About & Updates | Signed offline-package design plus update-check preference |
| F34 | User backup/restore | MISSING | Migration `.bak` files and `backupBeforeSecurity` exist, but no user export/import API/Settings workflow | Complete history/attachment manifest, integrity, portable key/conflict/recovery UI absent | P1 | Data & Storage in existing Settings | Recoverable archive design; never plaintext seed export |
| F35 | Storage/retention | PARTIAL | Electron download directory; PreferencesSettings; storage attachments/local clear | No quota, orphan inventory, cleanup preview, retention/export workflow | P1/P2 | Data & Storage | Inventory/preview before deletion |
| F36 | Accessibility/performance/scale | PARTIAL | Theme/motion tokens, shared dialogs; useMessageWindow and GroupWorkspace; renderer | Initial 60-row slices exist, not full virtualization; growing DOM/RAM history; no screen-reader/20–100-device profile; group max 32; Electron 32.3.3 | P1/P2 | Shared layout/lists | Measure and plan runtime upgrade independently |
| F37 | Reliability/recovery/observability | BROKEN | `storage/load.go::LoadFromDisk`, `create.go`, persistence; isolated overlay `TestFeatureAuditHistoryMustSurviveInvalidOrFutureSchema` fails twice | Invalid JSON and schema99 data overwritten on shutdown; comprehensive redaction/crash/scale matrix incomplete | P0 | Startup recovery/Network | FIRST: fail closed, preserve bytes, do not start writer after invalid load |

## Real data-flow trace map

| Behavior | UI → local boundary → LAN/receiver → persistence/UI | Verified boundary |
|---|---|---|
| Text/status/retry E01/E05/E06 | submitMessage/useMessageActions → MessengerApiClient → HTTP messages → AcceptMessage/Outbox → TLS Dial/Accept + CheckIncoming → StoreIncoming → ACK/PublishStored → STOMP useMessagingEvents | Protected `cmd/messenger/security_composition_test.go`; additional integration fixtures characterize legacy behavior. ACK is not a disk-fsync claim. |
| Discovery/presence E02/E03 | Contacts → manual/rescan → discovery/prober → registry/aliases/key continuity → peer topic → reconcile | Peer identity/presence/ports tests; physical LAN/VPN pending. |
| Typing/read E04/E05 | Composer counter/read action → typing queue/ReadConversation → TLS → ephemeral event or matching message status → WS | Secure composition and typing/read tests; typing not persisted. |
| Files E07/F13/F19 | Explicit review → fileTransfer → protected upload/folder → SaveAttachment/QueueAttachment → dedicated TLS offer/READY and bytes → receiver checksum/temp save → ACK → file card | Attachment queue/file sharing and protected composition. No quota/resume implied. |
| Groups E11/F24/F25 | useGroups/settings → group API → owner SignGroup/revision → per-recipient envelope → GroupActor/signature/revision checks → CommitGroupState + durable controls → group topic | Real protected group tests, offline control persistence/replay fixtures; no group-E2EE proof. |
| Replies F08 | Quote ID → SendReply/group request → reference on wire → stored message → quote | Direct/group loopback references; only direct quote currently jumps. |
| Local edit/delete F09/F10 | MessageActions → local-messages → ownership/status/revision check → local overlay/tombstone/persistence → local view/search | Local-actions tests; no shared LAN event. |
| Search F12 | MessageSearch → historySearch GET → Search derived index/filters → paginated hits → bounded focused timeline | Unicode/filter/10k-row tests plus fixture UI. |
| Media F14 | Preview/gallery → opaque thumbnail endpoint → bounded decoder → local PNG/object URL | Content/path tests and renderer; not arbitrary HTML/SVG/remote URLs. |
| Schedules F29 | Dialog → SaveSchedule → persisted job and key/group binding → due/reachable RunSchedules → ordinary stable-ID send → queued job/message states | Restart/offline/dedup tests; app must run. |
| Notifications E13 | Incoming direct/group WS → Electron parser/dedupe/preference → OS toast → restore specific conversation | Unit/fixture coverage; OS visibility and production tray pending. |
| Setup E15/E16 | FirstRunGate/profile → typed IPC/owned frame → consent/preferences → authorized backend → credential injection for current owned endpoint | Real hidden Electron local-access host with fixture HTTP/WS; production profile untouched. |

## Fresh baseline results

| Command/check | Result | Interpretation |
|---|---|---|
| `npm run lint` | PASS | Frontend TypeScript, not ESLint/security analysis |
| `npm run typecheck:frontend-tests` | PASS | Application/test contracts |
| `npm run test:frontend` | PASS 68/68 | Unit/state tests |
| `npm run test:composer` | PASS | Composer/message states |
| `npm run build:frontend` | PASS | Actual production Vite renderer, no installer |
| `npm run test:desktop` | PASS 28/28 | Electron TypeScript and selected unit suites |
| `node --test electron/tests/security.test.cjs` | PASS 5/5 | IPC/security unit checks |
| `npm run test:installer` | PASS 3/3 | Temporary NSIS syntax fixtures; no installation |
| `npm run test:versioning` | FAIL 17/18 | `test/versioning.test.cjs:209` hard-codes 1.0.0; real metadata is 1.0.1. Builder correctly rejects inconsistent context. Existing test defect, not proof the installer fails. |
| Go vet/build/test `./... -count=1 -timeout=180s` | PASS on normal-permission recheck | Initial sandbox cache-access failures were environmental; fresh tests passed all packages |
| `node scripts/run-security-native.cjs` | Actual OS key checks passed twice on recheck | Initial sandbox reported unavailable OS storage despite exit 0: harness failure propagation needs strengthening; exit code alone was not trusted |
| `node scripts/run-local-access-smoke.cjs` | PASS on normal-permission recheck | Hidden Electron, temporary profile, fixture HTTP/WS |
| `npm run test:electron-renderer` | PASS, errors=[] on recheck | Production renderer/preload, fixture backend; not production tray/Go/physical PCs. Initial sandbox renderer launch failed. |
| `Get-AuthenticodeSignature` read-only | NotSigned | Existing 1.0.1 build-014 setup, unpacked application and backend; neither modified nor launched |
| Isolated corruption/future-schema overlay | FAIL both cases | Temporary fixture original bytes overwritten; no installed history touched |
| Go race detector | NOT RUN | `CGO_ENABLED=0`; requires a suitable Windows runner |
| Physical PCs, clean install/upgrade, OS toasts, 100-device/screen reader | NOT VERIFIED | Manual matrix is a separate release gate |

Observed tools: Node 22.14.0, npm 10.9.2, Go 1.25.6 windows/amd64, test Electron 32.3.3/Node 20.18.1. Local ignored evidence: `.build/feature-audit/*`. No installer/release build, publish, Git change or installed-profile operation occurred during Stage A.

## Reproduced storage defect

The audit-only Go overlay creates its own `t.TempDir()` JSON, calls `storage.New`, stops the writer, then checks original bytes. Malformed JSON and a valid object with schemaVersion 99/future-only data both became a schema-3 snapshot. `LoadFromDisk` silently ignores errors/future versions; `New` starts a writer regardless. The one-time pre-security backup does not justify overwriting originals.

```powershell
Set-Location backend-go
$auditOverlay = (Resolve-Path ../.build/feature-audit/storage-overlay.json).Path
go test "-overlay=$auditOverlay" ./internal/storage -run TestFeatureAuditHistoryMustSurviveInvalidOrFutureSchema -count=1 -v
```

The overlay and its test source are under ignored audit output; no product source was injected on disk. Expected behavior: explicit load error, no writer and no automatic reset. Never run the reproduction on an installed profile.

## Security references and boundaries

Windows safeStorage provides OS protection, not isolation from malware under the same signed-in user; see [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage). Local chats/downloaded files remain unencrypted at rest. Do not blindly replace APIs using latest documentation without considering the installed Electron version.

Custom key verification must be reviewed together with first-contact policy. The `InsecureSkipVerify` field alone does not prove verification is absent: inspect the real `VerifyConnection` callback, as documented by [Go TLS Config](https://pkg.go.dev/crypto/tls#Config). These tests do not constitute an independent cryptographic audit.

If SQLite is approved later, its [online backup API](https://www.sqlite.org/backup.html) supports consistent live snapshots; current JSON migration backups are not SQLite recovery.
