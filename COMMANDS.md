# LAN Messenger — Commands & Developer Workflow Guide

## 1. Architecture Overview & Engine Transition

LAN Messenger now features a native **Go (Golang)** peer-to-peer backend engine (`backend-go`), replacing Spring Boot:
- **Instant startup (< 5ms)** without JVM warmup or Java runtime dependencies.
- **Ultra-lightweight binary (~7MB)** compared to bulky JRE distributions.
- **Fail-fast non-blocking TCP messaging** with strict 3000ms connect timeouts and background goroutines to prevent UI freezes.
- **Two-way UDP peer discovery** with periodic broadcast and `/24` subnet sweeping that reliably penetrates Wi-Fi <-> Ethernet router bridges and client isolation.

---

## 2. Port Allocations & Network Topology

| Port | Protocol | Purpose | Direction | Default |
|---|---|---|---|---|
| **8080** | HTTP / WS | Go REST API & WebSocket STOMP Hub | Localhost / LAN | `HTTP_PORT` |
| **8888** | UDP | Peer Discovery (255.255.255.255 presence packets & /24 sweep) | LAN Broadcast & Unicast | `DISCOVERY_PORT` |
| **8889** | TCP | Direct Peer-to-Peer Message & Receipt Exchange | Inbound / Outbound | `TCP_PORT` |
| **3000** | HTTP | Frontend UI Server | Localhost / LAN | `-p 3000` |

---

## 3. How to Build & Run the Application

### Option A: Complete Desktop App (Recommended)

1. **Build Go Backend (Produces Linux and Windows binaries):**
   ```bash
   npm run build:backend
   ```
   *(Or run `cd backend-go && go build -o messenger-backend main.go && GOOS=windows GOARCH=amd64 go build -o messenger-backend.exe main.go`)*

2. **Package Backend into Electron:**
   ```bash
   npm run package:backend
   # Or on Windows CMD: scripts\package-backend.bat
   ```

3. **Build Frontend:**
   ```bash
   cd frontend
   npm install
   npm run build
   ```

4. **Launch Electron Desktop App:**
   ```bash
   cd ../electron
   npm install
   npm run dev
   ```

5. **Package Windows Installer (.exe):**
   ```bash
   cd electron
   npm run dist:win
   ```
   *Installer is saved to `electron/dist-installer/`.*

---

### Option B: Fast Developer Mode

1. **Terminal 1 — Go Backend:**
   ```bash
   cd backend-go
   go run main.go
   ```

2. **Terminal 2 — Frontend UI:**
   ```bash
   cd frontend
   npm run dev
   ```

---

## 4. Windows Firewall Setup (CRITICAL FOR BOTH COMPUTERS)

Run these commands in **PowerShell as Administrator** on **BOTH PC-1 and PC-2**:

```powershell
New-NetFirewallRule -DisplayName "LAN Messenger TCP Messaging" -Direction Inbound -LocalPort 8889 -Protocol TCP -Action Allow -Profile Any -Force
New-NetFirewallRule -DisplayName "LAN Messenger UDP Discovery" -Direction Inbound -LocalPort 8888 -Protocol UDP -Action Allow -Profile Any -Force
New-NetFirewallRule -DisplayName "LAN Messenger HTTP Engine" -Direction Inbound -LocalPort 8080 -Protocol TCP -Action Allow -Profile Any -Force
```

> **Which computer to run on?**
> **Run on BOTH computers!** Each computer must allow incoming discovery UDP packets on port 8888 and incoming chat messages on port 8889.

---

## 5. Troubleshooting & Useful Commands

### Kill lingering backend process on Windows:
```cmd
taskkill /F /IM messenger-backend.exe
```

### Check listening ports:
```cmd
netstat -ano | findstr "8080 8888 8889"
```

### Test TCP connection to target peer (replace IP with other PC's IP):
```powershell
Test-NetConnection -ComputerName 192.168.1.42 -Port 8889
```
