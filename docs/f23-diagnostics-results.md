# F23 — peer diagnostic accuracy and route-aware guidance

**Status: PARTIAL.** This change narrows peer probe claims and improves troubleshooting copy. It does not implement a general firewall/protocol diagnosis engine or certify routed/VPN operation.

## Changes

- The peer test is presented as a TCP reachability check, not an application handshake.
- Successful results state that TCP reachability does not verify Lymora authentication, device identity, or message delivery.
- Latency is shown only when the probe actually reports a finite measurement; no synthetic fallback value is displayed.
- Removed a first-three-IPv4-octet comparison that was labeled as a subnet result despite not knowing the interface mask or routing table.
- Replaced same-Wi-Fi troubleshooting with route-aware guidance: routed subnets may work, broadcast discovery generally does not cross routers, and manual address entry may be needed.
- Removed the copied broad Windows firewall command using `profile=any`; advice now directs users to inspect the target PC’s rule for the trusted network profile.

## Verification

- `npm run test:frontend` — PASS, 108/108.
- `npm run lint` — PASS (`tsc --noEmit`).
- `npm run build` — PASS; Vite transformed 1,797 modules. Existing advisory remains for the 515 kB main JavaScript chunk and 364 kB emoji-picker chunk.
- `git diff --check` — PASS.

## Remaining limits

No physical Windows firewall test, routed/VPN multi-PC test, authenticated-protocol failure simulation, packaged-client troubleshooting run, or full diagnostic-fault matrix was performed. The existing diagnostic export redaction path is unchanged. No firewall rules, network settings, transport code, or trust behavior changed.
