# Frontend refactor implementation report

The existing Vite/React frontend is refactored on `dev`. `ChatPage.tsx` no longer owns the application. The framework, design, storage keys and backend wire format remain in place. Go source has not been restructured. The [audit and movement plan](FRONTEND_REFACTOR.md) preceded implementation; [verification](FRONTEND_VERIFICATION.md) separates automated results from physical-PC claims.

Implementation commits: `c3f712a` (conditional main notification fix) and `03f3c2f` (frontend features, contracts and tests).

## Final structure and ownership

```text
frontend/
  README.md
  src/
    main.tsx, index.css, vite-env.d.ts
    app/
      App.tsx, ErrorBoundary.tsx, MessengerPage.tsx
    components/
      IdentityCard.tsx
      layout/AppHeader.tsx, layout/NavigationRail.tsx
    features/
      contacts/
        ConversationSidebar.tsx, AddPeerDialog.tsx
        usePeers.ts, useManualPeer.ts, useContactFilter.ts
      messaging/
        ConversationWorkspace.tsx, ConversationHeader.tsx
        MessageList.tsx, MessageBubble.tsx, MessageComposer.tsx
        ClearChatDialog.tsx
        useConversations.ts, useMessagingEvents.ts
        useMessageActions.ts, useMessageWindow.ts
        messages.ts, submitMessage.ts
      device-discovery/
        useNetworkInterface.ts, usePeerReconnection.ts
      settings/
        SettingsDialog.tsx, ProfileDialog.tsx, usePreferences.ts
      diagnostics/
        NetworkDiagnostics.tsx, TimingDiagnostics.tsx
        TransportDiagnostics.tsx, ProcessDiagnostics.tsx
        DiscoveryDiagnostics.tsx, AdapterDiagnostics.tsx
        PeerDiagnosticDialog.tsx
        useBackendDiagnostics.ts, useProcessMetrics.ts, usePeerProbe.ts
      files/
        SharedFilesPanel.tsx
    integrations/electron/
      bridge.ts, useDesktopLifecycle.ts
    services/
      api.ts, httpClient.ts, backendFetch.ts
      stomp.ts, socketEvents.ts, diagnostics.ts
    types/
      messenger.ts, network.ts, diagnostics.ts, guards.ts, health.ts
    utils/
      network.ts, useTimeouts.ts
    config/env.ts
  tests/
    messages.test.ts, socket.test.ts, httpClient.test.ts, render.test.ts
    electron-smoke.cjs
  tsconfig.json, tsconfig.tests.json
shared/electron-api.d.ts
test/register-typescript.mjs, test/typescript-loader.mjs
scripts/run-electron-smoke.cjs
```

`MessengerPage.tsx` now composes feature hooks and passes explicit capabilities into components: about 360 lines of wiring/markup replace the 3,816-line page. Identity detection and reconnection have separate lifecycles. The largest retained hook is network identity, about 480 lines, preserving its native/backend/browser fallback policy. The API remains a cohesive endpoint facade rather than a class per endpoint.

## Changes, principles and practical results

| Change | Reason / resulting behavior |
| --- | --- |
| App/error boundary/page composition separated | UI sections and business logic have focused owners. React state remains appropriate; no Redux, Zustand or duplicate store. |
| Shared domain/diagnostic/network/preload contracts | One Peer/Message model and typed desktop capabilities. Strict mode and unused-code checks are enabled. Decoders validate message/peer events, network state and stored history. |
| API facade separated from HTTP/IPC transport | Common error/deadline policy and authoritative address handling, including packaged file URLs and Vite proxy URLs. Explicit backend URLs derive WS when no WS override is supplied. Independent diagnostic requests remain separate so a stalled IPC pool cannot prevent capture. |
| Single typed socket event owner | One subscription per topic; reusable disconnect/reconnect; stale socket guards; cleanup. Selection changes no longer resubscribe listeners. Peer events update contacts immediately. |
| Shared merge/read/clear/unread rules | Exact IDs deduplicate HTTP/history/WS updates. Forward status is preserved. Distinct equal-body messages keep their distinct IDs. Clearing one IP no longer clears another IP with the same prefix. |
| Submission/action hooks | Composer clears/refocuses synchronously; networking updates the bubble independently. Retry keeps the ID. `SENDING` remains pending and late HTTP failures cannot downgrade delivered/read. Send stays available while earlier bubbles wait; Cancel stays on each pending bubble. |
| Focused layout/chat/dialog/diagnostic components | Existing markup/classes are preserved, with equivalent Tailwind class spelling and the intended composer correction. Identity cards support keyboard activation. Existing CSS tokens remain shared; no new component framework or atoms hierarchy. |
| Unused ThemeContext/socket wrapper/settings subview removed | Live preferences and the socket implementation have one owner. No empty future-feature folders or state cache were introduced. |
| Typed Electron bridge and listener ownership | Backend-ready, notification-open, focus/blur and subscription listeners are removed by their owner. Transient feedback timers are joined to component lifecycle. Browser sessions expose no invented desktop capabilities/metrics. |
| Conditional main notification socket correction | Local Electron 32.3.3 measured no native main-process constructor. Main imports production dependency `ws`, subscribes after STOMP CONNECTED, guards stale callbacks, and clears reconnect work on quit. The renderer retains browser WebSocket. See [upstream Node client documentation](https://github.com/websockets/ws#usage-examples). |
| Shared contracts included in build-input hash | Changing `shared/` invalidates the frontend manifest. Generated bundles and smoke artifacts remain ignored. |

The patterns actually applied are a typed Electron adapter, small API facade, Observer-style typed socket events, feature hooks and pure domain helpers. No Strategy/Repository framework, Next migration or giant application facade was introduced.

## File inventory

The tree lists new app/layout/feature modules. `components/TimingDiagnostics.tsx` moved into diagnostics. Removed files are `src/App.tsx`, `src/ChatPage.tsx`, `src/context/ThemeContext.tsx`, `src/services/socket.ts`, and `src/utils/hooks.ts`; live responsibilities moved to the listed owners.

Modified shared frontend files: `components/IdentityCard.tsx`, `config/env.ts`, `main.tsx`, `services/api.ts`, `services/stomp.ts`, `services/diagnostics.ts`, `types/messenger.ts`, `utils/network.ts`, and `tsconfig.json`. Added domain/bridge/decoder files, tests, test tsconfig and loader are in the tree. Root `package.json` adds verification commands; `scripts/build-inputs.cjs` hashes shared contracts. Electron changes are limited to preload, the main notification subscriber, runtime dependency and lockfile. Documentation is this report, the audit, verification, follow-up plan and frontend README; CURRENT_STATE links this checkpoint.

## Remaining work and evidence limits

Production main startup, full tray destruction/restore, visible Windows notifications and two-PC discovery/messaging still require device testing. The Electron host runs the production renderer/preload with test fixtures. Loading `ws` and connecting locally does not prove a visible toast. NSIS was not rebuilt or installed. No LAN latency or memory improvement is claimed from build/test timings.

Go transport ownership, ACK-before-storage, backend send waiting and outbox semantics remain as traced in Step 1. Renderer deadlines do not repair those defects. Network identity still contains older fallback/polling policy that needs its own behavior review before replacement. LocalStorage retains full history and can eventually hit quota; backend history remains available for sync. The shared-files page remains the existing empty feature. Original composer tests remain partly simulated; new tests exercise application code.

[FOLLOWUP_PLAN.md](FOLLOWUP_PLAN.md) records independent defects and requested loopback/origin/token work. Those security controls are not implemented here. Both physical-PC diagnostics and notes are still needed for causal conclusions.

## Adding features

Put feature-specific UI/hooks in the relevant feature directory. Share domain types in `types/`; keep pure message rules beside `messages.ts`. Extend the API facade for endpoints and typed topic map for events; reuse the single socket. Extend preload and the root shared contract together for desktop capabilities. Promote UI to `components/` only when reused, and use `index.css` tokens. Add a test against the actual boundary being changed and run [frontend/README.md](../frontend/README.md)'s commands.
