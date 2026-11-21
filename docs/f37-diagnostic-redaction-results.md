# F37 follow-up — privacy-safe diagnostic export

**Status: implemented at the frontend source/fixture boundary; F37 remains PARTIAL.** This scoped change hardens the existing advanced diagnostics view and clipboard action. It does not change backend collection, LAN behavior, authentication, transport, or persistence.

## Finding and change

The existing support-report flow already used an allowlist, but the separate “Copy diagnostics” action serialized complete backend, renderer, and Electron objects. Those payloads can contain device names, IP/socket addresses, notification event details, raw error strings, and the local launch-log path. The expanded local event detail also rendered backend trace objects directly.

Added a dedicated allowlist for displayed/copyable event timelines and clipboard summaries. It retains only a small set of status booleans/counts, known kind/direction/transport values, UUID-shaped event IDs, bounded numeric timing phases, renderer state, and safe Electron booleans/state. It drops arbitrary nested fields and strings such as targets, socket addresses, errors, phase details, observation payloads, hostnames, adapter names, port numbers, and filesystem paths. The control is labeled “Copy safe summary,” and the panel explains what is excluded. Existing diagnostics collection remains local to the application.

## Verification

`frontend/tests/diagnostic-export.test.ts` injects address/name/path/error/message-like secrets at top level and inside nested observations, then asserts they do not appear in the generated export. It also checks invalid identifiers, arbitrary stage strings, and unbounded timing values are rejected. Existing support-report allowlist tests remain in place.

PASS: `npm run lint`; `npm run typecheck:frontend-tests`; full `npm run test:frontend` (**105/105**); production `npm run build` (Vite reports the main bundle at about 507 KB, above its 500 KB advisory threshold; this warning was present before this slice); and `npm run test:electron-renderer` (`passed: true`, `errors: []`). `git diff --check` passes. No real user profile, network address, support report, or log was accessed or transmitted.

## Limits

This protects the advanced screen and clipboard export. Raw diagnostic fields still exist in bounded in-memory local diagnostics and the local authenticated diagnostics API because current troubleshooting views and trace collectors use them. This change does not claim protection from same-user malware, compromised processes, or a malicious local administrator. Broader F37 crash/power-loss, fault/scale testing, and physical/package qualification remain outstanding.
