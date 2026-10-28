# Networking startup and port-conflict recovery

The reported onboarding failure came from Electron's combined preflight check: if HTTP 8085, TCP messaging 8889, **or UDP discovery 8888** appeared occupied, it threw the same startup error. This blocked onboarding even when only discovery conflicted. A bind/release probe also could not reserve a port for the later backend launch.

The screenshot proves that this check rejected startup. It does not identify which PC2 socket/process owned a port. Seeing PC2 in another peer list is consistent with an older background service or cached discovery; it does not prove either explanation without the PC's launch log/process information.

## Resulting behavior

- The backend binds the real HTTP and messaging listeners. If the preferred port is occupied or unavailable, it binds a free OS-assigned port. The local HTTP API remains loopback-only and requires the launch token.
- The actual messaging port is installed in the profile before discovery starts. Peers receive that port through existing presence/message metadata, rather than attempting the occupied default.
- UDP binds the preferred discovery port, then common fallback ports 18888 and 28888 (retaining the legacy 8888 rendezvous), then an ephemeral port if none is available. Broadcast/direct/sweep presence tries the small common rendezvous set. Replies use the observed UDP source port, so they return to the actual listener.
- A readiness record travels on the owned child's stdout pipe. Electron validates its PID and port values, then authenticates health on the reported endpoint. A random local service cannot be adopted because it happens to answer a public health request.
- Onboarding completion and the first-run gate wait for that endpoint before mounting messaging hooks. Existing HTTP clients, direct uploads/downloads, diagnostics, renderer WebSocket, main notification WebSocket, health, metrics and maintenance requests follow the selected local endpoint. The renderer never receives the API token.
- A small OS-backed lock prevents two updated backends from writing the same chat store. Closing the process releases it; a leftover lock file is harmless. Managed children watch their parent's stdin pipe: closing Electron or losing the parent requests shutdown. Normal shutdown closes services and joins the persistence writer's final flush; a bounded force-stop remains a fallback for an unresponsive owned child.
- On Windows, a previous service from the **same executable path and user** can be identified using OS process metadata. Lymora offers a clear Restart/Cancel dialog. Only after confirmation does it recheck PID/creation time and stop that exact candidate. It does not kill every process named messenger-backend or terminate an unrelated port owner. Uninspectable/different installations are not silently terminated.
- Ordinary startup failures are short, actionable messages. The onboarding UI strips Electron's `Error invoking remote method 'complete-setup': Error:` wrapper.

No device pairing, address-based trust policy, cloud registration, LAN encryption, or public version bump was added. Discovery source-port tracking is routing information, not authentication.

## Firewall compatibility

The explicit in-app firewall action now grants incoming traffic to the exact backend executable on **Private networks, LocalSubnet only**, rather than pinning it to one launch's messaging/discovery ports. This supports later fallback-port changes. The backend's HTTP listener remains bound to loopback even with a program rule.

The distributed firewall helper uses the same restriction and verifies an identifiable backend path; it no longer opens default ports for every program on every network profile. It prefers installed locations, can accept an explicit backend path, and supports unpacked/development locations. When the path cannot be identified, it directs the user to Lymora Settings and adds no rule. The in-app action is preferable when multiple installations exist because it knows the currently running backend path.

Neither action runs automatically or disables Windows Firewall. Changing rules still requires the user's explicit action/UAC approval. Public-network or corporate restrictions remain in force. A mocked-command test verified the generated batch arguments without changing this machine's real firewall rules.

## Verification

Passed:

| Check | Result |
| --- | --- |
| `go test ./...` | All packages passed, including integration and architecture checks |
| New occupied-listener tests | HTTP/TCP choose actual fallback ports; the original socket owner remains undisturbed |
| UDP tests | Fallback listener binds, replies reach the observed source port, and two fallback listeners share a usable rendezvous |
| Chat-store lock test | Concurrent writer denied; closing the owner releases the lock without deleting a stale file |
| `npm run test:frontend` | 44 passed, including clients constructed before dynamic endpoint selection and clean onboarding errors |
| `npm run test:desktop` | 16 passed, including split readiness records, invalid PID/metadata, startup failures/timeouts, setup and existing notification/transport behavior |
| `npm run test:electron-renderer` | 85 renderer checks passed: onboarding/reload, messaging, typing, file delivery, groups, notification settings, themes and keyboard/reduced-motion behavior |
| `npm run test:local-access` | 11 real Chromium checks passed, including HTTP/WS fallback endpoints and denial of credentials to the old endpoint/foreign windows |
| Native Windows process recovery test | 5 checks passed against a temporary test-owned process: executable, same user, creation-time recheck, foreign-path rejection, targeted termination |
| Firewall helper test | Passed with test-owned net/netsh stand-ins; confirms executable scope, Private/LocalSubnet restrictions, and absence of fixed local ports |
| TypeScript lint/typechecks | Passed |
| Final NSIS package and `npm run test:build` | Build 005 passed; 40 artifact hashes, packaged version/preload and WebSocket runtime verified |
| Final backend/frontend source manifests | Both match the current working tree |

The first readiness unit test had an incorrectly escaped newline in its Node fixture; that fixture was corrected. Final startup tests pass. No Windows startup setting or real firewall rule was changed by these tests. No installed user backend was stopped by the controlled process-recovery test.

Final installer: `electron/dist-installer/development/1.0.0/build-005/Lymora LAN-Setup-1.0.0-build.005-x64.exe`. Public version remains 1.0.0 and no release/changelog entry was generated. Existing numbered installers are preserved. Build 004 was an intermediate package before the firewall-helper adjustment; use Build 005.

Final logs are retained in ignored `.codex-backup/port-fix-*.txt`. There are no unresolved failures among the final checks. No actual two-PC deployment, installed upgrade, or privileged firewall-rule change was performed by these tests.

Still requiring installation testing on both physical PCs: Wi-Fi/hotspot broadcast behavior, Windows network classification/firewall policy, real toast delivery, sleep/resume, and upgrades from old installations. No software can guarantee automatic discovery if all rendezvous traffic is blocked by network policy. An older service from another installation/user is not eligible for silent recovery; close it explicitly. Confirming a legacy restart can interrupt an active transfer, so the dialog asks users to finish transfers first.

Primary references checked: [Windows LockFileEx lifetime/locking behavior](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-lockfileex), [Electron request-header interception](https://www.electronjs.org/docs/latest/api/web-request#webrequestonbeforesendheadersfilter-listener).

## Changed files

| File(s) | Purpose |
| --- | --- |
| `backend-go/internal/netinfo/listeners.go` | Actual TCP/UDP binding and common discovery fallback ports |
| `backend-go/internal/transport/listener.go` | Actual messaging port installed in the self profile before accepting traffic |
| `backend-go/internal/discovery/{lifecycle,manager,receive,direct,broadcast,sweep}.go` | UDP binding fallback, bounded observed-source-port map, common rendezvous sends and direct replies |
| `backend-go/cmd/messenger/{main,lifecycle,startup}.go` | Listener ordering, actual HTTP endpoint, child readiness, managed-parent shutdown and final history flush |
| `backend-go/internal/storage/instance_lock*.go` | OS-backed single-writer lock; Windows and Unix implementations and tests |
| `electron/src/backendStartup.ts` | Bounded owned-child readiness parser and actionable startup errors |
| `electron/src/previousBackend.ts` | Asynchronous Windows ownership inspection and confirmed narrow restart |
| `electron/src/main.ts` | Removes combined preflight, wires actual endpoint through native/background clients, updates recovery/shutdown, CSP and scoped firewall action |
| `electron/src/localAccess.ts` | Credential injection follows the current endpoint while excluding old/foreign endpoints |
| `electron/src/preload.ts`, `shared/{electron-api,backend-endpoint}.d.ts` | Typed endpoint IPC; no secret exposed |
| `frontend/src/integrations/electron/backendEndpoint.ts` | Validates and installs the current loopback HTTP/WS addresses |
| `frontend/src/features/onboarding/{FirstRunGate,preferences}.tsx/ts` | Waits for endpoint configuration before messaging mounts |
| `frontend/src/services/{httpClient,stomp}.ts` | Previously constructed clients use the selected runtime endpoint |
| `frontend/src/types/guards.ts` | Removes Electron implementation boilerplate from displayed errors |
| `fix-firewall.bat` | Program-specific Private/LocalSubnet rules compatible with port changes |
| `frontend/tests/{backend-endpoint.test.ts,electron-smoke.cjs}` | Dynamic-client behavior, error copy and fixture endpoint IPC |
| `electron/tests/{backend-startup.test.cjs,previous-backend-native.cjs,firewall-helper.test.cjs,local-access-native.cjs}` | Readiness/recovery/firewall behavior and native changing-port security checks |
| `backend-go/{cmd/messenger/ports_test.go,internal/netinfo/listeners_test.go,internal/integration/ports_test.go}` | Actual occupied-port and fallback discovery regressions |
| `package.json` | Includes readiness regressions in the repeatable desktop test command |
| `docs/PORT_RECOVERY.md` | Findings, behavior, tests, limits and implementation map |
