# LAN Messenger (Lymora LAN) — Complete Project Guide & Run Instructions

A serverless, private, peer-to-peer (P2P) desktop and web local area network (LAN) messenger inspired by WhatsApp Web/Desktop. Operates entirely across your local Wi-Fi or Ethernet network with **zero cloud servers, zero third-party dependencies, and zero internet connection required**.

---

## 1. About the Project

### High-Level Architecture
```
┌────────────────────────────────────────────────────────────────────────┐
│                          LOCAL NETWORK (WLAN / LAN)                    │
│                                                                        │
│   ┌───────────────────────────┐            ┌─────────────────────────┐ │
│   │   Computer 1 (PC-1)       │            │   Computer 2 (PC-2)     │ │
│   │                           │            │                         │ │
│   │ ┌───────────────────────┐ │ UDP:8888   │ ┌─────────────────────┐ │ │
│   │ │  Next.js / Vite SPA   │ │◄──────────►│ │ Next.js / Vite SPA  │ │ │
│   │ │   React 19 Frontend   │ │ Discovery  │ │  React 19 Frontend  │ │ │
│   │ └──────────┬────────────┘ │            │ └──────────┬──────────┘ │ │
│   │            │ WS / REST    │            │            │ WS / REST  │ │
│   │ ┌──────────▼────────────┐ │ TCP:8889   │ ┌──────────▼──────────┐ │ │
│   │ │ Native Go Backend     │ │◄──────────►│ │ Native Go Backend   │ │ │
│   │ │ (messenger-backend)   │ │ Messages & │ │(messenger-backend)  │ │ │
│   │ └───────────────────────┘ │ Files      │ └─────────────────────┘ │ │
│   └───────────────────────────┘            └─────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

LAN Messenger consists of three tightly integrated components:

1. **Native Go Engine (`backend-go`)**:
   - Ultra-fast, low-footprint daemon (< 7MB binary, < 15MB RAM, instant startup).
   - **UDP Discovery Service (Port 8888)**: Broadcasts presence announcements and sweeps the local `/24` subnet every 10 seconds for zero-configuration auto-discovery.
   - **TCP Messaging Service (Port 8889)**: Non-blocking P2P socket communication for real-time 1-to-1 chats, read receipts, and binary file transfers.
   - **Internal REST & WebSocket Hub (Port 8080 / 8085)**: Serves `/api/peers`, `/api/messages`, `/api/network/refresh`, and WebSocket `/ws-messenger` for real-time status and typing updates.
   - **Local Persistence**: Stores contacts and conversation history offline in `backend-go/data/messengerdb.json`.

2. **Frontend UI (`src/`)**:
   - Single unified codebase built with **React 19**, **Tailwind CSS**, and **Lucide Icons**.
   - WhatsApp-style responsive interface featuring Dark/Light themes, searchable chat list, favorites, and unread badges.
   - **Real-Time Typing Status Indicator**: Live animated bouncing dots in the chat header with 2-second debounce.
   - **Automated Peer Reconnection Utility**: Integrated in `useNetworkInterface` hook; periodically checks and re-pings peers transitioning to `OFFLINE` status.
   - **Network Topology & Diagnostics Tab**: Real-time interface binding, IP detection, and manual station IP override.

3. **Desktop Packaging (`electron/`)**:
   - Cross-platform Electron runtime bundling the native Go binary and Vite production build into a standalone desktop application with Windows installer (`.exe`).

---

## 2. Directory Structure

```text
lan-messenger/
├── README.md                      # Primary global project documentation (this file)
├── build-exe.bat                  # 1-click Windows installer build script
├── metadata.json                  # AI Studio applet configuration & capabilities
├── package.json                   # Root orchestrator script aggregator
│
├── frontend/                      # Frontend Application (React 19 + Vite)
│   ├── index.html                 # Web HTML entry point
│   ├── package.json               # Frontend dependencies & scripts
│   ├── vite.config.ts             # Vite bundler, proxy to port 8085
│   ├── tsconfig.json              # Frontend TypeScript configuration
│   └── src/                       # Frontend Source Code
│       ├── App.tsx                # Root application entry with ErrorBoundary
│       ├── ChatPage.tsx           # Main WhatsApp-inspired chat workspace
│       ├── main.tsx               # DOM mount point
│       ├── index.css              # Global Tailwind CSS styles
│       ├── components/            # IdentityCard, Avatar, and UI components
│       ├── config/env.ts          # Centralized network environment & port resolution
│       ├── services/              # REST & WebSocket socket/API services
│       ├── types/                 # TypeScript interfaces (Peer, Message, NetworkAdapter)
│       ├── utils/                 # useNetworkInterface hook & auto-reconnection daemon
│       └── context/               # Theme and preferences context
│
├── backend-go/                    # Native Go Backend Engine
│   ├── main.go                    # UDP discovery, TCP messaging, REST API, WebSocket hub
│   ├── go.mod                     # Go module definitions
│   ├── messenger-backend          # Compiled Linux native binary
│   ├── messenger-backend.exe      # Compiled Windows 64-bit native binary
│   └── data/                      # Local JSON storage (messengerdb.json)
│
├── electron/                      # Desktop Electron Application
│   ├── src/
│   │   ├── main.ts                # Main process (manages backend lifecycle & IPC)
│   │   └── preload.ts             # Secure IPC bridge (electronAPI)
│   ├── resources/backend/         # Staged Go binaries for installer bundling
│   └── package.json               # Electron runtime & packaging configuration
│
└── scripts/                       # Packaging Automation Scripts
    ├── package-backend.bat        # Windows compilation & staging script
    └── package-backend.sh         # Linux / macOS compilation & staging script
```

---

## 3. Prerequisites

To run LAN Messenger locally, ensure you have the following installed on your system:

| Tool | Minimum Version | Check Command | Download Link |
| :--- | :--- | :--- | :--- |
| **Node.js** | v18.x or v20.x+ | `node -v` | [nodejs.org](https://nodejs.org/) |
| **npm** | v9.x or v10.x+ | `npm -v` | Included with Node.js |
| **Go (Golang)** | v1.20+ or v1.22+ | `go version` | [go.dev](https://go.dev/dl/) |
| **Git** | Any recent version | `git --version` | [git-scm.com](https://git-scm.com/) |

---

## 4. How to Run on Your Local Machine

The project is divided into three distinct modules: `frontend/`, `backend-go/`, and `electron/`.

### Method 1: Web Development Mode (Frontend + Go Backend)

Run the Go backend in one terminal and the web frontend in another:

#### Terminal 1 — Start the Go Backend (`backend-go` folder):
```bash
cd backend-go
go run main.go
```
*The Go backend binds UDP discovery on port `8888`, TCP messaging on port `8889`, and launches the REST/WebSocket API on port `8085` (or `8080`).*

#### Terminal 2 — Start the Frontend (`frontend` folder):
```bash
cd frontend
npm install
npm run dev
```
- Open your browser and navigate to: **`http://localhost:3000`**
- The web app automatically communicates with the Go backend via the built-in Vite proxy.

---

### Method 2: Native Desktop Electron App (Full Desktop Window)

Run LAN Messenger as a native desktop application with window frame and tray:

#### Step 1: Ensure the Go backend executable is compiled or present:
```bash
cd backend-go
go build -o messenger-backend.exe main.go
```
*(If you do not have Go installed, the pre-compiled `messenger-backend.exe` is already provided in the folder).*

#### Step 2: Launch the Electron App (`electron` folder):
```bash
cd electron
npm install
npm run dev
```
*Electron will automatically start `messenger-backend`, verify `/api/health`, and launch the desktop messenger window.*

---

### Method 3: Standalone Production Web Build

To build and preview the optimized production web bundle:
```bash
cd frontend
npm install
npm run build
npm run preview
```
- Compiles the React frontend into `frontend/dist/` using Vite.
- Preview accessible at: **`http://localhost:3000`**.

---

## 5. How to Build the `.exe` File & Run on Two PCs (Step-by-Step)

Here is the exact guide to build the standalone Windows `.exe` installer, transfer it to both computers, and test live real-time peer-to-peer chatting over your local Wi-Fi or Ethernet.

### Option A: The 1-Click Automatic Builder (From Project Root)

Simply double-click or run `build-exe.bat` from your project root:
```cmd
build-exe.bat
```
*This automatically checks Node.js, installs frontend packages, compiles the Vite UI, verifies/compiles the Go backend, stages the binaries, installs Electron packages, and builds the Windows `.exe` installer!*

---

### Option B: Folder-by-Folder Manual Commands

If you prefer building each folder manually:

#### Step 1: In the `frontend` folder
```cmd
cd frontend
npm install
npm run build
```
*(Installs frontend dependencies and compiles the React 19 UI into `frontend/dist`).*

#### Step 2: In the `backend-go` folder
```cmd
cd ..\backend-go
go build -o messenger-backend.exe main.go
```
*(Compiles the native Windows Go binary. If you don't have the Go compiler, skip this step—the precompiled `messenger-backend.exe` is already present).*

#### Step 3: In the `electron` folder
```cmd
cd ..\electron
npm install
npm run dist:win
```
*(Installs Electron packaging tools and builds the `.exe` installer).*

---

#### Output File Location:
Once the build completes, find your installer and portable executable in:
```text
electron\dist-installer\
├── Lymora-LAN-Setup-1.0.0.exe   <-- Windows NSIS Setup Installer
└── Lymora LAN 1.0.0.exe         <-- Standalone Portable Executable (No install needed)
```

---

### Part B: Installing & Running on Both Machines (PC-1 and PC-2)

#### Step 1: Copy the `.exe` to Both Computers
- Copy `Lymora-LAN-Setup-1.0.0.exe` (or the portable `Lymora LAN 1.0.0.exe`) using a **USB Flash Drive**, local shared network folder, or file transfer tool.
- Paste the file onto **PC-1** and **PC-2**.

#### Step 2: Make Sure Both Computers are on the Same Network
- Connect both PC-1 and PC-2 to the **same Wi-Fi router** or the **same Ethernet switch/cable** (or a smartphone's Wi-Fi hotspot).

#### Step 3: Launch the Application on Both Computers
- Double-click `Lymora-LAN-Setup-1.0.0.exe` to install, or double-click `Lymora LAN 1.0.0.exe` to run immediately.
- **IMPORTANT — Windows Firewall Prompt**:
  When Windows Security Alert prompts: *"Windows Defender Firewall has blocked some features of this app"*:
  1. Check **both** checkboxes:
     - `Private networks, such as my home or work network`
     - `Public networks, such as those in airports, coffee shops`
  2. Click **Allow access**.
  *(If you missed the prompt, run the PowerShell command shown in Step 4 below on both PCs).*

#### Step 4: (Recommended) Allow Firewall Ports via PowerShell
If your company or Windows Defender restricts P2P ports, open PowerShell as Administrator on **both** PCs and run:
```powershell
New-NetFirewallRule -DisplayName "LAN-Messenger-UDP-8888" -Direction Inbound -Protocol UDP -LocalPort 8888 -Action Allow
New-NetFirewallRule -DisplayName "LAN-Messenger-TCP-8889" -Direction Inbound -Protocol TCP -LocalPort 8889 -Action Allow
```

---

### Part C: Testing Real-Time Chatting Between Both PCs

1. **Auto-Discovery (Zero Config)**:
   - Within 5 to 10 seconds of opening the app on both computers, the background UDP discovery engine (Port 8888) sweeps the local subnet.
   - On **PC-1**, you will see **PC-2**'s computer name (e.g. `LAPTOP-OFFICE` or `PC-2`) appear automatically in the sidebar with an emerald green **`ONLINE`** indicator.
   - On **PC-2**, you will see **PC-1**'s name appear automatically with an **`ONLINE`** indicator.

2. **Instant Manual Link (Fallback if router blocks UDP broadcast)**:
   - If your Wi-Fi router has "AP/Client Isolation" enabled, simply:
     1. Note the IP address displayed in the bottom-left corner of PC-2 (e.g. `192.168.1.85`).
     2. On PC-1, click the **`+` (Add Device)** button in the sidebar.
     3. Type `192.168.1.85` and port `8889`, then click **Connect Station**.
     4. PC-1 and PC-2 link together immediately.

3. **Start Chatting**:
   - On **PC-1**, click on **PC-2** in the left sidebar to open the chat window.
   - Type a message in the input box and press **Enter** (or click the Send button).
   - The message is transmitted directly peer-to-peer over raw TCP port `8889` in under 15 milliseconds.
   - PC-2 receives the message instantly with a notification sound and unread badge.
   - Reply from **PC-2** to **PC-1** and verify seamless two-way instant messaging!

4. **Verify Live Typing Status**:
   - Start typing in the message box on PC-1 (do not send yet).
   - Look at the chat header on PC-2: you will see the animated green **`typing...`** indicator with 3 bouncing dots in real-time.
   - Stop typing for 2 seconds: the indicator automatically clears on PC-2 via the 2-second debounce timer.

5. **Test Peer-to-Peer File Transfer**:
   - Click the paperclip attachment icon in the chat header.
   - Select an image, PDF, or document from your PC and click send.
   - The file transfers directly between the two computers with 0% cloud bandwidth used.

6. **Test Offline Auto-Reconnection**:
   - Close the app on PC-2. Within a few seconds, PC-1 marks PC-2 as `OFFLINE`.
   - Re-open the app on PC-2. The automated reconnection utility in `useNetworkInterface` re-pings PC-2 and automatically restores the green `ONLINE` status.

---

## 6. How to Test the Application Step-by-Step

### Test 1: Single-Machine Testing (Loopback / Multi-Tab)

You can verify all application features on a single computer:

1. **Start the Go backend and frontend** using Method 1 above.
2. Open **Tab A** at `http://localhost:3000`.
3. In Tab A, you will see your own station identified (e.g. `DESKTOP-LAN` or your machine name).
4. Click on **`My Device (You)`** in the chat list:
   - Type a message and hit **Enter**.
   - Verify that messages appear instantly in the chat stream with delivered status.
5. **Testing the Typing Status Indicator**:
   - Open **Tab B** in an incognito window or separate browser tab at `http://localhost:3000`.
   - In Tab A, type in the message textarea.
   - Observe Tab B: the chat header dynamically shows the animated emerald green **`typing...`** indicator with 3 bouncing dots.
   - Stop typing for 2 seconds: observe the indicator auto-clearing via the 2-second debounce timer.
   - Clear the textarea completely: verify that the typing indicator clears immediately.
6. **Testing the Automated Reconnection Utility**:
   - Navigate to the **Diagnostics** tab (left navigation icon).
   - Locate the **Automated Peer Reconnection Utility** card.
   - Verify that the background daemon is active (`Active (8s loop)`).
   - Click **Re-ping Offline Peers** to manually trigger an immediate re-ping sweep across all offline records.

---

### Test 2: Two-Machine Physical Network Testing (PC-1 and PC-2)

1. **Firewall Settings**:
   Run these PowerShell commands as Administrator on **both** PCs to allow local UDP and TCP communication:
   ```powershell
   New-NetFirewallRule -DisplayName "LAN-Messenger-UDP-8888" -Direction Inbound -Protocol UDP -LocalPort 8888 -Action Allow
   New-NetFirewallRule -DisplayName "LAN-Messenger-TCP-8889" -Direction Inbound -Protocol TCP -LocalPort 8889 -Action Allow
   ```
2. **Start on PC-1 and PC-2**:
   Launch the app on both computers. Within 5–10 seconds, both computers discover each other via port 8888 and show an emerald green **`ONLINE`** badge.
3. **Send Messages & Test Typing**:
   Click on the peer to start chatting in real time. Typing emits live animated status indicators with a 2-second auto-clear debounce.

---

## 7. Complete Commands Reference by Folder

| Folder | Command | Description |
| :--- | :--- | :--- |
| **`frontend/`** | `npm install` | Installs React 19, Vite, and frontend libraries |
| **`frontend/`** | `npm run dev` | Runs the web interface in development mode (port 3000) |
| **`frontend/`** | `npm run build` | Compiles frontend production bundle into `frontend/dist` |
| **`backend-go/`**| `go run main.go` | Starts the Go P2P engine directly |
| **`backend-go/`**| `go build -o messenger-backend.exe main.go` | Compiles native Windows Go binary |
| **`electron/`**  | `npm install` | Installs Electron and `electron-builder` |
| **`electron/`**  | `npm run dev` | Runs the desktop Electron app in development mode |
| **`electron/`**  | `npm run dist:win` | Builds Windows Setup installer (`.exe`) |
| **Root (`/`)**   | `build-exe.bat` | **1-Click automated script** to build the entire Windows installer |
| **Root (`/`)**   | `npm run dev` | Starts Vite dev server from root |
| **Root (`/`)**   | `npm run dist:win`| Runs the full multi-module build pipeline |

---

## 8. Network Ports & Protocols

| Port | Protocol | Purpose | Traffic Flow |
| :--- | :--- | :--- | :--- |
| **8888** | **UDP** | LAN Discovery & Subnet Sweeps | Unicast & Broadcast (`255.255.255.255`) |
| **8889** | **TCP** | Direct 1-to-1 Messages, Typing & File Transfers | Peer-to-Peer Socket Stream |
| **8080 / 8085** | **HTTP** | Local REST API (`/api/peers`, `/api/health`, `/api/messages`) | Localhost Daemon Control |
| **8085** | **WebSocket** | `/ws-messenger` STOMP & Event Hub | Localhost Real-Time Client Push |
| **3000** | **HTTP** | Vite / Next.js Web Application Preview | Browser UI Server |

---

## 9. Troubleshooting & Common Questions

### Q1: The web preview shows "Cannot reach backend on port 8080"?
- **Cause**: Port 8080 may already be bound by another service on your system, or the Go daemon has not started yet.
- **Solution**: The Go backend automatically falls back to port `8085`. Start the backend with:
  ```bash
  cd backend-go && go run main.go
  ```
  Vite's proxy is configured to route `/api` and `/ws-messenger` directly to port `8085`.

### Q2: Two computers on the same Wi-Fi cannot see each other?
1. **Firewall Blocking**: Run the PowerShell firewall commands listed in Section 6 on both machines.
2. **Wi-Fi AP Isolation**: Some public or office Wi-Fi networks enable "Client Isolation" or "AP Isolation", which blocks communication between devices. If this occurs:
   - Connect both computers to a mobile hotspot or home Wi-Fi network.
   - Alternatively, connect both computers using an Ethernet cable.
3. **Manual Link**: Use the **`+` (Add Device)** button and input the other machine's local IP address (`192.168.x.x`) directly.

### Q3: How do I verify the backend is running and healthy using curl?
Run any of the following commands from your terminal:
```bash
# Health check:
curl -s http://127.0.0.1:8085/api/health

# List all discovered peers:
curl -s http://127.0.0.1:8085/api/peers/all

# Ping a peer directly:
curl -s -X POST -H "Content-Type: application/json" -d '{"ipAddress":"127.0.0.1","tcpPort":8889}' http://127.0.0.1:8085/api/peers/ping
```

### Q4: How do I change my station's display name?
- Open the messenger interface.
- Click the **Settings** gear icon in the left navigation bar.
- Enter your desired display name and click save. The change will immediately broadcast across the network via UDP presence announcements.
