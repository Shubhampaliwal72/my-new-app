# LAN Messenger — Developer & Operations Guide

## 1. Architecture Overview
LAN Messenger is a hybrid local-first peer-to-peer desktop messaging application designed to operate seamlessly across ad-hoc local Wi-Fi, Ethernet, and mobile hotspots without external internet connectivity.

```
+-------------------------------------------------------------+
|                 Electron Desktop Application                |
|  - Main Process: Child process management, port checks,     |
|    single instance lock, taskkill cleanup, CSP headers      |
|  - Renderer Process: React 18 / Tailwind UI                 |
+------------------------------+------------------------------+
                               |
            HTTP/REST + STOMP WebSocket (port 8080)
                               |
+------------------------------v------------------------------+
|                 Spring Boot 3.3 Backend                     |
|  - REST API & CORS: Dynamic origin reflection on port 8080  |
|  - STOMP Broker: /ws-messenger & /topic/peers               |
|  - UDP Discovery Engine: Port 8888 (255.255.255.255)        |
|  - TCP Messaging Engine: Port 8889 (Direct P2P socket)      |
|  - Active Routing & Interface Detection: 10s auto-refresh   |
+-------------------------------------------------------------+
```

---

## 2. Port Allocations & Network Topology

| Port | Protocol | Purpose | Direction |
|---|---|---|---|
| **8080** | HTTP / WS | Spring Boot REST API & STOMP WebSocket | Localhost / LAN |
| **8888** | UDP | Peer Discovery (255.255.255.255 presence packets) | LAN Broadcast |
| **8889** | TCP | Direct Peer-to-Peer Encrypted Message Exchange | Inbound / Outbound |
| **3000** | HTTP | Next.js Frontend Development Server | Localhost / LAN |

---

## 3. How to Start the Application

### Option A: Complete Desktop App (Recommended)
1. **Build the Backend JAR:**
   ```bash
   cd backend
   mvn clean package -DskipTests
   ```
2. **Build the Frontend:**
   ```bash
   cd ../frontend
   npm install
   npm run build
   ```
3. **Launch Electron:**
   ```bash
   cd ../electron
   npm install
   npm run dev
   ```
   *Electron will automatically check if backend is already running on port 8080, reuse it if healthy, or spawn the JAR with single-instance lock and port conflict detection.*

### Option B: Independent Service Development (Fast Refresh)
1. **Terminal 1 — Spring Boot Backend:**
   ```bash
   # Terminate any lingering Java processes on Windows:
   taskkill //F //IM java.exe 2>$null || true

   cd backend
   mvn spring-boot:run
   ```
2. **Terminal 2 — Frontend UI (Web / Browser / Mobile Testing):**
   ```bash
   cd frontend
   npm run dev
   ```
   *Open `http://localhost:3000` or your LAN IP `http://<YOUR_LAN_IP>:3000`.*

---

## 4. Common Troubleshooting & Diagnostics

### Orphaned Java Process / Port In Use (8080 / 8889)
If a previous backend process was not cleanly closed:
- **Windows (PowerShell or Git Bash):**
  ```bash
  taskkill //F //IM java.exe
  ```
- **macOS / Linux:**
  ```bash
  killall -9 java || lsof -ti:8080,8889 | xargs kill -9
  ```

### Self-Peer Deduplication
The backend automatically resolves all local machine IPv4 addresses, loopback addresses (`127.0.0.1`, `localhost`, `0.0.0.0`), active routing IP, and manual IP overrides. Any peer broadcast or manual entry matching this station's own IP and TCP port `8889` is permanently filtered out of `/api/peers/all` and `/topic/peers`.
