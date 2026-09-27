# LAN Messenger — Commands & Developer Workflow Guide

## 1. Branching Strategy & Git Protocol

- **Development Branch (`dev`)**:
  - The Assistant pushes **all** code changes, bug fixes, and feature implementations exclusively to `dev`.
  - The Assistant never commits or pushes directly to `main`.
  - You (the developer) pull, test, and verify changes locally on `dev`:
    ```bash
    git checkout dev
    git pull origin dev
    ```

- **Release / Stable Branch (`main`)**:
  - `main` represents verified, tested snapshots and remains untouched by automated/AI commits.
  - Only you promote changes from `dev` into `main` after local testing passes:
    ```bash
    git checkout main
    git merge dev --ff-only
    git push origin main
    ```
  - If an issue is found on `dev`, `main` remains clean and runnable.

---

## 2. Port Allocations & Network Topology

| Port | Protocol | Purpose | Direction |
|---|---|---|---|
| **8080** | HTTP / WS | Spring Boot REST API & STOMP WebSocket | Localhost / LAN |
| **8888** | UDP | Peer Discovery (255.255.255.255 presence packets & /24 sweep) | LAN Broadcast & Unicast |
| **8889** | TCP | Direct Peer-to-Peer Message & Receipt Exchange | Inbound / Outbound |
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

---

## 5. Verification & Promotion Protocol

1. **AI Implementation Turn**:
   - Feature changes, bug fixes, and tests are written.
   - Real Next.js build (`cd frontend && npm run build` targeting `frontend/out`) and Electron type-checking (`cd electron && npx tsc --noEmit`) are executed and pass.
   - All commits are applied exclusively to `dev`.
2. **Local Testing & Gatekeeping (User)**:
   - Run `git pull origin dev`.
   - Start app (either via Electron `npm run dev` or standalone services).
   - Verify network behavior (port bindings, peer discovery, messaging, receipts, minimize vs quit).
3. **Manual Promotion (User)**:
   - Once verified, merge to `main`:
     ```bash
     git checkout main
     git merge dev
     git push origin main
     ```
4. **Phase Sign-Off**:
   - Each phase must be merged into `main` before starting subsequent phase tasks.
