# Lymora LAN Messenger — Network & Peer Discovery Debugging Guide

This diagnostic guide provides a complete, structured troubleshooting procedure for diagnosing and resolving peer discovery and connectivity issues in **Lymora LAN Messenger** across local area networks (LAN / Wi-Fi).

---

## 1. Architecture & Port Reference

Lymora LAN operates as a serverless peer-to-peer (P2P) network. It relies on the following standard ports and protocols:

| Service / Role | Protocol | Default Port | Destination / Interface | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **P2P Discovery Beacon** | UDP | `8888` | `0.0.0.0:8888` (Broadcast / Subnet) | Announces node presence every 3–5 seconds and listens for peer beacons |
| **P2P Direct Messaging** | TCP | `8889` | `0.0.0.0:8889` (Unicast LAN IP) | Direct peer-to-peer messaging, delivery acknowledgments, and handshakes |
| **Local Backend Engine** | HTTP / WS | `8085` | `127.0.0.1:8085` (Localhost) | Communication between Electron frontend and Go daemon, plus subnet sweep fallback |

---

## 2. Common Network Blockers

When two computers running Lymora LAN cannot detect each other automatically, the cause almost always stems from one of the following six environmental blockers:

### A. Wi-Fi AP Isolation (Client Isolation / Guest Mode)
* **What happens**: Most guest Wi-Fi networks and corporate routers enable **Access Point (AP) Isolation** (also called *Client Isolation* or *Station Isolation*). This security feature allows devices to communicate with the Internet, but completely blocks devices from talking to each other or receiving peer broadcast packets on the same Wi-Fi.
* **Resolution**:
  1. Access your router admin dashboard (e.g. `http://192.168.1.1` or `http://192.168.0.1`).
  2. Navigate to **Wireless Settings -> Advanced / Guest Network**.
  3. Disable **AP Isolation**, **Client Isolation**, or **Station Separation**.
  4. Ensure both PCs are connected to the main Wi-Fi band (not the Guest Wi-Fi).

### B. Windows Network Profile Set to "Public"
* **What happens**: Windows defaults new Wi-Fi connections to the **Public network** profile. On Public networks, the Windows Defender Firewall silences UDP broadcasts and blocks incoming TCP connections by default.
* **Resolution**:
  1. Open Windows **Settings** (`Win + I`) -> **Network & internet** -> **Wi-Fi** (or **Ethernet**).
  2. Click on the connected network name.
  3. Under **Network profile type**, change from **Public network** to **Private network**.
  4. Repeat this on **both** PCs.

### C. Multiple Active Network Adapters (VPNs, Hyper-V, WSL, VirtualBox)
* **What happens**: If a computer has active virtual adapters (such as NordVPN, Tailscale, ZeroTier, VMware, VirtualBox, Docker NAT, or WSL vEthernet), the operating system may send UDP discovery broadcast packets (`255.255.255.255` or subnet broadcast) out of the virtual adapter instead of the physical Wi-Fi/Ethernet card.
* **Resolution**:
  1. Temporarily disconnect any active third-party VPN client.
  2. In Lymora LAN, navigate to the **Diagnostics** tab in the navigation bar to inspect the detected IP address and active network interface.
  3. If discovery does not resolve automatically, use the **Add Device by IP** button to connect directly using the peer's actual LAN IP.

### D. Third-Party Firewalls & Antivirus Suites
* **What happens**: Software suites like Bitdefender, Norton 360, Avast, AVG, or McAfee often manage their own firewall independent of Windows Defender. They may silently drop incoming packets on unknown ports without showing an alert.
* **Resolution**:
  1. Add an incoming firewall exception for `messenger-backend.exe` (or ports UDP 8888 and TCP 8889).
  2. In your security software, verify that the active network connection is categorized as "Home / Trusted / Private".

### E. Multicast / Broadcast Filtering on Mesh Routers
* **What happens**: Some modern mesh Wi-Fi systems (e.g., Google Nest Wifi, Eero, TP-Link Deco, UniFi) filter or rate-limit high-frequency UDP broadcast traffic between access points.
* **Resolution**:
  * In the router settings, enable **Multicast Routing** / **IGMP Snooping**.
  * Use Lymora LAN's built-in **Subnet Sweep** fallback or use the **"Add Device by IP"** feature to initiate direct TCP communication.

---

## 3. Step-by-Step Diagnostic Workflow

Follow this 5-step diagnostic process to isolate where the packet flow is stalling.

```
+-------------------------------------------------------------------+
| Step 1: Built-in App Diagnostics (Verify local binding & IP)       |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| Step 2: Port & Process Verification (netstat / PowerShell)        |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| Step 3: IP Ping & TCP Port Reachability (Test-NetConnection)       |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| Step 4: UDP Broadcast Packet Sniffing (Wireshark)                 |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| Step 5: Direct Connection Validation (Add Device by IP)           |
+-------------------------------------------------------------------+
```

---

## 4. Verification with `netstat` and PowerShell

Verify that the Lymora backend daemon is running and has successfully bound to all necessary ports on your computer.

### A. Checking Active Listeners (Command Prompt)
Open **Command Prompt (CMD)** as Administrator and run:

```cmd
netstat -ano | findstr "8085 8888 8889"
```

**Expected output:**
```text
  TCP    127.0.0.1:8085         0.0.0.0:0              LISTENING       12344
  TCP    0.0.0.0:8889           0.0.0.0:0              LISTENING       12344
  UDP    0.0.0.0:8888           *:*                                    12344
```

* **TCP 127.0.0.1:8085**: The Go HTTP/WebSocket daemon is listening for the local desktop UI.
* **TCP 0.0.0.0:8889**: The P2P messaging listener is listening for incoming connections from other PCs.
* **UDP 0.0.0.0:8888**: The UDP discovery listener is listening for broadcast packets across all local interfaces.
* The rightmost number (`12344` above) is the PID of `messenger-backend.exe`.

### B. Finding the Owning Process Name
Verify the PID belongs to `messenger-backend.exe`:

```cmd
tasklist /fi "PID eq 12344"
```

### C. Checking Network Profiles via PowerShell
Verify that your active Wi-Fi or Ethernet connection is set to `Private`:

```powershell
Get-NetConnectionProfile
```

If `NetworkCategory` shows `Public`, change it to `Private` with:
```powershell
Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private
```
*(Replace `"Wi-Fi"` with the name of your network adapter if using Ethernet).*

### D. Checking Windows Firewall Rules
Run this in PowerShell to confirm that Lymora's rules are present and enabled:

```powershell
Get-NetFirewallRule -DisplayName "Lymora LAN*" | Select-Object DisplayName, Direction, Action, Enabled
```

If the rules are missing, add them manually:
```cmd
netsh advfirewall firewall add rule name="Lymora LAN TCP Messaging" dir=in action=allow protocol=TCP localport=8889 profile=private,public remoteip=localsubnet
netsh advfirewall firewall add rule name="Lymora LAN UDP Discovery" dir=in action=allow protocol=UDP localport=8888 profile=private,public remoteip=localsubnet
```

---

## 5. Testing Point-to-Point Reachability

Before testing discovery broadcasts, verify basic unicast connectivity between **PC 1** (e.g. `192.168.1.50`) and **PC 2** (e.g. `192.168.1.60`).

### Test 1: ICMP Ping
From PC 1, ping PC 2:
```cmd
ping 192.168.1.60
```
> *Note: Windows Firewall blocks incoming ping (ICMP Echo) by default even on private networks. If ping fails, proceed directly to Test 2.*

### Test 2: TCP Port 8889 Reachability (PowerShell)
From PC 1, test if PC 2's Lymora messaging engine is accepting connections:
```powershell
Test-NetConnection -ComputerName 192.168.1.60 -Port 8889
```

**Successful Output:**
```text
ComputerName     : 192.168.1.60
RemoteAddress    : 192.168.1.60
RemotePort       : 8889
InterfaceAlias   : Wi-Fi
SourceAddress    : 192.168.1.50
TcpTestSucceeded : True
```

* If `TcpTestSucceeded : True`: The network path and firewall on PC 2 are open and operational!
* If `TcpTestSucceeded : False`: The firewall on PC 2 is blocking port 8889, or PC 2's backend is not running.

---

## 6. Verifying Traffic with Wireshark

Wireshark allows you to inspect real packets on your network adapter to verify if discovery broadcasts are being transmitted and received.

### Step 1: Download & Install Wireshark
Download Wireshark from [wireshark.org](https://www.wireshark.org/) (ensure Npcap is installed with default options).

### Step 2: Select the Active Network Interface
Double-click your active network adapter (e.g., **Wi-Fi** or **Ethernet**) displaying traffic spikes.

### Step 3: Capture Filter
To capture only Lymora traffic and ignore web browsing:
* Before starting capture, in the capture filter box enter:
  ```text
  udp port 8888 or tcp port 8889
  ```

### Step 4: Display Filters
Once capture is running, use these display filters in the top filter bar:

1. **View UDP Discovery Beacons**:
   ```text
   udp.port == 8888
   ```
   * **What you should see**: Packets from `192.168.1.50` destined for `255.255.255.255` or `192.168.1.255` arriving every 3–5 seconds.
   * **Inspect Payload**: Click on a UDP packet, expand **Data**. You will see the JSON announcement containing the device name, IP address, and port 8889.

2. **Check if Peer Beacons are Arriving**:
   * If you see outgoing beacons from your PC, but **never** see incoming beacons from the other PC's IP address, your router's **AP Isolation** is blocking broadcast forwarding.

3. **View TCP Messaging Traffic**:
   ```text
   tcp.port == 8889
   ```
   * **What you should see**: When you click a peer and send a message, you will see a 3-way handshake (`SYN`, `SYN-ACK`, `ACK`) followed by PSH data packets containing the encrypted message payload.

---

## 7. How to Test Broadcast Routing Manually

If you suspect UDP broadcasts are blocked by the OS or router, you can run a standalone PowerShell UDP listener on one PC and send a test packet from the other.

### On PC 1 (Receiver): Run UDP Listener
Open PowerShell and run:

```powershell
$port = 8888
$udp = New-Object System.Net.Sockets.UdpClient($port)
$endpoint = New-Object System.Net.IPEndPoint([System.Net.IPAddress]::Any, 0)
Write-Host "Listening for UDP discovery packets on port $port..."
$content = $udp.Receive([ref]$endpoint)
$message = [System.Text.Encoding]::UTF8.GetString($content)
Write-Host "Received packet from $($endpoint.Address): $message"
$udp.Close()
```

### On PC 2 (Sender): Broadcast Test Packet
Open PowerShell on the second PC and run:

```powershell
$port = 8888
$udp = New-Object System.Net.Sockets.UdpClient
$broadcast = [System.Net.IPEndPoint]::new([System.Net.IPAddress]::Broadcast, $port)
$bytes = [System.Text.Encoding]::UTF8.GetBytes('{"type":"TEST_BEACON","name":"PC2"}')
$udp.Send($bytes, $bytes.Length, $broadcast)
Write-Host "Test broadcast packet sent to 255.255.255.255:$port"
$udp.Close()
```

* If PC 1 prints `Received packet...`: UDP broadcast routing is working correctly on your LAN.
* If PC 1 receives nothing: AP Isolation, router multicast filtering, or third-party firewall is dropping the packet.

---

## 8. Diagnostic Decision Matrix

| Symptom | Root Cause | Fix |
| :--- | :--- | :--- |
| Neither PC discovers the other automatically | Router has AP / Client Isolation turned on | Disable AP Isolation in router admin settings, or use the **Add Device by IP** feature. |
| PC 1 sees PC 2, but PC 2 does NOT see PC 1 | PC 1's outgoing broadcasts are working, but PC 1's firewall blocks incoming traffic | Change PC 1's network profile from Public to Private and verify incoming firewall rules. |
| Discovery works, but messages fail to send | TCP port 8889 blocked on the receiving PC | Run `Test-NetConnection -ComputerName <target-ip> -Port 8889` and add the inbound TCP firewall rule. |
| Device shows 127.0.0.1 or VirtualBox IP in Diagnostics | Multi-homed NIC prioritized virtual adapter | Disable unused virtual adapters (VMware, WSL, VPN) or use manual direct IP connection. |
| `launch.log` shows `bind: address already in use` | Old or orphaned instance of `messenger-backend.exe` running | Run `taskkill /F /IM messenger-backend.exe` in CMD and restart the app. |
