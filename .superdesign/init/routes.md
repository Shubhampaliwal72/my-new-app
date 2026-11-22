# Desktop route and screen map

This is a Vite + React single-window desktop application, not a URL-routed website. The primary shell is frontend/src/app/App.tsx → MessengerPage.

## Main messenger shell
- Screen: Chats, default activeTab === chats.
- App header: brand, update indicator, local-network discovery, theme control.
- Navigation rail: Chats, Groups, Network, Settings, Profile.
- Chat mode: ConversationSidebar plus selected ConversationWorkspace; when no chat is selected, a welcome surface appears.
- Groups mode: GroupsPanel, with group list and GroupWorkspace.
- Network mode: NetworkDiagnostics.
- Settings and Profile: modal dialogs mounted above the main shell.
- First launch: FirstRunGate renders onboarding before the messenger.

## Entrypoints
- Vite entry: frontend/src/main.tsx
- App root: frontend/src/app/App.tsx
- Main state and shell: frontend/src/app/MessengerPage.tsx
