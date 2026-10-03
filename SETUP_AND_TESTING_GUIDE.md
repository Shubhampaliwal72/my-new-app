# Lymora LAN (v1.0.0) — Two-Machine Setup & Testing Guide
**Domain:** `lymora.in` | **System:** Decentralized Local-First P2P LAN Messenger

This guide provides exhaustive, step-by-step instructions to build, package, install, and test **Lymora LAN** across two separate physical computers on the same Local Area Network (Wi-Fi, Ethernet, or Mobile Hotspot).

---

## Table of Contents
1. [Network & Hardware Requirements](#1-network--hardware-requirements)
2. [Step 1: Build the v1.0.0 Production Installers](#step-1-build-the-v100-production-installers)
3. [Step 2: Transfer & Install on Both Machines](#step-2-transfer--install-on-both-machines)
4. [Step 3: Network & Firewall Configuration](#step-3-network--firewall-configuration)
5. [Step 4: End-to-End Testing Procedure](#step-4-end-to-end-testing-procedure)
6. [Alternative: Fast Developer Mode on Both Machines](#alternative-fast-developer-mode-on-both-machines)
7. [Troubleshooting & Diagnostics](#troubleshooting--diagnostics)

---

## 1. Network & Hardware Requirements

### Machine Requirements
- **Machine A (e.g., Windows Laptop or Mac):** Primary test station
- **Machine B (e.g., Second Laptop or Desktop):** Peer test station
- **Operating Systems Supported:**
  - Windows 10 / 11 (64-bit)
  - macOS 11+ (Intel or Apple Silicon)
  - Linux (Ubuntu 20.04+, Debian, Fedora, Arch)

### Network Connection
Both machines **MUST** be connected to the same local network:
- **Option 1 (Home/Office Wi-Fi):** Both devices connected to the same Wi-Fi router.
- **Option 2 (Mobile Hotspot):** One phone or laptop creates a mobile hotspot; both machines connect to it. *(Recommended if your home router has strict client isolation).*
- **Option 3 (Direct Ethernet):** Both machines plugged into the same switch or connected via an Ethernet cable.

### Port Allocation Reference
| Port | Protocol | Purpose |
|------|----------|---------|
| `8080` | HTTP / WebSocket | Local Spring Boot REST API & STOMP WebSocket |
| `8888` | UDP Broadcast | Automated LAN peer discovery & presence announcement |
| `8889` | TCP Socket | Direct peer-to-peer message delivery & read receipts |
| `3000` | HTTP | Frontend UI (Dev mode only) |

---

## Step 1: Build the v1.0.0 Production Installers

You can perform this step on your development computer. The packaging pipeline will bundle the Spring Boot backend, a tailored minimal 57MB JRE via `jlink`, and the desktop application via `electron-builder`.

### 1.1 Prerequisites on the Build Machine
- **Java:** JDK 17+ (with `jlink` available in PATH)
- **Maven:** 3.8+ (or use `./mvnw`)
- **Node.js:** v18 or v20+ with npm

### 1.2 Build the Backend & Minimal JRE
From the repository root directory, run:

```bash
# On Linux / macOS:
npm run package:backend
# (Or: bash scripts/package-backend.sh)

# On Windows:
scripts\package-backend.bat
```

**What this does:**
1. Compiles `backend/target/messenger-backend-1.0.0.jar`.
2. Invokes `jlink` to produce `backend/target/custom-jre` (~57MB) containing only the exact modules needed (`java.base`, `java.logging`, `java.naming`, `java.desktop`, `java.management`, `java.security.jgss`, `java.instrument`, `java.sql`, `jdk.unsupported`).
3. Ensures target machines **do not need any Java runtime pre-installed**.

### 1.3 Build the Desktop Installer
From the repository root directory:

```bash
# Build the production Electron app with bundled JRE
npm run package:dist
```

To target a specific OS:
```bash
cd electron

# For Windows installer (.exe / NSIS setup + portable):
npm run dist:win

# For macOS (.dmg):
npm run dist:mac

# For Linux (.AppImage / .deb):
npm run dist:linux
```

The compiled installers are created in:
```
electron/dist-installer/
  ├── Lymora-LAN-Setup-1.0.0.exe      (Windows Setup)
  ├── Lymora-LAN-1.0.0-portable.exe   (Windows Standalone)
  ├── Lymora-LAN-1.0.0-mac.dmg        (macOS)
  └── Lymora-LAN-1.0.0-linux.AppImage (Linux)
```

---

## Step 2: Transfer & Install on Both Machines

1. Copy the generated installer from `electron/dist-installer/` to a USB flash drive, or transfer via shared folder / AirDrop / local network:
   - **Machine A:** Copy `Lymora-LAN-Setup-1.0.0.exe` (or `.dmg`/`.AppImage`).
   - **Machine B:** Copy the installer suitable for Machine B's OS.
2. **Install on Machine A:**
   - Double-click the installer and follow the prompt.
   - Launch **Lymora LAN**.
3. **Install on Machine B:**
   - Run the installer and launch **Lymora LAN**.

---

## Step 3: Network & Firewall Configuration

Because Lymora LAN communicates directly over local UDP broadcast (`8888`) and TCP sockets (`8889`), OS firewalls must allow local traffic.

### Windows (Machine A & B)
1. When launching Lymora LAN for the first time, Windows Defender Firewall will show a popup:
   > *"Windows Defender Firewall has blocked some features of this app on all public and private networks."*
2. Check the box for **"Private networks, such as my home or work network"**.
3. Click **"Allow access"**.
4. *(Optional Manual Fix if blocked)*:
   - Open **Windows Defender Firewall** > **Allow an app through firewall**.
   - Ensure `Lymora LAN` or `java.exe` has checkmarks under **Private**.

### macOS (Machine A & B)
1. Go to **System Settings** > **Network** > **Firewall**.
2. If Firewall is turned ON, click **Options...** and ensure `Lymora LAN` is set to **"Allow incoming connections"**.

### Linux (Machine A & B)
If using `ufw`, allow local LAN traffic or open the application ports:
```bash
sudo ufw allow 8888/udp comment 'Lymora LAN UDP Discovery'
sudo ufw allow 8889/tcp comment 'Lymora LAN TCP Messaging'
sudo ufw allow 8080/tcp comment 'Lymora LAN Web Service'
```

---

## Step 4: End-to-End Testing Procedure

Now test real-time communication between Machine A and Machine B.

### Test 4.1: Verify Active IP on Both Machines
1. On **Machine A**, look at the top-left **"This Device"** card:
   - Note the IP address shown (e.g., `192.168.1.15:8889`).
   - Verify it is a valid LAN IP (starts with `192.168.x.x`, `10.x.x.x`, or `172.x.x.x`), **not** `127.0.0.1`.
2. On **Machine B**, check the **"This Device"** card:
   - Note the IP address shown (e.g., `192.168.1.42:8889`).

### Test 4.2: Automated Peer Discovery
1. Keep both applications open.
2. Within **3 to 5 seconds**, Machine B should automatically appear in Machine A's sidebar under **"Connected Devices"** (and vice-versa).
3. Confirm that:
   - Display name and computer hostname are accurately shown.
   - Status badge shows a green dot (`ONLINE`).
   - Clicking **"Scan LAN"** refreshes the peer list immediately.

### Test 4.3: Manual Pairing (Router Isolation Fallback)
If your router has strict client isolation that blocks UDP broadcast:
1. On Machine A, copy Machine B's IP address (e.g., `192.168.1.42`).
2. On Machine A, click **"Add Device by IP"** (`+` button).
3. Enter `192.168.1.42` (port `8889`) and click **Add Device**.
4. Machine B immediately appears in your active list!

### Test 4.4: Real-Time Bidirectional Messaging
1. On **Machine A**, click on Machine B from the **Connected Devices** list.
2. Type `"Hello from Machine A over LAN!"` and press **Enter** (or click Send).
3. On **Machine A**, notice the message status starts as `SENT` then immediately updates to `DELIVERED` with double checkmarks.
4. On **Machine B**, verify:
   - The message pops up instantly in the chat view.
   - If the app window was minimized, an OS desktop notification appears.
   - The unread counter badge updates.
5. On **Machine B**, reply with `"Received loud and clear from Machine B!"`.
6. Confirm Machine A receives the reply instantly.

### Test 4.5: High-Speed File Transfer
1. Select the chat between Machine A and Machine B.
2. In the chat composer, click the **Paperclip icon** (or switch to the **"Files"** tab).
3. Pick a test file (e.g., an image or PDF) and send it.
4. Verify that Machine B receives the file link with full name, size, and download options.

### Test 4.6: Network Disconnection & Reconnection Test
1. Disconnect **Machine B** from Wi-Fi for 20 seconds.
2. On **Machine A**, notice Machine B's status transitions to `AWAY` / `OFFLINE` once the ping threshold expires.
3. Reconnect **Machine B** to Wi-Fi.
4. Machine B's background network adapter watcher detects the link, re-broadcasts, and Machine A shows Machine B back **`ONLINE`** automatically without restarting either app.

### Test 4.7: Persistence Across Restarts
1. Close **Lymora LAN** on both machines.
2. Re-open **Lymora LAN** on Machine A and Machine B.
3. Open the previous chat:
   - Confirm all previous messages and timestamps are still intact.
   - Data is stored securely in `./data/messengerdb` (embedded H2 database) on each machine.

---

## Alternative: Fast Developer Mode on Both Machines

If you want to test code changes directly without generating installers every time:

### Machine A
```bash
# 1. Start backend
cd backend
mvn spring-boot:run

# 2. In a separate terminal, start frontend/Electron
npm run dev
```

### Machine B (Clone or copy project folder)
```bash
# 1. Start backend
cd backend
mvn spring-boot:run

# 2. In a separate terminal, start frontend/Electron
npm run dev
```

---

## Troubleshooting & Diagnostics

### Issue 1: Machine B does not appear automatically in Discovery
1. **Test basic ping connectivity:**
   - From Machine A terminal/command prompt:
     ```bash
     ping <Machine-B-IP>
     ```
   - If ping fails, your Wi-Fi router has **"AP Isolation" / "Client Isolation"** turned on.
2. **Workaround for AP Isolation:**
   - Use a **Mobile Hotspot**: Turn on hotspot on your mobile phone and connect both laptops to that hotspot. This guarantees peer-to-peer packet forwarding.
   - Or use **"Add Device by IP"** in Lymora LAN to connect directly via unicast TCP.

### Issue 2: Message shows `FAILED` or `Connection Refused`
1. Confirm Machine B is running and shows `192.168.x.x:8889` in its "This Device" card.
2. Verify TCP port `8889` is listening on Machine B:
   - **Windows:** `netstat -ano | findstr 8889`
   - **macOS / Linux:** `lsof -i :8889`
3. Test TCP connectivity from Machine A to Machine B:
   - **Windows PowerShell:**
     ```powershell
     Test-NetConnection -ComputerName <Machine-B-IP> -Port 8889
     ```
   - **Linux / macOS:**
     ```bash
     nc -zv <Machine-B-IP> 8889
     ```
   - If `TcpTestSucceeded : False`, verify Windows Defender Firewall on Machine B (allow port 8889).

### Issue 3: Backend says port 8080 or 8889 in use
- On Windows: Run `taskkill /F /IM java.exe` to stop any lingering background Java process.
- On macOS/Linux: Run `killall -9 java`.

---

## Summary Checklist

- [x] Both machines connected to the same Wi-Fi / Hotspot
- [x] Both firewalls allowed private network traffic on ports `8888` & `8889`
- [x] "This Device" shows true LAN IP (not `127.0.0.1`)
- [x] Auto-discovery displays peer device within 5 seconds
- [x] Bidirectional chat delivers messages with `DELIVERED` receipts
- [x] Messages persist after closing and relaunching the application
