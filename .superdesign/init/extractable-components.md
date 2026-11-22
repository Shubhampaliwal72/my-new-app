# Extractable shared components

## Layout
- AppHeader — frontend/src/components/layout/AppHeader.tsx, shell header with existing Lymora mark, discovery and theme actions.
- NavigationRail — frontend/src/components/layout/NavigationRail.tsx, vertical navigation with unread counts and active state.
- ConversationSidebar — frontend/src/features/contacts/ConversationSidebar.tsx, search, filters, contacts and online summary.

## Messaging
- ConversationWorkspace — frontend/src/features/messaging/ConversationWorkspace.tsx, conversation header, history, composer and transient dialogs.
- MessageBubble — frontend/src/features/messaging/MessageBubble.tsx, incoming/outgoing content and metadata.
- ComposerInput — frontend/src/features/messaging/ComposerInput.tsx, shared direct/group input, attachment and emoji controls.

## Primitives
- Dialog — frontend/src/components/ui/Dialog.tsx, accessible modal shell with focus return/trap and escape behavior.
- FloatingLayer — frontend/src/components/ui/FloatingLayer.tsx, anchored popover/menu layer.
- Brand — frontend/src/components/Brand.tsx, existing logo mark asset.
- CSS primitives .ui-button, .ui-icon-button, .ui-card, .ui-search, .ui-choice and focus/disabled states are defined in frontend/src/styles/ui.css.
