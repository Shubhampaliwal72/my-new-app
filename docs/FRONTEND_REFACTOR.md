# Frontend audit and refactoring plan

This frontend task follows Step 1. The Go package restructure, two-PC root-cause analysis and loopback/token security implementation remain pending. The two-PC files were not present in the prior message. During frontend verification the installed Electron 32.3.3 runtime measured `mainWebSocketConstructor: "undefined"`; the previously authorized conditional `ws` change is therefore included. This runtime finding does not establish the causes on both physical PCs.

## Audit before edits

MEASURED by reading the current sources: Vite 8 with React 19, TypeScript and Tailwind 4; no Next.js runtime or routing framework. `frontend/index.html` loads `src/main.tsx`, which mounts `App.tsx` and `ChatPage.tsx` under React StrictMode. Only `frontend/` is an application source tree. The root package delegates build/dev commands there.

State uses React state/ref/effect/memo hooks and localStorage, without Redux or another state library. `ChatPage.tsx` is about 3,800 lines. It owns UI, local history, send/retry/cancel, typing, unread counts, peer filtering, diagnostics, desktop controls and modal rendering. `utils/hooks.ts` combines network identity and peer reconnection in about 745 lines. An unused ThemeContext duplicates the live page's theme responsibility.

`services/api.ts` combines fetch/IPC transport and endpoint operations. Several other modules reconstruct backend URLs and repeat fallback fetches. `services/stomp.ts` owns one WebSocket but subscribes to typing twice and dispatches that payload through both paths. The page subscribes again whenever peer/selection/profile dependencies change. History and live message handlers duplicate merging and state-transition rules. Anonymous focus/blur handlers and the backend-ready IPC listener are not fully removed.

The Electron preload exposes IPC through `window.electronAPI`; renderer call sites cast it to `any`. The packaged address is loopback HTTP/WS 8085 with `/ws-messenger`; TCP and UDP ports are backend concerns (8889/8888). Config already reads the centralized application name. HTTP responses with SENDING currently get promoted to DELIVERED by the page, which does not preserve the backend's actual status.

MEASURED baseline: frontend `npm run lint` and `npm run build`, root `npm run test:composer`, and Electron `npm run build` all exited 0. Vite reported 1,672 transformed modules and a successful production build. Existing composer tests partly simulate UI behavior, so they do not establish mounted React or two-PC behavior.

## Incremental plan

| Current location | Target | Responsibility and reason | Main regression risk |
| --- | --- | --- | --- |
| Page-local Peer/Message/process interfaces | shared domain/diagnostic types | Remove conflicting models; validate external message/peer payloads | Legacy optional fields and persisted history |
| API request wrapper and scattered fetch fallbacks | `services/httpClient.ts` and `services/backendFetch.ts` | One transport policy with explicit independent diagnostic requests | file://, Vite proxy, cancellation and IPC fallback |
| Renderer Electron casts | `integrations/electron/bridge.ts` and a shared preload contract | Typed adapter for the existing browser/desktop boundary | Optional capabilities, listener cleanup and tray restore |
| Page socket/history/send logic | messaging hooks and pure message helpers | One event subscription lifecycle and one set of merge/read/unread rules | Fast WS/HTTP races, duplicate messages and selection changes |
| Page JSX | focused feature components and app layout | Preserve DOM/classes while making chat, sidebar, dialogs and diagnostics independently understandable | Layout and callback wiring |
| Network identity plus reconnect hook | device-discovery hooks | Keep independent polling/reconnection lifecycles separate | Timer cleanup and stale callback closures |
| Inactive theme provider and socket re-export | remove unused modules | Keep the existing live theme and socket implementation authoritative | Confirm no live imports before removal |

Target: `app/` composes the screen; `features/messaging`, `features/contacts`, `features/device-discovery`, `features/settings`, `features/diagnostics` and the small file panel own their related hooks/UI. Existing shared IdentityCard, configuration, domain types and CSS tokens stay shared. No empty folders, new app scaffold, state library, generic service framework or protocol migration.

Each extraction group must pass TypeScript/build checks before continuing. Preserve stable IDs, nonblocking composer, storage keys, diagnostic capture, styling and backend wire format. Explicit correctness changes are typed boundary validation, subscription/cleanup repairs, shared merge/read logic and preserving SENDING responses as SENDING. Do not claim these changes fix physical LAN latency.

## Validation boundary

Tests now exercise actual message helpers, socket client, transport and components. The initial server-rendered HTML matches the baseline after normalizing Tailwind's equivalent `bg-linear-to-tr`/`bg-gradient-to-tr` alias. This checks structure and classes, not browser painting. An isolated Electron host runs the production renderer/preload against loopback fixtures; it verifies pending sends, incoming updates, duplicate suppression, typing, retry, theme switching and resizing. Production Go/main startup, OS tray interaction, visible notifications and two-PC messaging/discovery remain NOT VERIFIED. See [the implementation report](FRONTEND_REPORT.md) and [verification results](FRONTEND_VERIFICATION.md).
