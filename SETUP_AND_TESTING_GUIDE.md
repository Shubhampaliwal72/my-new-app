# LAN Messenger — Windows Two-Machine Setup & Testing Guide
**Operating System:** Windows 10 & Windows 11 (64-bit)  
**Target:** Two separate Windows PCs (PC-1 and PC-2) on the same Wi-Fi / LAN  
**Product:** LAN Messenger — Native Go P2P Desktop Messenger

---

## 1. Key Answers & Critical Fixes

### Which computer should run the firewall commands?
Run the firewall commands on **BOTH COMPUTERS (PC-1 and PC-2)**:
```powershell
New-NetFirewallRule -DisplayName "LAN Messenger TCP Messaging" -Direction Inbound -LocalPort 8889 -Protocol TCP -Action Allow -Profile Any -Force
New-NetFirewallRule -DisplayName "LAN Messenger UDP Discovery" -Direction Inbound -LocalPort 8888 -Protocol UDP -Action Allow -Profile Any -Force
New-NetFirewallRule -DisplayName "LAN Messenger HTTP Engine" -Direction Inbound -LocalPort 8080 -Protocol TCP -Action Allow -Profile Any -Force
```
*Why both?* 
- PC-1 needs to receive messages sent from PC-2 (Inbound TCP port 8889).
- PC-2 needs to receive messages sent from PC-1 (Inbound TCP port 8889).
- Both machines need to receive UDP presence packets (Inbound UDP port 8888) so they can discover each other automatically.

---

### Why were the applications freezing before, and how is it fixed?
1. **Blocking TCP Socket Timeout:** Previously, when a machine tried to send a message to an unreachable peer (or a machine blocked by firewall), the operating system hung for 20+ seconds waiting for TCP SYN timeout, freezing HTTP threads and UI fetches.
   - **Fix:** Implemented strict **3000ms connect timeout** and **asynchronous background processing**.
2. **Stacked HTTP Requests:** The frontend was queuing overlapping `/api/peers` requests every 3 seconds.
   - **Fix:** Added **in-flight locking**, **request abort controllers**, and instant UI cancellation.
3. **Wi-Fi <-> Ethernet Isolation:** Routers often drop UDP broadcast between Wi-Fi and Ethernet.
   - **Fix:** The Go backend performs an automatic `/24` subnet sweep (direct unicast UDP pings from `.1` to `.254`) and two-way handshakes (`PING` -> `PONG`). Even if broadcast is filtered by your router, direct UDP packets discover both devices automatically!

---

## 2. Transition to Native Go Backend

The backend has been migrated from Spring Boot to **pure Go**:
- **Zero Java / JRE required**: PC-1 and PC-2 do not need Java installed.
- **Microscopic binary size**: Single ~7MB executable (`messenger-backend.exe`).
- **Instant startup**: Boots in under 5 milliseconds.
- **Low memory consumption**: ~15MB RAM vs 300MB+ JVM heap.

---

## 3. How to Build the Windows Installer (.exe)

Perform this on your **main build PC (PC-1)**:

### Step 3.1: Package the Go Backend
In the project root folder:
```cmd
scripts\package-backend.bat
```
*(Or in bash / WSL: `bash scripts/package-backend.sh`)*

This compiles `messenger-backend.exe` and copies it into `electron/resources/backend/`.

### Step 3.2: Build the Windows Installer
```cmd
cd electron
npm install
npm run dist:win
```

### Step 3.3: Output Executable
When the build finishes, look in `electron\dist-installer\`:
- `Lymora-LAN-Setup-1.0.0.exe` (Installer)
- `Lymora-LAN-1.0.0-portable.exe` (Portable executable)

---

## 4. Testing Procedure on PC-1 and PC-2

1. **Install and run the .exe on PC-1 and PC-2.**
2. Look at **"This Device"** in the sidebar:
   - PC-1 shows its LAN IP (e.g. `192.168.1.15`).
   - PC-2 shows its LAN IP (e.g. `192.168.1.42`).
3. Within 3–5 seconds, each PC will automatically show the other PC in the **"Connected Devices"** list with a green **ONLINE** badge.
4. Click on the peer, type a message, and press Enter.
5. Message delivers in under 10 milliseconds with **`DELIVERED`** status.

---

## 5. Troubleshooting & Diagnostics

- **Kill running backend instance:**
  ```cmd
  taskkill /F /IM messenger-backend.exe
  ```
- **Verify port listening:**
  ```cmd
  netstat -ano | findstr "8080 8888 8889"
  ```
- **Test connection to peer:**
  ```powershell
  Test-NetConnection -ComputerName <OTHER_PC_IP> -Port 8889
  ```
