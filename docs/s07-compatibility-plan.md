# S07 — bounded compatibility review and recovery guidance

Approved 2026-11-18 after the S06 checkpoint. S06 committed locally on desktop `dev` as `c3dd488`. No push, installer, profile migration or release is authorized here.

## Evidence and scope before implementation

Existing strict gates already reject old/missing/ambiguous ALPNs, TLS below 1.3, unpaired/replaced keys, wrong envelope versions and legacy clear. Saved trust reload and future/corrupt trust/history preservation have regression tests. Discovery's `protocolVersion` and names are untrusted presence hints, not admission or compatibility certification. There is no authenticated application-build/capability negotiation to redesign in this task.

The observed gap is error propagation: `security/client` returns a generic wrapped handshake error; direct/background delivery clears temporary error text and expiration replaces the actual failure with an offline claim. ACK validation checks version/type/id/status but its errors are similarly lost. The failed-message row exposes key recovery but most other explanations appear only in a tooltip. File READY validation currently asserts an outdated peer even when a malformed or mismatched response could cause the refusal.

Implement only local error categories and presentation: distinguish TCP unavailable, TLS not established, paired admission unconfirmed, and invalid/mismatched acknowledgement. Preserve causes for diagnostics and prioritize existing key/block security codes. Retain the last attempt's category through the existing `errorCode` field and use it for failure guidance, including scanner expiry and group member errors. No new field/schema or peer capability claim. Unknown errors retain existing general retry behavior. Explicit retry/success clears old guidance. No new automatic security action.

Keep the existing ALPNs, message/clear/group/file versions, pairing policy, limits, native scrolling/UI design and retry deadlines/decisions. Do not add protocol probes, fallbacks, auto-trust, version guessing, APIs or dependencies. Any change to these requires a separate design gate.

## Verification and stopping point

Extend negative matrices for future ALPNs and pairing versions; test ACK version/type/id/status refusal, accurate local classifications, unchanged security error precedence, last-attempt guidance and success/retry cleanup. Reuse current direct/group/file, restart, stale queue, schema and trust tests. Add renderer checks for visible guidance and preserved retry actions. Run Go vet/build/all tests, frontend types/unit/build, Electron/security/local-access/renderer checks and existing packaging metadata checks as appropriate. Use disposable profiles only; do not claim physical mixed-version certification.

Document a copy-preserving office upgrade/rollback procedure and exact remaining limitations. Stop after S07 results for commit/next-task approval. Production MLS remains deferred; do not start M01 automatically.
