# F22 — routed manual peer entry and truthful reachability state

**Status: PARTIAL.** This slice improves manual address use and prevents the UI from claiming a new device is online before reachability is checked. It does not verify multi-subnet/VPN deployment behavior.

## Changes

- The Add a device dialog says the address can be reached over a routed or VPN network.
- A newly entered endpoint is initially marked offline in the UI and backend. The backend marks it online and publishes the peer list only after its explicit TCP probe succeeds.
- A failed TCP probe leaves the endpoint offline. Re-adding a known endpoint preserves its current liveness while the new probe runs.
- Existing authenticated messaging and identity checks are unchanged; reachability does not imply device trust.

## Verification

- `go test ./... -count=1 -timeout=240s` — PASS across all backend packages.
- `npm run test:frontend` — PASS, 109/109.
- `npm run lint` — PASS (`tsc --noEmit`).
- `npm run build` — PASS; Vite transformed 1,797 modules. Existing chunk-size advisory remains.
- `git diff --check` — PASS.
- Race-detector test was attempted but could not run because CGO is disabled in this environment.

## Remaining limits

No real multi-subnet/VPN connection, firewall profile, broadcast discovery across routers, packaged-client, or two-device LAN test was performed. F22 remains partial until the manual-routing lab matrix passes. No relay service, central directory, or automatic route discovery was added.
