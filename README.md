> Current security foundation: see [direct messaging and encryption](docs/security.md) and [verification results](docs/SECURITY_VERIFICATION.md). Select a nearby device and message directly; there is no device approval step. TLS encrypts messages/files, first connections save device keys automatically, and later connections check those saved keys. This does not independently verify a person's identity on first contact. Use a network you trust. Start the protected backend through Electron, which supplies its OS-protected device key over the private child channel. Bare `go run ./cmd/messenger` is intentionally refused. Existing root backend build/stage and desktop build commands remain available. The sole frontend is `frontend/`. Earlier structural checkpoints and layout illustrations below are historical; physical two-PC security verification remains outstanding.

# Lymora LAN Messenger — Build & Multi-Computer Testing Guide

A serverless, private, peer-to-peer (P2P) desktop and web local area network (LAN) messenger featuring a modern glassmorphic interface with real-time bi-directional messaging, live typing status, and high-speed direct TCP file sharing. Operates entirely across your local Wi-Fi, Ethernet, or mobile hotspot network with **zero cloud servers, zero third-party tracking, and zero internet connection required**.

---

## 1. Project Directory Structure Comparison

Below is the complete comparison between the **Workspace / Repository** folder structure and your **Local Windows Computer** folder structure.

### Detailed Directory Tree

```text
====================================================================================
WORKSPACE / REPO STRUCTURE                YOUR LOCAL PC (e.g. D:\my-projects\my-new-app)
====================================================================================
/                                         D:\my-projects\my-new-app\
├── backend-go/                           ├── backend-go\
│   ├── main.go                           │   ├── main.go
│   ├── go.mod                            │   ├── go.mod
│   └── messenger-backend.exe             │   └── messenger-backend.exe (compiled)
├── electron/                             ├── electron\
│   ├── main.ts / main.js                 │   ├── main.ts / dist\main.js
│   ├── preload.ts / preload.js           │   ├── preload.ts / dist\preload.js
│   ├── build/installer.nsh               │   ├── build\installer.nsh (firewall rules)
│   ├── resources/backend/                │   ├── resources\backend\
│   │   └── messenger-backend.exe         │   │   └── messenger-backend.exe (staged)
│   ├── scripts/verify-packaging.cjs      │   ├── scripts\verify-packaging.cjs
│   ├── package.json                      │   ├── package.json
│   └── dist-installer/                   │   └── dist-installer\  <-- BUILT .EXE IS HERE!
│       ├── Lymora LAN-Setup-<version>-build.<number>-x64.exe    │       ├── Lymora LAN-Setup-<version>-build.<number>-x64.exe
│       └── Lymora LAN 1.0.0.exe          │       └── Lymora LAN 1.0.0.exe
├── frontend/                             ├── frontend\
│   ├── src/                              │   ├── src\
│   │   ├── App.tsx                       │   │   ├── App.tsx
│   │   ├── ChatPage.tsx                  │   │   ├── ChatPage.tsx
│   │   ├── index.css                     │   │   ├── index.css
│   │   └── services/                     │   │   └── services\
│   ├── dist/                             │   ├── dist\  <-- Vite build output
│   │   ├── index.html                    │   │   ├── index.html
│   │   └── assets/                       │   │   └── assets\
│   ├── package.json                      │   ├── package.json
│   └── vite.config.ts                    │   └── vite.config.ts
├── src/                                  ├── src\
│   ├── App.tsx                           │   ├── App.tsx
│   ├── ChatPage.tsx                      │   ├── ChatPage.tsx
│   ├── index.css                         │   ├── index.css
│   └── services/                         │   └── services\
├── scripts/                              ├── scripts\
│   ├── package-backend.sh                │   ├── package-backend.sh
│   └── verify-two-instances.sh           │   └── verify-two-instances.sh
├── build-exe.bat                         ├── build-exe.bat  <-- 1-CLICK BUILD SCRIPT!
├── package.json                          ├── package.json
├── tsconfig.json                         ├── tsconfig.json
├── vite.config.ts                        ├── vite.config.ts
└── README.md                             └── README.md
```

### Folder Explanations

| Folder / File | What It Does | Why It Is Needed |
|---|---|---|
| `backend-go\` | Native Go P2P engine source code | Listens on UDP 8888 for peer discovery, TCP 8889 for direct messaging, and serves HTTP 8085 localhost REST/WebSocket bridge. |
| `frontend\` | Frontend production build folder | Contains the React 19 + Tailwind CSS single page app that compiles into `frontend\dist\index.html` with relative assets (`./assets`). |
| `electron\` | Desktop packaging wrapper | Packages the web frontend and Go backend executable into Windows `.exe` installers using `electron-builder`. |
| `src\` | Root source code | Kept synchronized with `frontend\src\` for web preview and local development. |
| `scripts\` | Verification and build utilities | Contains test scripts for multi-instance verification and packaging validation. |
| `build-exe.bat` | Windows Batch Build Script | **The primary 1-click builder**: Compiles, verifies, and archives a uniquely numbered Windows installer without deleting earlier builds. |
| `package.json` | Master project manifest | Defines dependencies, build commands, and scripts. |

---

## 2. Dedicated Port Architecture

```text
┌────────────────────────────────────────────────────────────────────────┐
│                      LOCAL NETWORK (Wi-Fi / Ethernet / Hotspot)        │
│                                                                        │
│   ┌───────────────────────────┐            ┌─────────────────────────┐ │
│   │    Computer 1 (PC-1)      │            │    Computer 2 (PC-2)    │ │
│   │                           │            │                         │ │
│   │ ┌───────────────────────┐ │ UDP:8888   │ ┌─────────────────────┐ │ │
│   │ │ Glassmorphic Frontend │ │◄──────────►│ │ Glassmorphic Frontend│ │ │
│   │ │  (React 19 + Vite)    │ │ Discovery  │ │  (React 19 + Vite)   │ │ │
│   │ └──────────┬────────────┘ │            │ └──────────┬──────────┘ │ │
│   │            │ Localhost    │            │            │ Localhost  │ │
│   │            │ HTTP:8085    │            │            │ HTTP:8085  │ │
│   │ ┌──────────▼────────────┐ │ TCP:8889   │ ┌──────────▼──────────┐ │ │
│   │ │ Native Go Backend     │ │◄──────────►│ │ Native Go Backend   │ │ │
│   │ │ (messenger-backend)   │ │ Direct TCP │ │ (messenger-backend) │ │ │
│   │ └───────────────────────┘ │ Messaging  │ └─────────────────────┘ │ │
│   └───────────────────────────┘            └─────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

| Port | Protocol | Purpose | Scope |
|---|---|---|---|
| **8085** | HTTP / WebSocket | Internal UI <-> Backend bridge (`/api/*`, `/ws-messenger`) | Localhost (`127.0.0.1`) only |
| **8888** | UDP | Peer Discovery & Subnet Sweeper | Bound to `0.0.0.0`, LAN Broadcast & /24 sweep |
| **8889** | TCP | Direct Peer-to-Peer messaging, attachments, read receipts | Bound to `0.0.0.0`, Inbound/Outbound LAN sockets |

---

## 3. Prerequisites on Your Windows PC

Make sure you have installed on your development machine:

1. **Node.js (v18 or higher)**:
   - Check in CMD: `node -v` and `npm -v`
   - Download from: [https://nodejs.org](https://nodejs.org)
2. **Go (v1.20 or higher)**:
   - Check in CMD: `go version`
   - Download from: [https://golang.org/dl/](https://golang.org/dl/)

---

## 4. How to Create the `.exe` File

Run `build-exe.bat` or `npm run build:desktop` from the project root. The workflow installs locked dependencies, compiles and verifies the app, and archives a numbered Windows NSIS installer. Previous builds are preserved.

Example output:

```text
electron/dist-installer/development/1.0.0/build-001/
  Lymora LAN-Setup-1.0.0-build.001-x64.exe
  win-unpacked/
  build-info.json
  SHA256SUMS.txt
```

The public version stays unchanged during development builds. For an explicit release, use `npm run release -- patch --notes-file release-notes.md` (or `minor` / `major`). Only successful releases update package versions and `CHANGELOG.md`.

See [Build and release guide](docs/BUILD_AND_RELEASE.md) for every command, version/build semantics, failure recovery, platform targets, signing, and upgrade checks. Do not delete the installer archive to start a new build.

---

## 5. How to Run and Test on Another Computer

Follow this exact checklist to verify two-way communication between two physical PCs:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        TWO-COMPUTER TEST CHECKLIST                     │
│                                                                        │
│  [Step 1] Copy .exe to Computer 2 via USB / Network Share             │
│  [Step 2] Connect both computers to the SAME Wi-Fi or Hotspot          │
│  [Step 3] Run Lymora LAN on Computer 1 & Computer 2                    │
│  [Step 4] Allow Windows Defender Firewall on both machines             │
│  [Step 5] Verify both PCs appear in the Peer List within 5-10 seconds  │
│  [Step 6] Send message from PC-1 -> arrives on PC-2                    │
│  [Step 7] Reply from PC-2 -> arrives on PC-1                           │
│  [Step 8] Test live typing indicator ("typing..." shows on other PC)   │
│  [Step 9] Send attachment file (direct P2P TCP transfer)               │
│  [Step 10] Close app on PC-2 -> switches to OFFLINE on PC-1           │
│  [Step 11] Reopen app on PC-2 -> automatically switches back ONLINE    │
└────────────────────────────────────────────────────────────────────────┘
```

### Detailed Walkthrough

#### Step 1: Copy the Executable to the Second Computer
1. Plug a USB flash drive into your build PC.
2. Copy the numbered Setup installer from its `electron/dist-installer/development/<version>/build-<number>/` folder to the USB drive.
3. Plug the USB drive into **Computer 2 (PC-2)** and copy the file onto the Desktop or Downloads folder.

#### Step 2: Connect Both Computers to the Same Network
- Both **Computer 1** and **Computer 2** must be connected to the **SAME Wi-Fi router, Ethernet switch, or Mobile Phone Hotspot**.
- *Tip: A smartphone mobile hotspot works great for isolated testing without corporate firewall restrictions!*

#### Step 3: Run the App on Both Computers
- On **PC-1**: Run `Lymora LAN`.
- On **PC-2**: Run `Lymora LAN`.

#### Step 4: Windows Firewall Permission (Crucial!)
When launching the app for the first time, Windows Defender Firewall will prompt:
> *"Windows Defender Firewall has blocked some features of this app"*

1. Check **BOTH** checkboxes:
   - [x] **Private networks** (home or work)
   - [x] **Public networks** (airports, coffee shops, or mobile hotspots)
2. Click **"Allow access"**.
3. *Optional*: If you want to add the firewall rules manually in CMD as Administrator:
   ```cmd
   netsh advfirewall firewall add rule name="Lymora LAN TCP" dir=in action=allow protocol=TCP localport=8889 profile=private,public remoteip=localsubnet
   netsh advfirewall firewall add rule name="Lymora LAN UDP" dir=in action=allow protocol=UDP localport=8888 profile=private,public remoteip=localsubnet
   ```

#### Step 5: Verify Automatic Peer Discovery
- Within **5 to 10 seconds**:
  - **PC-1 will automatically appear on PC-2's screen** in both the **"All"** and **"Online"** tabs.
  - **PC-2 will automatically appear on PC-1's screen** in both the **"All"** and **"Online"** tabs.
  - Notice: Your own machine is never listed in your peer list (PC-1 only sees PC-2, and PC-2 only sees PC-1).

#### Step 6: Test Bi-Directional Messaging & Typing Indicator
1. On **PC-1**: Click on **PC-2** in the left sidebar to open the glassmorphic chat room.
2. Type `"Hello from PC-1!"` and hit **Enter**.
   - On PC-1: The message bubble appears with a green checkmark (`DELIVERED`).
   - On PC-2: The message appears instantly in real-time.
3. On **PC-2**: Type a reply `"Received loud and clear on PC-2!"` and press **Enter**.
   - The reply instantly appears on PC-1.
4. While typing, start typing letters on either keyboard:
   - Notice the animated **"typing..."** status indicator appears in real-time on the other machine.

#### Step 7: Test High-Speed LAN File Sharing
1. In the chat view, click the **Paperclip (Attachment)** button.
2. Select any file (image, document, PDF, or video).
3. The file streams directly over peer-to-peer TCP between the two computers at local network speed with zero cloud upload.

#### Step 8: Test Offline Status & Reconnection
1. **Close the app on PC-2**.
2. Within ~20–30 seconds, watch PC-1:
   - PC-2's status indicator changes to **OFFLINE**.
3. **Re-open the app on PC-2**:
   - Within 3–5 seconds, UDP discovery packets resume and PC-2 automatically switches back to **ONLINE** on PC-1.

#### Step 9: Manual Connection via "Add Device by IP"
If your router has **AP Isolation / Client Isolation** enabled (which blocks broadcast UDP packets):
1. In Lymora LAN, look at the top header to see your own LAN IP (or check via `ipconfig` in CMD, e.g., `192.168.1.45`).
2. On the other PC, click the **"Add IP"** button at the top of the sidebar.
3. Enter the other PC's IP address (e.g. `192.168.1.45`) and click **"Connect & Chat"**.
4. Both devices connect immediately over TCP!

---

## 6. Troubleshooting & Diagnostics

### 1. View Detailed Launch Logs
If the app ever displays an error or behaves unexpectedly, inspect the persistent launch log created on your PC:
```text
%APPDATA%\lymoralan-desktop\launch.log
```
To view it in CMD:
```cmd
notepad %APPDATA%\lymoralan-desktop\launch.log
```
The log records:
- Resolved frontend path and file verification (`index.html` exists).
- Resolved Go backend executable path and file verification.
- Backend spawn status and process PID.
- Local HTTP port (`8085`) binding status.
- Backend health check (`/api/health`) response.

### 2. Open Developer Tools in the Packaged App
You can open Chrome DevTools at any time inside the packaged `.exe`:
- Press **F12** or **Ctrl + Shift + I**.
- Inspect console logs, network requests, and WebSocket frames.

### 3. Check Port Conflicts
If another application or previous instance is using a port:
```cmd
netstat -ano | findstr "8085 8888 8889"
```
To forcefully terminate any orphaned backend instances:
```cmd
taskkill /F /IM messenger-backend.exe
```

### 4. Built-In Diagnostics Tab
Click the **"Diagnostics"** tab in the app's top navigation bar to see real-time statistics:
- **Backend Bridge Status**: Connected to `http://127.0.0.1:8085`.
- **Local Network Interface**: Active LAN IP address and subnet mask.
- **UDP Discovery Engine**: Status of UDP port 8888, packets sent/received.
- **TCP Messaging Engine**: Status of TCP port 8889 listening for direct messages.
- **Discovered Peers**: List of currently detected network nodes and their last heartbeat timestamp.

### 5. Detailed Network & Wireshark Debugging Guide
For an in-depth breakdown of AP Isolation, Wireshark filters, PowerShell network tests, and packet capture recipes, see:
- [`NETWORK_DEBUGGING.md`](./NETWORK_DEBUGGING.md)

---

## 7. Privacy & Security Architecture

- **100% Serverless**: No cloud servers, AWS, Firebase, or external relays.
- **Local Network Only**: UDP packets are restricted to your local subnet (`remoteip=localsubnet`).
- **Encrypted Local Storage**: Identity and chat histories reside only on your local machine.
- **Stealth Mode ("Appear Offline")**: Toggle in Settings to stop broadcasting UDP packets while keeping existing direct chats active.
