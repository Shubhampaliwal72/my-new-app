# Lymora Desktop design system

## Product and target
Lymora is a Windows desktop messenger for messages, groups and file sharing between nearby PCs on a local network. The main UI is a dense but calm, three-part messenger: a narrow vertical navigation rail, a conversation list, and the active message workspace. Keep existing copy, controls, navigation, flows, Lymora logo, and desktop geometry recognizable. Do not invent product capabilities.

## Visual direction
Create a cohesive glass-material interface inspired by the layering and translucency of modern desktop acrylic surfaces. Keep Lymora's warm orange as the only saturated brand accent. Build depth with semi-transparent fills, restrained backdrop blur, a thin bright top edge, soft inner highlights, and small ambient shadows. Use stronger translucency for the navigation rail, conversation sidebar, header, composer dock, menus, and dialogs; use denser, more opaque fills behind long-form messages and settings content so text remains easy to read. Avoid stacking several strong blurred surfaces on top of each other. Avoid neon, heavy gradients, noisy textures, excessive glow, large rounded bento cards, or moving backgrounds that distract from reading.

### Theme colors
- Light canvas: warm ivory `#FAF9F7`; rail `#F5F3F0`; sidebar/header/surface `#FFFFFF`; raised surface `#F2F0ED`; primary text `#252321`; secondary text `#625D58`; borders `#E5E1DC`; orange `#C7470B`; pressed/hover orange `#A93605`.
- Dark canvas: graphite `#101114`; rail `#17191D`; sidebar `#1B1D22`; header `#1A1C20`; surface `#202228`; raised surface `#272A30`; primary text `#F5F4F2`; secondary text `#B2B4BC`; borders `#34363D`; orange `#F06423`; bright orange `#FF7B3D`.
- Preserve semantic success, error, warning, info, and focus tokens from the source theme. Keep white text on primary orange controls.
- These are adaptation constraints from the existing repository tokens, not an invitation to introduce new hues or fonts.

### Typography and geometry
- Use the existing system stack: Segoe UI, Apple system fallback, BlinkMacSystemFont, Arial.
- Preserve existing 10–20px type hierarchy and compact messenger density.
- Use existing 8px, 12px, and 16px corner radii for utility controls and surfaces; pill radii only for compact status chips and avatars.
- Maintain existing shell sizing and responsive behavior; do not introduce a floating web landing-page shell.

### Glass/material tokens to express in the draft
- Base glass: a translucent theme-aware surface with enough opacity for dependable contrast; thin theme-aware border; subtle white/amber upper-edge highlight; soft shadow.
- Elevated glass: slightly brighter and more opaque for dialogs, active conversation rows, menus, and the composer dock.
- Inset glass: quiet input background with an inner highlight, clear focus ring, and visible placeholder text.
- In light mode, use warm white glass over an ivory canvas, with copper/amber edge reflections and dark crisp labels. In dark mode, use graphite glass with restrained orange edge reflections and bright text.
- Show incoming and outgoing messages as distinct rounded speech bubbles with a small tail/notch, calm readable fills, a fine edge, and a very subtle depth highlight. Message text and delivery metadata remain the visual priority.
- Make the conversation composer feel like a unified glass dock: a clear text well, distinct attachment/emoji actions, and an unmistakable orange send control.
- In the vertical rail, keep icons stationary while one shared translucent orange-tinted selection capsule smoothly travels to the active destination. Unread badges and focus rings remain distinct from active state.
- Theme toggle must clearly communicate current theme and remain keyboard operable.

### Motion and accessibility
- Use short, non-layout-changing transitions around 160–220ms with a soft ease-out. Active-rail movement may feel slightly elastic, but settles promptly.
- Never animate message list layout, cause scroll jumps, or delay controls. Avoid continuous motion and audio.
- Preserve visible `:focus-visible`, semantic pressed/current states, and contrast equivalent to WCAG AA for text and controls. Do not rely on blur or color alone to communicate selection.
- Reduce or remove decorative transitions when `prefers-reduced-motion` is active.
- Provide opaque color fallbacks when `backdrop-filter` is unavailable or transparency is disabled.

## Existing component map
- Shell: `frontend/src/app/App.tsx`, `frontend/src/app/MessengerPage.tsx`.
- Header/rail: `frontend/src/components/layout/AppHeader.tsx`, `NavigationRail.tsx`, `layout.css`.
- Contacts: `frontend/src/features/contacts/ConversationSidebar.tsx`, `IdentityCard.tsx`, `styles.css`.
- Messaging: `frontend/src/features/messaging/ConversationWorkspace.tsx`, `ConversationHeader.tsx`, `MessageList.tsx`, `MessageBubble.tsx`, `ComposerInput.tsx`, `styles.css`.
- Shared controls and modal behavior: `frontend/src/styles/ui.css`, `frontend/src/components/ui/Dialog.tsx`, `FloatingLayer.tsx`.
- Theme tokens: `frontend/src/styles/tokens.css`, `themes.css`, `motion.css`, provider `frontend/src/features/settings/useTheme.ts`.

## Fidelity rule
Use only the current fonts, colors, layout, and application content defined here and in the supplied source context. Keep this recognizably Lymora Messenger. Do not introduce unrelated imagery, placeholder content, nonfunctional controls, or new navigation items. The requested design is a material and interaction polish pass, not a product redesign.
