# Main-screen component dependency trees

## Primary messenger
Entry frontend/src/app/MessengerPage.tsx rendered within frontend/src/app/App.tsx.
- AppHeader: Brand, UpdateIndicator, theme and discovery controls.
- NavigationRail: active Chats/Groups/Network, Settings and Profile.
- Chat mode:
  - ConversationSidebar: IdentityCard rows, search/filter state, contacts and unread state.
  - ConversationWorkspace:
    - ConversationHeader
    - ConversationPairingNotice
    - MessageList → MessageBubble → AttachmentCard, ReplyQuote, reactions, shared pin/edit/delete state.
    - FileDropZone and MessageComposer → ComposerInput → lazy EmojiPickerPanel, FloatingLayer.
    - ScheduledMessages and MediaGallery dialogs.
- Cross-screen overlays: MessageSearch, SettingsDialog, AddPeerDialog, ProfileDialog, ClearChatDialog, PeerDiagnosticDialog.
- Global UI: Tooltips, Notifications, SecurityCenter, DeviceSecurityProvider, ErrorBoundary.

## Groups
GroupsPanel → GroupWorkspace, group member picker, group settings, create group dialog, message list/composer.

## Settings
SettingsDialog → profile, preferences/theme, accent, backup, storage inventory, updates, about, support sections.

Visual files: frontend/src/styles/{tokens,themes,global,ui,motion}.css, frontend/src/components/layout/layout.css, frontend/src/features/contacts/styles.css, frontend/src/features/messaging/styles.css.
