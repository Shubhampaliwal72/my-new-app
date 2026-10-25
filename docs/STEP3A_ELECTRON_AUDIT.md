# Electron main-process audit — Step 3A

MEASURED: [complete pre-change AST inventory, including exact command strings](step3a-evidence/11-sync-call-inventory.json). There were 16 execSync call sites and no spawnSync call sites in production main.ts. Baseline line numbers below refer to the inventory. Frequency is a source caller trace, not a measured count of commands on either PC.

| Line | Command / caller | Source frequency / replacement |
| --- | --- | --- |
| 271 | taskkill by backend image / initBackend | Startup only after busy ports + failed health retry; now async, 2.5 s bound |
| 273 | pkill backend / initBackend, POSIX branch | Same startup condition; now async |
| 392 | taskkill owned PID/tree / killBackendProcess | Quit/signals; now one shared async cleanup promise, awaited before exit |
| 395 | taskkill by image / killBackendProcess | Repeated quit hooks previously; removed, cleanup targets only owned PID |
| 955 | route print / detectLocalNetworkIpv4 | get-local-ip IPC, from network hooks/helpers; removed |
| 984 | ipconfig / detectLocalNetworkIpv4 | Windows fallback; removed |
| 1025 | PowerShell Get-NetRoute / detectLocalNetworkIpv4 | Windows fallback; removed |
| 1037 | ip route / detectLocalNetworkIpv4 | POSIX fallback; removed |
| 1138 | PowerShell Get-NetIPAddress / detectLocalNetworkIpv4 | Later Windows fallback; removed |
| 1149 | ipconfig / detectLocalNetworkIpv4 | Later Windows fallback; removed |
| 1162 | ip route / detectLocalNetworkIpv4 | Later POSIX fallback; removed |
| 1174 | hostname -I / detectLocalNetworkIpv4 | Last POSIX fallback; removed |
| 1286 | ipconfig / get-all-adapters IPC | Network refresh / manual diagnostics; removed |
| 1545 | elevated PowerShell Start-Process / fix-firewall-elevation IPC | Explicit user action only; async, up to 120 s for UAC/action completion |
| 1634 | netsh TCP rule / ensureWindowsFirewallRules | app.whenReady, once per launch; now async with bound |
| 1635 | netsh UDP rule / ensureWindowsFirewallRules | Same startup call; now async with bound |

get-local-ip is called by useNetworkInterface (mount, network refresh, readiness/reconnect and a polling interval clamped to at least four seconds) and utils/network.ts resolution helpers. The old function cached only its first os.networkInterfaces success for four seconds; fallbacks could run repeatedly. get-all-adapters is called by the same refresh/resolution helpers and on demand; it did not have a shell-result cache. Exact user invocation frequency is NOT VERIFIED. The hot paths now await existing read-only Go GET /api/network/refresh or /api/network/adapters, with a 1.5 s total snapshot deadline. IP requests coalesce while in flight and cache successful IPs for four seconds. Pure os.networkInterfaces is the fallback; no shell is spawned.

MEASURED: [before](step3a-evidence/11-electron-before.txt), [after](step3a-evidence/11-electron-after-final.txt). Six deliberately stalled HTTP requests prevented a seventh local control request from reaching its handler with the old maxSockets:6 agent. The new keep-alive agent has no six-socket admission cap (maxSockets:Infinity, eight idle sockets). IPC requests have a six-second wall-clock deadline in addition to the existing socket timeout. A child-command test verifies that a 15 ms main-thread timer runs while a separate 150 ms command remains active. The AST test verifies zero remaining synchronous child-process calls.

Startup logs electron and node runtime versions to the existing launch.log. Existing backend stdout/stderr capture, diagnostics IPC and notification topic subscription remain. The ws dependency predates 3A. [The hidden Electron 32.3.3 smoke host](step3a-evidence/13-electron-renderer-smoke-unrestricted.txt) measured globalThis.WebSocket as undefined and opened a ws connection successfully. Its production renderer/preload exercised typing, delivery, retry and one socket subscription. It uses HTTP/STOMP fixtures, not production main/tray or a physical LAN. Real installed-app notification visibility and launch-log collection on both PCs remain NOT VERIFIED.

Converting force-kill cleanup to async required waiting for that command before Electron exits. This retains the previous forced-stop policy; it does not implement 3C's graceful Go shutdown. Network UAC/firewall commands were not executed by these automated tests.
