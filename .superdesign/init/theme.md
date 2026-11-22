# Theme tokens and stylesheet source

## Compact token summary
- Typeface: Segoe UI with system fallbacks.
- Brand: orange #C7470B light / #F06423 dark; graphite dark theme.
- Light canvas/surfaces: warm ivory and white; charcoal copy.
- Dark canvas/surfaces: #101114 through #272A30; near-white copy.
- Radius: 8/12/16px; transitions: 140–180ms with fluid cubic-bezier.
- CSS vars are the source of truth; useTheme sets html[data-theme] and persists locally.
# Full theme and UI stylesheet files

## frontend/src/styles/tokens.css

~~~css
:root {
  --font-size-micro: 10px;
  --font-size-panel: 16px;
  --font-size-dialog: 20px;
  --font-weight-title: 600;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-7: 28px;
  --space-8: 32px;
  --space-9: 36px;
  --font-ui: 'Segoe UI', -apple-system, BlinkMacSystemFont, Arial, sans-serif;
  --font-size-caption: 12px;
  --font-size-small: 12px;
  --font-size-body: 13px;
  --font-size-message: 14px;
  --font-size-subtitle: 16px;
  --font-size-heading: 20px;
  --font-weight-normal: 400;
  --font-weight-medium: 500;
  --font-weight-semibold: 600;
  --font-weight-bold: 700;
  --line-height-body: 1.6;
  --line-height-message: 1.5;
  --radius-small: 8px;
  --radius-medium: 12px;
  --radius-large: 16px;
  --radius-circle: 50%;
  --duration-fast: 140ms;
  --duration-normal: 180ms;
  --duration-slow: 180ms;
  --duration-tooltip: 120ms;
  --ease-fluid: cubic-bezier(.2, .8, .2, 1);
  --overlay: #08090bb3;
  --on-accent: #fff;
  --shadow-switch: 0 1px 3px #0004;
  --preview-light: #FAF9F7;
  --preview-dark: #101114;
  --preview-border: #0002;
  --preview-muted: #9ba0aa44;
  --palette-slate-50: #fafafa;
  --palette-slate-100: #f4f4f5;
  --palette-slate-200: #e4e4e7;
  --palette-slate-300: #d4d4d8;
  --palette-slate-400: #a1a1aa;
  --palette-slate-500: #71717a;
  --palette-slate-600: #52525b;
  --palette-slate-700: #3f3f46;
  --palette-slate-800: #27272a;
  --palette-slate-900: #1b1c1f;
  --palette-slate-950: #121315;
  --palette-orange-500: #c2410c;
  --palette-orange-600: #b83d0a;
  --palette-orange-700: #9a3412;
}

~~~

## frontend/src/styles/themes.css

~~~css
:root, [data-theme='light'] {
  color-scheme: light;
  --canvas: #FAF9F7;
  --rail: #F5F3F0;
  --sidebar: #FFFFFF;
  --header: #FFFFFF;
  --header-border: #D6D0C8;
  --surface: #FFFFFF;
  --surface-raised: #F2F0ED;
  --surface-hover: #EBE8E4;
  --text-primary: #252321;
  --text-secondary: #625D58;
  --text-muted: #746E68;
  --border: #E5E1DC;
  --accent: #C7470B;
  --accent-hover: #A93605;
  --accent-subtle: #FFF0E5;
  --button-primary: #B8430D;
  --button-primary-hover: #A93605;
  --button-primary-text: #FFFFFF;
  --message-incoming: #F0EEEB;
  --message-outgoing: #B8430D;
  --text-on-outgoing: #FFFFFF;
  --focus-ring: #B8430D;
  --accent-text: #A93605;
  --success: #237343;
  --error: #B42332;
  --warning: #854D0E;
  --info: #1D4ED8;
  --shadow-soft: 0 1px 2px #25232108;
  --shadow: 0 16px 48px #25232124;
  --accent-glow: #C7470B12;
  --avatar-bg: #B8430D;
  --avatar-fg: #FFFFFF;
  --delivery-read: #FFF0C2;
  --delivery-delivered: #F9EDE8;
  --delivery-pending: #FFFFFF;
  --bg: var(--canvas);
  --fg: var(--text-primary);
  --muted: var(--text-secondary);
  --secondary: var(--text-secondary);
  --inset: var(--surface-raised);
  --accent-soft: var(--accent-subtle);
  --accent-highlight: var(--accent-hover);
  --glass-surface: var(--surface);
  --glass-edge: transparent;
  --tooltip-bg: #252830;
  --tooltip-fg: #FFFFFF;
  --tooltip-border: #454852;
  --outgoing: var(--message-outgoing);
  --outgoing-fg: var(--text-on-outgoing);
  --surface-elevated: var(--surface-raised);
  --focus: var(--focus-ring);
  --action-primary: var(--button-primary);
  --action-secondary: var(--surface);
  --selected: var(--accent-subtle);
  --sidebar-bg: var(--sidebar);
  --conversation-bg: var(--canvas);
  --bubble-incoming-bg: var(--message-incoming);
  --bubble-incoming-fg: var(--text-primary);
  --composer-bg: var(--surface);
  --composer-input-bg: var(--surface);
  --composer-tool-bg: var(--surface-raised);
  --composer-inset-shadow: #25232108;
  --composer-send-bg: #C7470B;
  --composer-send-hover: #A93605;
  --composer-send-fg: #FFFFFF;
}

[data-theme='dark'], .dark {
  color-scheme: dark;
  --canvas: #101114;
  --rail: #17191D;
  --sidebar: #1B1D22;
  --header: #1A1C20;
  --header-border: #454852;
  --surface: #202228;
  --surface-raised: #272A30;
  --surface-hover: #2B2E35;
  --text-primary: #F5F4F2;
  --text-secondary: #B2B4BC;
  --text-muted: #9498A2;
  --border: #34363D;
  --accent: #F06423;
  --accent-hover: #FF7B3D;
  --accent-subtle: #3A251C;
  --button-primary: #B8430D;
  --button-primary-hover: #A93605;
  --button-primary-text: #FFFFFF;
  --message-incoming: #282A30;
  --message-outgoing: #A83A0C;
  --text-on-outgoing: #FFFFFF;
  --focus-ring: #FF925A;
  --accent-text: #FF925A;
  --success: #77C89A;
  --error: #FDA4AF;
  --warning: #FCD34D;
  --info: #93C5FD;
  --shadow-soft: 0 1px 2px #00000014;
  --shadow: 0 16px 48px #00000059;
  --accent-glow: #F0642312;
  --avatar-bg: #B8430D;
  --avatar-fg: #FFFFFF;
  --delivery-read: #FFF0C2;
  --delivery-delivered: #F9EDE8;
  --delivery-pending: #FFFFFF;
  --bg: var(--canvas);
  --fg: var(--text-primary);
  --muted: var(--text-secondary);
  --secondary: var(--text-secondary);
  --inset: var(--surface-raised);
  --accent-soft: var(--accent-subtle);
  --accent-highlight: var(--accent-hover);
  --glass-surface: var(--surface);
  --glass-edge: transparent;
  --tooltip-bg: #F1F0ED;
  --tooltip-fg: #252321;
  --tooltip-border: #D6D0C8;
  --outgoing: var(--message-outgoing);
  --outgoing-fg: var(--text-on-outgoing);
  --surface-elevated: var(--surface-raised);
  --focus: var(--focus-ring);
  --action-primary: var(--button-primary);
  --action-secondary: var(--surface);
  --selected: var(--accent-subtle);
  --sidebar-bg: var(--sidebar);
  --conversation-bg: var(--canvas);
  --bubble-incoming-bg: var(--message-incoming);
  --bubble-incoming-fg: var(--text-primary);
  --composer-bg: var(--surface);
  --composer-input-bg: #1B1D22;
  --composer-tool-bg: var(--surface-raised);
  --composer-inset-shadow: #0000001F;
  --composer-send-bg: #E34B09;
  --composer-send-hover: #C7470B;
  --composer-send-fg: #FFFFFF;
}

~~~

## frontend/src/styles/global.css

~~~css
html, body, #root {
  height: 100%;
  width: 100%;
  margin: 0;
  overflow: hidden;
  background: var(--bg);
  color: var(--fg);
  font-family: var(--font-ui);
  -webkit-font-smoothing: antialiased;
}

* {
  box-sizing: border-box;
}

button, input, select, textarea {
  font: inherit;
}

button {
  cursor: pointer;
}

button:disabled {
  cursor: default;
  opacity: .5;
}

button, a, input, textarea, select, summary {
  outline-offset: 3px;
}

:focus-visible {
  outline: 2px solid var(--focus);
}

button {
  transition: background-color var(--duration-fast),color var(--duration-fast),border-color var(--duration-fast);
}

::selection {
  background: var(--button-primary);
  color: var(--button-primary-text);
}

::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: 6px;
}

.ui-app {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--bg);
  color: var(--fg);
  font-size: var(--font-size-body);
}

.ui-app h1, .ui-app h2, .ui-app h3, .ui-app p {
  margin: 0;
}

.ui-app h1 {
  font-size: var(--font-size-heading);
  font-weight: var(--font-weight-title);
  letter-spacing: -.5px;
}

.ui-app h2 {
  font-size: var(--font-size-panel);
  font-weight: var(--font-weight-title);
}

.ui-app h3 {
  font-size: var(--font-size-message);
  font-weight: var(--font-weight-semibold);
}

@media (prefers-reduced-motion:reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
}

~~~

## frontend/src/styles/ui.css

~~~css
.ui-muted {
  color: var(--muted);
  font-size: var(--font-size-body);
  line-height: var(--line-height-body);
}

.ui-button, .ui-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: 36px;
  border: 1px solid var(--border);
  border-radius: var(--radius-small);
  background: var(--action-secondary);
  color: var(--fg);
  padding: var(--space-2) 13px;
  font-size: var(--font-size-body);
  font-weight: var(--font-weight-medium);
  white-space: nowrap;
  box-shadow: var(--shadow-soft);
}

.ui-icon-button {
  width: 36px;
  padding: 7px;
  background: transparent;
  border-color: transparent;
  box-shadow: none;
}

.ui-button:hover:not(:disabled), .ui-icon-button:hover:not(:disabled) {
  background: var(--surface-hover);
}

.ui-button.ui-primary {
  background: var(--action-primary);
  border-color: var(--button-primary);
  color: var(--button-primary-text);
}

.ui-button.ui-primary:hover:not(:disabled) {
  background: var(--button-primary-hover);
  border-color: var(--button-primary-hover);
}

.ui-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 50px;
  background: var(--button-primary);
  color: var(--button-primary-text);
  font-size: var(--font-size-micro);
  font-weight: var(--font-weight-bold);
}

.ui-avatar {
  width: 40px;
  height: 40px;
  flex: none;
  position: relative;
  border: 1px solid var(--border);
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--avatar-bg);
  font-size: var(--font-size-small);
  font-weight: var(--font-weight-title);
  color: var(--avatar-fg);
}

.ui-avatar-large {
  height: 62px;
  width: 62px;
  font-size: var(--font-size-heading);
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent-text);
}

.ui-status-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: var(--radius-circle);
  background: var(--muted);
  opacity: .5;
  flex: none;
}

.ui-status-dot.is-online {
  background: var(--success);
  opacity: 1;
  box-shadow: 0 0 0 2px color-mix(in srgb,var(--success) 12%,transparent);
}

.ui-avatar .ui-status-dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  outline: 3px solid var(--surface);
}

.ui-overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: var(--overlay);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-6);
}

.ui-dialog {
  background: var(--surface);
  color: var(--fg);
  border: 1px solid var(--border);
  border-radius: var(--radius-large);
  width: min(100%,480px);
  max-height: calc(100dvh - 48px);
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow);
  outline: none;
}

.ui-tooltip {
  position: fixed;
  z-index: 1000;
  max-width: min(240px, calc(100vw - 16px));
  padding: 6px 10px;
  border: 1px solid var(--tooltip-border);
  border-radius: 999px;
  background: var(--tooltip-bg);
  color: var(--tooltip-fg);
  box-shadow: 0 4px 14px #0002;

  font-family: var(--font-ui);
  font-size: 12px;
  line-height: 1.35;
  text-align: center;
  overflow-wrap: anywhere;
}

.ui-presence {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
  font-size: var(--font-size-caption);
  line-height: 18px;
  white-space: nowrap;
}
.ui-presence.is-online { color: var(--success); }
.ui-presence svg { flex: none; }

@supports not (backdrop-filter: blur(1px)) {
  .ui-dialog { background: var(--surface-elevated); }
}

.ui-dialog-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-5);
  padding: 20px;
  border-bottom: 1px solid var(--border);
}

.ui-dialog-header h2 {
  font-size: var(--font-size-dialog);
  line-height: 1.3;
  letter-spacing: -.4px;
}

.ui-dialog-header p {
  font-size: var(--font-size-small);
  color: var(--muted);
  margin-top: 7px;
  line-height: var(--line-height-body);
}

.ui-dialog-header .ui-icon-button {
  margin: -5px -7px 0 0;
}

.ui-dialog-body {
  padding: 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-height: 0;
}

.ui-dialog-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 16px 20px;
  border-top: 1px solid var(--border);
  background: var(--inset);
  border-radius: 0 0 16px 16px;
}

.ui-choice-list {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.ui-choice {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 17px 13px;
  border: 1px solid var(--border);
  border-radius: 11px;
  cursor: pointer;
}

.ui-choice:hover {
  background: var(--surface-hover);
}

.ui-choice:has(input:checked) {
  border-color: var(--accent);
  background: var(--selected);
}

.ui-choice input {
  accent-color: var(--accent);
  width: 15px;
  height: 15px;
  margin: 0;
}

.ui-choice>svg {
  flex: none;
  color: var(--muted);
}

.ui-choice span {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.ui-choice strong {
  font-size: var(--font-size-body);
  font-weight: var(--font-weight-semibold);
}

.ui-choice small {
  color: var(--muted);
  font-size: var(--font-size-small);
  line-height: var(--line-height-body);
}

.ui-field {
  display: flex;
  flex-direction: column;
  gap: 9px;
  font-size: var(--font-size-small);
  font-weight: var(--font-weight-semibold);
}

.ui-field input, .ui-field select {
  width: 100%;
  border: 1px solid var(--border);
  border-radius: var(--radius-small);
  background: var(--inset);
  color: var(--fg);
  padding: 9px var(--space-3);
  min-height: 40px;
  font-size: var(--font-size-body);
  font-weight: var(--font-weight-normal);
}

.ui-field small {
  color: var(--muted);
  font-size: var(--font-size-small);
  line-height: var(--line-height-body);
  font-weight: var(--font-weight-normal);
}

.ui-input-action {
  display: flex;
  gap: var(--space-2);
}

.ui-form {
  display: flex;
  flex-direction: column;
  gap: 22px;
}

.ui-form-footer {
  justify-content: flex-end;
  margin-top: 5px;
}

.ui-error {
  color: var(--error);
  font-size: var(--font-size-body);
  line-height: var(--line-height-body);
}

.ui-info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  font-size: var(--font-size-small);
}

.ui-info-row>span:last-child {
  word-break: break-all;
  text-align: right;
}

.ui-advanced summary {
  cursor: pointer;
  font-size: var(--font-size-body);
  font-weight: var(--font-weight-semibold);
}

.ui-advanced[open]>summary {
  margin-bottom: var(--space-4);
}

.ui-advanced>p {
  margin-bottom: var(--space-4);
}

.ui-advanced .ui-field {
  margin: 15px 0;
}

/* Shared transient feedback, including attachment validation and transfer errors. */
.app-notifications { position: fixed; right: 20px; top: 70px; z-index: 1000; display: grid; gap: 10px; width: min(420px, calc(100vw - 32px)); pointer-events: none; }
.app-notification { pointer-events: auto; display: flex; align-items: flex-start; gap: 10px; padding: 14px; border: 1px solid var(--border); border-radius: 16px; background: var(--surface-elevated); color: var(--fg); box-shadow: var(--shadow); }
.app-notification > svg { margin-top: 3px; flex: none; color: var(--accent-text); }
.app-notification[data-tone='error'] > svg { color: var(--error); }
.app-notification > div { flex: 1; min-width: 0; }
.app-notification p { margin: 0; overflow-wrap: anywhere; font-size: var(--font-size-body); line-height: 1.5; }
.app-notification-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }

~~~

## frontend/src/styles/motion.css

~~~css
/* Animate small surfaces, not layout dimensions or the whole message stream. */
:is(.ui-app, .ui-app-header, .ui-rail, .ui-sidebar, .ui-dialog, .ui-dialog-footer,
  .ui-card, .ui-search, .ui-avatar, .conversation-header, .conversation-composer,
  .message-composer-bar, .glass-bubble-incoming, .glass-bubble-outgoing) {
  transition: background-color var(--duration-slow) var(--ease-fluid),
    border-color var(--duration-normal) var(--ease-fluid),
    color var(--duration-normal) var(--ease-fluid),
    box-shadow var(--duration-normal) var(--ease-fluid);
}

:is(.ui-button, .ui-icon-button, .ui-nav-button, .ui-peer-row, .ui-filters button,
  .ui-choice, .ui-theme-option, .ui-favorite, .ui-nav-icon, .composer-tool, .composer-send) {
  transition: background-color var(--duration-fast) var(--ease-fluid),
    color var(--duration-fast) var(--ease-fluid),
    border-color var(--duration-fast) var(--ease-fluid),
    box-shadow var(--duration-normal) var(--ease-fluid),
    opacity var(--duration-fast) var(--ease-fluid),
    transform var(--duration-fast) var(--ease-fluid);
}

:where(.ui-button, .ui-icon-button, .ui-nav-button, .composer-tool, .composer-send):active:not(:disabled) {
  transform: scale(.98);
}

.ui-overlay { animation: surface-fade var(--duration-normal) var(--ease-fluid); }
.ui-dialog { animation: panel-arrive var(--duration-slow) var(--ease-fluid); }
.composer-emoji-popup { animation: panel-arrive var(--duration-normal) var(--ease-fluid); transform-origin: bottom left; }
.ui-message[data-arrival=true] { animation: message-arrive var(--duration-normal) var(--ease-fluid); }
.ui-tooltip { animation: hint-arrive var(--duration-tooltip) var(--ease-fluid); }
.conversation-identity, .ui-network, .ui-welcome { animation: surface-fade var(--duration-normal) var(--ease-fluid); }

@keyframes surface-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes panel-arrive { from { opacity: 0; transform: translateY(4px) scale(.99); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes message-arrive { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
@keyframes hint-arrive { from { opacity: 0; transform: translateY(3px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}

~~~

## frontend/src/index.css

~~~css
/* One CSS entry: Tailwind utilities, runtime tokens, then owned application rules. */
@import "tailwindcss";
@import "./styles/tokens.css";
@import "./styles/themes.css";
@import "./styles/tailwind.css";
@import "./styles/global.css";
@import "./styles/ui.css";
@import "./components/layout/layout.css";
@import "./components/brand.css";
@import "./components/identity-card.css";
@import "./features/contacts/styles.css";
@import "./features/settings/styles.css";
@import "./features/updates/styles.css";
@import "./features/diagnostics/styles.css";
@import "./features/messaging/styles.css";
@import "./features/groups/styles.css";
@import "./features/onboarding/styles.css";
@import "./features/support/styles.css";
@import "./features/security/styles.css";
@import "./styles/motion.css";

~~~


