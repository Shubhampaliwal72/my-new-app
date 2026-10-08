# LAN Messenger (Lymora LAN) — Complete Project Guide & Run Instructions

A serverless, private, peer-to-peer (P2P) desktop and web local area network (LAN) messenger inspired by WhatsApp Web/Desktop. Operates entirely across your local Wi-Fi, Ethernet, or mobile hotspot network with **zero cloud servers, zero third-party dependencies, and zero internet connection required**.

---

## 1. Architecture & Port Mapping

```text
┌────────────────────────────────────────────────────────────────────────┐
│                          LOCAL NETWORK (WLAN / LAN)                    │
│                                                                        │
│   ┌───────────────────────────┐            ┌─────────────────────────┐ │
│   │   Computer 1 (PC-1)       │            │   Computer 2 (PC-2)     │ │
│   │                           │            │                         │ │
│   │ ┌───────────────────────┐ │ UDP:8888   │ ┌─────────────────────┐ │ │
│   │ │   React 19 Frontend   │ │◄──────────►│ │  React 19 Frontend  │ │ │
│   │ │   (Vite SPA Engine)   │ │ Discovery  │ │  (Vite SPA Engine)   │ │ │
│   │ └──────────┬────────────┘ │            │ └──────────┬──────────┘ │ │
│   │            │ WS / REST    │            │            │ WS / REST  │ │
│   │            │ (HTTP:8085)  │            │            │ (HTTP:8085)│ │
│   │ ┌──────────▼────────────┐ │ TCP:8889   │ ┌──────────▼──────────┐ │ │
│   │ │ Native Go Backend     │ │◄──────────►│ │ Native Go Backend   │ │ │
│   │ │ (messenger-backend)   │ │ Direct TCP │ │ (messenger-backend) │ │ │
│   │ └───────────────────────┘ │ Messaging  │ └─────────────────────┘ │ │
│   └───────────────────────────┘            └─────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

### Dedicated Port Roles
| Port | Protocol | Purpose | Scope |
|------|----------|---------|-------|
| **8085** | HTTP / WebSocket | Internal UI <-> Backend bridge (`/api/*`, `/ws-messenger`) | Localhost (`127.0.0.1`) |
| **8888** | UDP | Peer Discovery & Subnet Sweeper | Bound to `0.0.0.0`, LAN Broadcast & /24 sweep |
| **8889** | TCP | Direct Peer-to-Peer messaging, attachments, read receipts | Bound to `0.0.0.0`, Inbound/Outbound LAN sockets |

---

## 2. Quickest Path: Build the Windows .exe with 1-Click

The root of this project includes `build-exe.bat`, which runs the full compilation, staging, and packaging chain automatically:

1. Open **Command Prompt (CMD)** as Administrator or standard user.
2. Navigate to your project folder:
   ```cmd
   cd D:\my-projects\my-new-app
   ```
3. Run:
   ```cmd
   build-exe.bat
   ```
4. Find your generated installers:
   - **NSIS Setup Installer**: `electron\dist-installer\Lymora-LAN-Setup-1.0.0.exe`
   - **Standalone Portable .exe**: `electron\dist-installer\Lymora LAN 1.0.0.exe`

---

## 3. Step-by-Step Manual Build Guide

If you prefer building each piece manually, follow these exact steps in order.

### Step 1: Clean Old Installers
1. Open **Command Prompt (CMD)**.
2. Go to the project root:
   ```cmd
   cd D:\my-projects\my-new-app
   ```
3. Delete previous build artifacts:
   ```cmd
   rmdir /s /q electron\dist-installer 2>nul
   ```
4. **Expected Output**: Directory cleaned silently.

---

### Step 2: Build the Frontend Bundle
1. In CMD, navigate to the `frontend` directory:
   ```cmd
   cd D:\my-projects\my-new-app\frontend
   ```
2. Install frontend dependencies:
   ```cmd
   npm install
   ```
   **Expected Output**: `added ... packages in ...s`
3. Compile the production bundle:
   ```cmd
   npm run build
   ```
   **Expected Output**: `vite v8... ✓ built in ...s` with output in `frontend\dist\index.html`.
4. Verify the bundle exists:
   ```cmd
   dir dist\index.html
   ```
   **Expected Output**: Lists `index.html` with file size > 900 bytes.

---

### Step 3: Compile the Native Go Backend for Windows
1. In CMD, navigate to `backend-go`:
   ```cmd
   cd D:\my-projects\my-new-app\backend-go
   ```
2. Build the Windows 64-bit binary:
   ```cmd
   set GOOS=windows
   set GOARCH=amd64
   go build -o messenger-backend.exe main.go
   ```
3. Verify the executable:
   ```cmd
   dir messenger-backend.exe
   ```
   **Expected Output**: Lists `messenger-backend.exe` (~7 MB).

---

### Step 4: Stage the Executable into Electron Resources
*(This critical staging step ensures `electron-builder` includes the backend in the installer.)*
1. In CMD, return to the project root:
   ```cmd
   cd D:\my-projects\my-new-app
   ```
2. Create the staging directory if it doesn't exist:
   ```cmd
   if not exist "electron\resources\backend" mkdir "electron\resources\backend"
   ```
3. Copy the compiled executable:
   ```cmd
   copy /y backend-go\messenger-backend.exe electron\resources\backend\messenger-backend.exe
   ```
   **Expected Output**: `1 file(s) copied.`

---

### Step 5: Package the Windows Desktop App (.exe)
1. In CMD, navigate to the `electron` directory:
   ```cmd
   cd D:\my-projects\my-new-app\electron
   ```
2. Install Electron dependencies (only needed once):
   ```cmd
   npm install
   ```
3. Run the packaging command:
   ```cmd
   npm run dist:win
   ```
   **Expected Output**:
   - The pre-build guard runs: `[PASS] Frontend bundle verified`, `[PASS] Go backend executable verified`.
   - TypeScript compiles: `tsc`.
   - Electron-builder packages: `building ... target=nsis ... target=portable`.
4. Locate your output files:
   - `D:\my-projects\my-new-app\electron\dist-installer\Lymora-LAN-Setup-1.0.0.exe`
   - `D:\my-projects\my-new-app\electron\dist-installer\Lymora LAN 1.0.0.exe`

---

## 4. Backend Lifecycle & Questions Answered

### Can I turn off the local backend while running the app?
- **No**: Each PC runs its own local backend as a managed child process. This child process is what listens for incoming UDP announcements from other computers and accepts incoming TCP chat messages. Quitting the application automatically terminates the backend process tree completely.
- **"Appear Offline" (Stealth Mode)**: If you want to stop other PCs from discovering your computer while still keeping the app open and keeping active chats working, go to **Settings (Gear Icon) -> General** and toggle **"Appear Offline (Stealth Mode)"**. This stops UDP broadcasts on port 8888 without killing your messaging service.

### Single Instance Enforcement
- Electron uses `app.requestSingleInstanceLock()`. If you try to launch a second instance, the second launch focuses the existing window and exits immediately, preventing port collisions on ports 8085, 8888, and 8889.

---

## 5. Windows Firewall Configuration

For two computers to discover each other and exchange messages across a Wi-Fi network, Windows Firewall must allow inbound traffic on **UDP 8888** and **TCP 8889**.

### The NSIS Installer Custom Script
The installer automatically configures inbound firewall rules using `installer.nsh`.

### Manual Firewall Setup (Run once on each PC in PowerShell or CMD as Administrator)
If Windows Firewall blocks discovery or if you are running the portable version:

```cmd
netsh advfirewall firewall add rule name="Lymora LAN TCP Messaging" dir=in action=allow protocol=TCP localport=8889 profile=private,public remoteip=localsubnet
netsh advfirewall firewall add rule name="Lymora LAN UDP Discovery" dir=in action=allow protocol=UDP localport=8888 profile=private,public remoteip=localsubnet
```

### Why include `profile=private,public`?
- **Mobile Hotspot Trade-off**: When connecting PCs to a phone's Wi-Fi hotspot or guest Wi-Fi, Windows almost always marks the network adapter as **"Public"** by default. If firewall rules only allow `profile=private`, discovery will completely fail on hotspots.
- **Safety**: By specifying `remoteip=localsubnet`, Windows only accepts packets originating from devices physically on the same local subnet (e.g. `192.168.1.0/24`), protecting your computer from unauthorized external internet packets.

---

## 6. Two-PC Testing Checklist

Follow this checklist when testing between two computers on the same network:

1. **Setup on Both PCs**:
   - Copy `Lymora-LAN-Setup-1.0.0.exe` (or `Lymora LAN 1.0.0.exe`) to PC-1 and PC-2.
   - Run the application on both machines.
   - When the Windows Defender / Firewall prompt appears, click **"Allow access"** on both machines.
2. **Auto-Discovery (< 10 seconds)**:
   - Within 2 to 10 seconds, PC-1 will appear in the peer list on PC-2, and PC-2 will appear on PC-1.
   - Discovered peers appear in both the **All** and **Online** tabs.
   - **Own machine is never listed**: You will only see the other remote computer.
3. **Bi-directional Messaging**:
   - Click on the discovered peer to open the chat window.
   - Send a message from PC-1 -> PC-2. The message arrives instantly and shows a double checkmark (`DELIVERED`).
   - Reply from PC-2 -> PC-1.
4. **Offline Detection & Recovery**:
   - Close the app on PC-2.
   - Within ~30 seconds, PC-2 transitions to **Offline** status on PC-1.
   - Reopen the app on PC-2: discovery packets resume and PC-2 returns to **Online** within a few seconds.
5. **Manual Fallback**:
   - If UDP discovery is restricted by a router (client isolation), click **"+" (Add Device by IP)**, enter the other PC's LAN IP (e.g. `192.168.1.45`), and click Connect.

---

## 7. Troubleshooting "Blank Window" Issues

If the window opens blank or does not load the chat interface:

### 1. Check the Persistent Launch Log
The app writes an exhaustive log on every launch to:
```text
%APPDATA%\lymoralan-desktop\launch.log
```
Open it in Notepad:
```cmd
notepad %APPDATA%\lymoralan-desktop\launch.log
```
The log records:
- Resolved frontend path and whether `index.html` exists.
- Resolved backend `.exe` path and whether it exists.
- Backend spawn PID and environment.
- Pre-flight checks on ports 8085, 8888, 8889.
- Exact results of `/api/health` polling.

### 2. Open Developer Tools
Press **F12** or **Ctrl + Shift + I** in the window (enabled in packaged builds) to inspect console errors and network requests.

### 3. Check for Port Conflicts
If another application or an old background backend process is holding port 8085, 8888, or 8889:
```cmd
netstat -ano | findstr "8085 8888 8889"
```
To kill any lingering backend processes:
```cmd
taskkill /F /IM messenger-backend.exe
```

### 4. In-Window Error Page
The app includes a built-in error page that replaces blank screens with exact diagnostic information and next steps if files are missing or ports collide.
