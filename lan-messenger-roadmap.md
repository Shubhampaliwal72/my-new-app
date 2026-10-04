# LAN Messenger — Master Engineering Roadmap & Progress Documentation

## Project Vision & Architecture
LAN Messenger is a high-performance, decentralized, local-first peer-to-peer desktop messaging and file sharing application. It operates entirely over local area networks (Wi-Fi, Ethernet, mobile hotspots) with zero dependency on cloud servers, external accounts, or centralized brokers.

### Technology Stack
- **Backend Daemon:** Spring Boot 3.3.4 (Java 17/21) running on port `8080` (HTTP/WebSocket STOMP), port `8888` (UDP Datagram Multicast/Broadcast Discovery), and port `8889` (Direct TCP Peer-to-Peer Transport).
- **Persistent Storage:** Embedded H2 file database (`./data/messengerdb`) using Spring Data JPA for persistent contact rosters and chat history across restarts.
- **Frontend Application:** Next.js 14 (React 18) with TypeScript, Tailwind CSS, and Lucide icons, built with a relative-path static exporter for native `file://` compatibility.
- **Desktop Shell:** Electron 33 with TypeScript, secure context-isolated IPC bridge, system tray support, native OS notifications, and process-tree lifecycle management.
- **Runtime Distribution:** Bundled minimal custom JRE (57 MB) generated via `jlink`, packaged via Electron Builder into standalone Windows NSIS installers, macOS DMGs, and Linux AppImages.

---

## Detailed Implementation Status & Completed Features

### [COMPLETED] Phase 0: Foundation & Build Orchestration
- **Status:** Verified and stable
- **Implemented Scope:**
  - Multi-tier repository orchestration (`backend`, `frontend`, `electron`, root workspace).
  - Port assignments: Backend API/STOMP (`8080`), UDP Peer Discovery (`8888`), TCP Message Transport (`8889`), Next.js Dev (`3000`).
  - Dynamic CORS filter reflecting any incoming origin (LAN IPs, hotspots, localhost) with `Access-Control-Allow-Credentials: false`.
  - Electron CSP supporting `http:`, `ws:`, and `file:` protocols.
  - Strict TypeScript configuration (`ES2022` target, zero deprecations).
  - Asset post-processing script (`make-relative.js`) ensuring seamless asset loading under Electron's `file://` protocol.

---

### [COMPLETED] Phase 1: Dynamic UDP Discovery Engine & Subnet Sweep
- **Status:** Verified and stable
- **Implemented Scope:**
  - **Dual Broadcast Discovery:** Transmits UDP presence datagrams on port `8888` to global broadcast (`255.255.255.255`) and interface-directed subnet broadcasts (e.g., `192.168.1.255`).
  - **AP/Client Isolation Bypass (Unicast Subnet Sweep):** Probes hosts across `/24` subnets (`1..254`) on-demand and during periodic sweeps to discover peers on strict Wi-Fi routers where broadcasts are blocked.
  - **Active Routing Context Detection:** Probes kernel routing tables to automatically identify and bind the active LAN interface IP rather than virtual or loopback adapters.
  - **Hotspot & Network Transition Loop:** Automated 10-second interface tracker that detects transitions between Wi-Fi and mobile hotspots and triggers immediate identity re-announcements.
  - **Self-Peer Exclusion & Loopback Sanitization:** Discards self-broadcasts and maps loopback advertisements (`127.0.0.1`) to the physical packet source IP.
  - **Manual Peer Connection:** REST API (`POST /api/peers/manual`) enabling direct connection to peers by IP and port.

---

### [COMPLETED] Phase 2: Direct Peer-to-Peer TCP Messaging Engine
- **Status:** Verified and stable
- **Implemented Scope:**
  - **High-Throughput TCP ServerSocket:** Port `8889` dedicated to processing structured JSON message payloads directly peer-to-peer.
  - **Outbound TCP Socket Client:** Direct socket connections with pre-configured connection timeouts, read timeouts, and immediate delivery acknowledgements.
  - **STOMP-over-WebSocket Bridge:** Real-time push notifications to the frontend UI via `/topic/messages`, `/topic/peers`, `/topic/profile`, and `/topic/status`.
  - **Process Management & Port Collision Detection:** Electron pre-flight checks and clean process-tree termination (`taskkill /T /F` on Windows, process group `SIGKILL` on POSIX) preventing orphan backend processes.

---

### [COMPLETED] Phase 3: Local Persistence & Identity Synchronization
- **Status:** Verified and stable
- **Implemented Scope:**
  - **Embedded File Database:** H2 database stored at `./data/messengerdb` with automatic schema updates via Spring Data JPA.
  - **Message & Peer Entities:** Relational persistence for messages (sender, receiver, body, timestamp, delivery status) and known peer stations.
  - **Automatic Machine Hostname Identity:**
    - Removed random UUID placeholders; the backend automatically resolves and defaults the station display name to the OS host identification (e.g., `DESKTOP-ABC1234`).
    - Custom Display Name override via `/api/profile` that persists and syncs with the frontend.
  - **Physical Network Adapters Endpoint:** REST endpoint (`/api/network/adapters`) returning all active system network interfaces with IP, display name, and default gateway status.

---

### [COMPLETED] Phase 4: UI/UX Redesign & Modern Design System (v1.0.0 Polish)
- **Status:** Verified and stable
- **Implemented Scope:**

#### 1. Removal of Mock Data & Clean Empty States
- Removed all hardcoded demo fixtures (`MacBook-Pro-Alice`, `Studio-Workstation`, `Pixel-Hotspot-Dev`, mock messages, and mock transfers).
- **Sidebar Empty State:** Honest, informative status: *"No devices found yet — Listening for peer broadcasts on UDP port 8888. Make sure other devices are on the same Wi-Fi or subnet."* with a quick *Add Device Manually* button.
- **Main Area Empty State:** Clear prompt indicating active UDP listener state and how to connect.
- **Transfers Empty State:** Clean drop-zone with *"No transfers yet"* message.

#### 2. Strict Typography Split
- **Human Identity & Content (`font-sans`):** Station display names, peer names, section headings, UI labels, chat text, and action buttons use the primary sans-serif font.
- **Diagnostic & Technical Data (`font-mono`):** IP addresses, port numbers (`:8889`, `:8888`), host computer names, adapter NIC names, and transfer sizes use clean monospace typography to visually separate technical data from human content without clutter.

#### 3. Subordinated Identity Display
- Peer cards and chat headers emphasize the person or station name as primary.
- The IP:port is formatted as secondary, smaller, muted monospace text beneath the name (`text-[10px] text-slate-500 font-mono`), keeping plumbing out of the way.

#### 4. Streamlined Top Bar & Profile Menu
- **Collapsible Search:** The fixed central search bar was replaced with an expandable icon button that opens an inline search input with auto-focus and `Esc`/`X` dismiss.
- **Account Avatar Menu:** The bulky station profile card was replaced with a compact avatar button (`getInitials(...)` with live connection status dot and chevron). Clicking opens a popover menu with:
  - Station Display Name & Host Identification
  - Active LAN IP:Port in monospace
  - Actions: *Scan Network for Peers*, *Copy IP Address*, and *Network & Station Settings*.
- **Live Connection Status:** Dynamically reflects actual network binding (`Connected · <IP>:<Port>`, `Detecting LAN...`, or `Offline / Standalone`) instead of getting stuck on loopback.

#### 5. Dedicated Network Diagnostics & Topology View
- Repurposed the redundant "Devices" tab into an informative **Network Diagnostics** dashboard (`activeTab === 'diagnostics'`):
  - **Station Endpoint Card:** Active LAN IP, Hostname, TCP socket port (`8889`), UDP discovery port (`8888`), and online peer counts.
  - **Physical Network Adapters:** Live table of all detected system NICs (Wi-Fi, Ethernet) with IP addresses, default gateway indicators, and a one-click *Use Interface* binding button.
  - **Subnet Discovery Protocol:** Status of UDP Multicast (`224.0.0.251:8888`), broadcast (`255.255.255.255`), and unicast `/24` subnet sweep, with a manual *Broadcast Presence & Sweep Subnet* trigger.

#### 6. Settings Panel Hardening
- Replaced the infinite "Detecting..." state with real-time detection:
  - Shows green monospace IP when bound.
  - Shows animated spinner while scanning.
  - Shows an amber warning with an instant **Retry** button and guidance card if no interface is found.
- Full support for **Manual IP Override** and **Auto-Reset** back to Windows kernel routing.
- Light/Dark appearance switcher.

#### 7. LAN File Transfer Hub
- Drag-and-drop file transfer interface for gigabit local transfers.
- Real-time file sharing status and download actions.

---

### [COMPLETED] Phase 5: Production Packaging & Installer Pipeline
- **Status:** Verified and stable
- **Implemented Scope:**
  - **Minimal JRE Bundling (`jlink`):** Tailored 57 MB runtime packaging only essential JDK modules (`java.base`, `java.sql`, `java.net.http`, etc.).
  - **Electron Builder Integration:** Multi-platform packaging configuration for Windows NSIS `.exe`, macOS DMG, and Linux AppImage.
  - **Version Alignment:** Synchronized version `1.0.0` across all package descriptors (`backend/pom.xml`, `electron/package.json`, `frontend/package.json`, root `package.json`).

---

## Upcoming Roadmap

### [NEXT] Phase 6: Extended Group Messaging & Large File Streaming
- **Decentralized Multi-Peer Groups:**
  - Mesh fan-out group conversations over direct TCP links without a server.
  - Group metadata exchange and member roster synchronization.
- **Chunked File Streaming:**
  - Large file chunking over TCP sockets with SHA-256 checksum verification.
  - Transfer progress bars, bandwidth throttling, and pause/resume capabilities.

### [UPCOMING] Phase 7: End-to-End Encryption & Security Hardening
- **ECDH Key Exchange:** Ephemeral X25519 key agreements between peer nodes.
- **Symmetric Wire Encryption:** ChaCha20-Poly1305 / AES-256-GCM authenticated payload encryption.
- **Safety Numbers & Peer Verification:** Out-of-band QR code / fingerprint verification for zero-trust public Wi-Fi networks.
