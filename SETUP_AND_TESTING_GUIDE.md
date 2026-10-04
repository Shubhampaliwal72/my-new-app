# LAN Messenger (v1.0.0) — Windows Two-Machine Setup & Testing Guide
**Operating System:** Windows 10 & Windows 11 (64-bit)  
**Target:** Two separate Windows PCs (PC-1 and PC-2) on the same Wi-Fi / LAN  
**Product:** LAN Messenger — Serverless Peer-to-Peer Desktop Messenger

---

## Environment Configuration (`/.env`)

Before running or building, ensure the single root `/.env` file is present in the project directory. The backend daemon and frontend UI automatically read their ports, identity defaults, and branding from this file:

```env
HTTP_PORT=8080
UDP_DISCOVERY_PORT=8888
TCP_MESSAGE_PORT=8889
APP_NAME=LAN Messenger
DEFAULT_DISPLAY_NAME_SOURCE=hostname
DEFAULT_THEME=dark
DEFAULT_ACCENT_COLOR=#4F46E5

NEXT_PUBLIC_HTTP_PORT=8080
NEXT_PUBLIC_UDP_DISCOVERY_PORT=8888
NEXT_PUBLIC_TCP_MESSAGE_PORT=8889
NEXT_PUBLIC_APP_NAME=LAN Messenger
NEXT_PUBLIC_DEFAULT_DISPLAY_NAME_SOURCE=hostname
NEXT_PUBLIC_DEFAULT_THEME=dark
NEXT_PUBLIC_DEFAULT_ACCENT_COLOR=#4F46E5
```

- To customize ports (e.g. running 2 stations on 1 computer), update `/.env` or supply environment variable overrides in your terminal before launching.

---

## Table of Contents
1. [Network Setup (Before You Begin)](#1-network-setup-before-you-begin)
2. [Choose Your Testing Method](#2-choose-your-testing-method)
3. [METHOD A: Build the Production Windows Installer (.exe)](#3-method-a-build-the-production-windows-installer-exe)
4. [METHOD B: Instant Developer Mode (No Installer Needed)](#4-method-b-instant-developer-mode-no-installer-needed)
5. [Windows Defender Firewall Setup (Crucial!)](#5-windows-defender-firewall-setup-crucial)
6. [Step-by-Step Testing Procedure Between PC-1 & PC-2](#6-step-by-step-testing-procedure-between-pc-1--pc-2)
7. [Windows Troubleshooting & Handy Commands](#7-windows-troubleshooting--handy-commands)

---

## 1. Network Setup (Before You Begin)

Both Windows PCs **MUST** be connected to the exact same local network.

### Recommended Setup:
- **Best Option (Mobile Hotspot):** Turn on Hotspot on your Android/iPhone. Connect both PC-1 and PC-2 to this phone hotspot.
  - *Why?* Mobile hotspots allow direct peer-to-peer traffic and never block local UDP broadcast or TCP sockets.
- **Home / Office Wi-Fi Option:** Connect both PC-1 and PC-2 to your home Wi-Fi router.
  - *Note:* If your office or apartment Wi-Fi has "AP Isolation" or "Guest Mode" enabled, devices cannot see each other. Use a Mobile Hotspot instead.

### Find Your IP on Each PC (PowerShell):
Open **PowerShell** on each PC and run:
```powershell
ipconfig
```
Look for **IPv4 Address** under `Wireless LAN adapter Wi-Fi` (or `Ethernet adapter`):
- **PC-1:** e.g. `192.168.1.15`
- **PC-2:** e.g. `192.168.1.42`
*(Both should start with the same numbers, e.g., `192.168.1.x`)*

---

## 2. Choose Your Testing Method

| Feature | Method A (Production Installer) | Method B (Developer Mode) |
|---|---|---|
| **What it creates** | A standalone `Lymora-LAN-Setup-1.0.0.exe` installer | Runs live in dev terminals from source code |
| **PC-2 requirements** | **Zero!** No Java or Node.js needed on PC-2 (JRE is bundled inside the installer) | PC-2 needs Java 17 and Node.js installed |
| **Setup Time** | ~2 minutes to build, then double-click install on PC-2 | Instant launch in Command Prompt |
| **Best For** | Final release testing, testing on friends/colleagues' PCs | Quick debugging and code tweaks |

---

## 3. METHOD A: Build the Production Windows Installer (.exe)

Perform this on your **main build PC (PC-1)**.

### Prerequisites on Build PC:
- **Node.js** (v18 or v20+) installed: check with `node -v`
- **Java JDK 17+** installed: check with `java -version` and `jlink --version`
- **Maven** installed: check with `mvn -v`

---

### Step A.1: Open Command Prompt or PowerShell in the Root Folder
Open `cmd.exe` or `powershell.exe` and navigate to the project root directory:

```cmd
cd C:\path\to\your\project-folder
```
*(Verify you see `package.json`, `backend`, `frontend`, and `electron` folders by typing `dir`)*

---

### Step A.2: Build the Spring Boot Backend & Minimal Bundled JRE
Run this single batch script from the **root folder**:

```cmd
scripts\package-backend.bat
```

> **Alternative manual commands if you prefer running step-by-step:**
> 1. `cd backend`
> 2. `mvn clean package -DskipTests`
> 3. `jlink --no-header-files --no-man-pages --compress=2 --add-modules java.base,java.logging,java.naming,java.desktop,java.management,java.security.jgss,java.instrument,java.sql,jdk.unsupported --output target\custom-jre`
> 4. `cd ..`

**What happens:**
- Creates `backend\target\messenger-backend-1.0.0.jar`
- Creates a lightweight, minimal 57MB JRE inside `backend\target\custom-jre`
- Target PCs **do not require any Java runtime installed**!

---

### Step A.3: Build the Windows Installer (.exe)
From the **root folder**, run:

```cmd
cd electron
npm install
npm run dist:win
```

**Output Location:**
When the build finishes, look in `electron\dist-installer\`:
```
electron\dist-installer\
  ├── Lymora-LAN-Setup-1.0.0.exe      <-- Full Windows Installer (with Desktop shortcut)
  └── Lymora-LAN-1.0.0-portable.exe   <-- Portable Single Executable (no installation needed)
```

---

### Step A.4: Install & Run on Both PCs
1. **On PC-1:**
   - Double-click `electron\dist-installer\Lymora-LAN-Setup-1.0.0.exe` to install and launch it.
2. **On PC-2:**
   - Copy `Lymora-LAN-Setup-1.0.0.exe` (or `Lymora-LAN-1.0.0-portable.exe`) via a USB thumb drive, network share, or Google Drive/Discord to PC-2.
   - Double-click to install and launch it.
   - **PC-2 does NOT need Node or Java installed!**

---

## 4. METHOD B: Instant Developer Mode (No Installer Needed)

If both PC-1 and PC-2 have Java 17 and Node.js installed, you can run directly from source without creating installers.

Copy the project folder to both PCs. On **EACH** PC, open **TWO** separate PowerShell / Command Prompt windows:

### Terminal 1: Start the Backend (Spring Boot)
1. Open PowerShell / CMD.
2. Navigate to the `backend` folder:
   ```cmd
   cd C:\path\to\your\project-folder\backend
   ```
3. Run:
   ```cmd
   mvn spring-boot:run
   ```
4. **Expected Output:**
   ```
   [DiscoveryService] UDP DatagramSocket bound to 0.0.0.0:8888
   [MessagingService] TCP ServerSocket bound and listening on 0.0.0.0:8889
   Tomcat started on port 8080 (http) with context path ''
   ```
   *(Keep this terminal open!)*

---

### Terminal 2: Start Electron Desktop App
1. Open a **second** PowerShell / CMD window.
2. Navigate to the `electron` folder:
   ```cmd
   cd C:\path\to\your\project-folder\electron
   ```
3. Run:
   ```cmd
   npm install
   npm run dev
   ```
4. **Expected Output:**
   - The desktop app window opens automatically!
   - You will see the **LAN Messenger** interface.

*(Repeat Terminal 1 & 2 on PC-2)*

---

## 5. Windows Defender Firewall Setup (Crucial!)

When you run LAN Messenger for the first time on **either PC**, Windows Firewall will show this prompt:

![Windows Firewall Prompt](https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/images/windows-firewall-alert.png)

> *"Windows Defender Firewall has blocked some features of this app"*

1. **Check the box:** `Private networks, such as my home or work network`
2. **Uncheck (optional):** `Public networks`
3. Click **"Allow access"**.

---

### One-Click PowerShell Firewall Fix (Run on Both PCs if Blocked):
If you clicked cancel or aren't sure, open **PowerShell as Administrator** on both PCs and run this command:

```powershell
New-NetFirewallRule -DisplayName "LAN Messenger UDP Discovery" -Direction Inbound -LocalPort 8888 -Protocol UDP -Action Allow
New-NetFirewallRule -DisplayName "LAN Messenger TCP Messaging" -Direction Inbound -LocalPort 8889 -Protocol TCP -Action Allow
New-NetFirewallRule -DisplayName "LAN Messenger Web API" -Direction Inbound -LocalPort 8080 -Protocol TCP -Action Allow
```
This guarantees Windows Firewall will never drop discovery packets or message sockets.

---

## 6. Step-by-Step Testing Procedure Between PC-1 & PC-2

Follow this sequence to test all features:

### Test 6.1: Verify Detected IP Address
1. Look at **PC-1** top-left card **"This Device"**:
   - Check the IP shown: e.g., `192.168.1.15:8889`
   - Check the hostname: e.g., `DESKTOP-ALICE`
2. Look at **PC-2** top-left card **"This Device"**:
   - Check the IP shown: e.g., `192.168.1.42:8889`
   - Check the hostname: e.g., `DESKTOP-BOB`
3. *Both IPs must be real LAN addresses, not `127.0.0.1`.*

---

### Test 6.2: Automatic Peer Discovery
1. Keep the app open on both PCs.
2. Look at the left sidebar under **"Connected Devices"**:
   - On **PC-1**, you should see **PC-2** appear automatically with a green `ONLINE` status dot within 3–5 seconds!
   - On **PC-2**, you should see **PC-1** appear automatically.
3. Click the **"Scan LAN"** button at any time to trigger an instant broadcast rescan.

---

### Test 6.3: Fallback Manual IP Pairing
*(Only needed if your router blocks UDP broadcast packets)*
1. On **PC-1**, click the **`+` (Add Device by IP)** button at the top of the sidebar.
2. In the popup, enter PC-2's IP:
   - **IP Address:** `192.168.1.42`
   - **TCP Port:** `8889`
3. Click **"Add Device"**.
4. PC-2 is immediately paired and appears in the list!

---

### Test 6.4: Real-Time Chat & Delivery Receipts
1. On **PC-1**, click on **PC-2** in the device list.
2. In the chat composer at the bottom, type:
   `"Hello Bob from PC-1 over LAN!"` and press **Enter**.
3. **Check PC-1:**
   - Message status immediately shows **`DELIVERED`** with a double-check icon (`✓✓`).
4. **Check PC-2:**
   - The message appears instantly on screen!
   - If PC-2 had the window minimized, a native Windows toast notification slides in from the bottom-right corner.
5. On **PC-2**, reply:
   `"Hey Alice, receiving your messages loud and clear on PC-2!"`
6. Verify PC-1 receives the reply in under 10 milliseconds.

---

### Test 6.5: Direct P2P File Transfer
1. On **PC-1**, click the **Paperclip icon** (or switch to the **"Files"** tab).
2. Select any file (a photo `.jpg`, document `.pdf`, or text file).
3. Click **Send File**.
4. On **PC-2**, verify the file card appears with the file name, size, and download button.

---

### Test 6.6: App Restart & History Persistence
1. Close the application on **PC-1** and **PC-2**.
2. Relaunch LAN Messenger on both PCs.
3. Click on the chat conversation:
   - All previous messages, timestamps, and delivery statuses are still there!
   - Data is stored locally in `backend\data\messengerdb.mv.db` (embedded H2 database).

---

## 7. Windows Troubleshooting & Handy Commands

### Q1: The devices don't see each other automatically
1. **Check ping:** On PC-1, open Command Prompt and type:
   ```cmd
   ping 192.168.1.42
   ```
   *(Replace with PC-2's actual IP)*
   - If ping times out: Both PCs are on different Wi-Fi networks OR your router has "AP Client Isolation" enabled.
   - **Solution:** Turn on Mobile Hotspot on your smartphone and connect both laptops to the hotspot.

2. **Check port connectivity with PowerShell:**
   On PC-1, run:
   ```powershell
   Test-NetConnection -ComputerName 192.168.1.42 -Port 8889
   ```
   If it returns `TcpTestSucceeded : True`, the TCP messaging socket is open and ready!

### Q2: Port 8080 or 8889 is already in use
If an earlier test process was left running in the background, open Command Prompt and kill all Java instances:
```cmd
taskkill /F /IM java.exe
```

### Q3: How to check which ports are currently listening
In Command Prompt:
```cmd
netstat -ano | findstr "8080 8888 8889"
```
You should see:
- `0.0.0.0:8080` LISTENING
- `0.0.0.0:8888` (UDP Datagram)
- `0.0.0.0:8889` LISTENING

---

## Summary of All Commands by Directory

### Build PC (PC-1)
| Step | Where to run (Directory) | Command |
|---|---|---|
| Package backend & JRE | `C:\path\to\your\project-folder` | `scripts\package-backend.bat` |
| Build Windows Installer | `C:\path\to\your\project-folder\electron` | `npm run dist:win` |
| Installer Output | `C:\path\to\your\project-folder\electron\dist-installer` | Double-click `LAN-Messenger-Setup-1.0.0.exe` |

### Test PC (PC-2)
| Step | Action |
|---|---|
| Transfer | Copy `LAN-Messenger-Setup-1.0.0.exe` via USB drive or network share |
| Install | Double-click installer and click **Allow** on Windows Firewall prompt |
| Run | Launch **LAN Messenger** from Desktop or Start Menu |
