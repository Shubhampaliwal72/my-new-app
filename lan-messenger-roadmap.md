# LAN Messenger — Master Engineering Roadmap

## Overview & Architecture
LAN Messenger is a decentralized, local-first peer-to-peer desktop messaging system.
It functions entirely over local area networks (Wi-Fi, Ethernet, mobile hotspots) with zero reliance on cloud servers, external accounts, or central brokers.

---

## Phase Breakdown & Progression

### [COMPLETED] Phase 0: Foundation & Build Orchestration
- **Status:** Verified and stable
- **Scope:**
  - Multi-project repository structure: Spring Boot 3.3 backend + Next.js 14 frontend + Electron 33 wrapper.
  - Port assignment: HTTP/WS `8080`, UDP `8888`, TCP `8889`, Next.js dev `3000`.
  - Universal dynamic CORS filter reflecting any incoming origin (LAN IPs, hotspots, localhost) with `Access-Control-Allow-Credentials: false`.
  - Electron CSP supporting `http:`, `ws:`, `file:`.
  - Strict TypeScript configuration (`ES2022` target, zero deprecation warnings).

### [COMPLETED] Phase 1: Dynamic UDP Discovery Engine
- **Status:** Verified and stable
- **Scope:**
  - UDP Datagram broadcast on port `8888` using `255.255.255.255` and interface-specific broadcast masks.
  - Active routing context detection via socket probe to reliably bind the actual LAN interface IP.
  - 10-second automatic interface tracking for seamless transitions between Wi-Fi and mobile hotspots.
  - System hostname resolution, manual IP override API, and manual peer addition.
  - Self-peer exclusion across broadcast listeners, repository, and WebSocket `/topic/peers`.

### [COMPLETED] Phase 2: Direct Peer-to-Peer TCP Messaging Engine (In-Memory)
- **Status:** Verified and stable
- **Scope:**
  - Dedicated TCP `ServerSocket` on port `8889` processing structured JSON message payloads.
  - Thread-safe in-memory peer and message repositories with lock-free concurrency.
  - Outbound TCP client with socket connection timeout, read timeout, and immediate ACK.
  - STOMP-over-WebSocket live bridge pushing real-time events to the frontend (`/topic/messages`, `/topic/peers`, `/topic/profile`).
  - Pre-flight port collision detection and process-tree termination in Electron (`taskkill /T /F` on Windows, process group `SIGKILL` on POSIX).

---

### [IN PROGRESS] Phase 3: Local Persistence, Receipts & Desktop Integration
- **Rationale for Reordering:**
  - Persisting messages to disk (Spring Data JPA + embedded H2 file database) and establishing delivery/read receipt semantics must be in place before building multi-recipient group fan-out and file chunk transfer. Without a persistent store, offline messages and file transfer logs are lost on restart.
- **Scope:**
  - **Local Database Persistence:**
    - Spring Data JPA entity mappings for messages and peers.
    - Embedded H2 file-backed storage (`./data/messengerdb`) with automatic table migration.
    - Historical conversation retrieval and contact preservation across app restarts.
  - **Delivery & Read Receipts:**
    - Message delivery acknowledgement (`SENT`, `DELIVERED`, `READ`) tracked over TCP and reflected in the UI.
    - Timestamped status updates pushed over WebSocket `/topic/messages`.
  - **Electron Notifications & Tray Integration:**
    - System tray icon with context menu (Open, Minimize to Tray, Quit).
    - Native OS notification bubbles for incoming messages when the app window is minimized or unfocused.
    - Unread message badge counters and sound/visual alerts.
  - **Lightweight Unicast Subnet Scan Support:**
    - On-demand / fallback scan of common `/24` subnet host addresses to discover peers on strict Wi-Fi networks where UDP broadcast is blocked by router client isolation.

---

### [UPCOMING] Phase 4: Group Messaging, File Transfer & Offline Delivery
- **Scope:**
  - **Decentralized Group Messaging:**
    - Group conversation metadata, peer member rosters, and P2P mesh message fan-out over TCP.
  - **Direct P2P File Transfer:**
    - Chunked streaming over TCP socket with sha256 checksum verification, transfer progress bars, and cancel/resume capability.
  - **Store-and-Forward / Reconnect Handling:**
    - Queuing outbound messages for peers currently offline, with automated retry upon peer reappearance.

---

### [UPCOMING] Phase 5: Security Hardening & End-to-End Encryption
- **Scope:**
  - Ephemeral and long-term ECDH key exchange (X25519) between local nodes.
  - ChaCha20-Poly1305 / AES-256-GCM symmetric message payload encryption over the wire.
  - Fingerprint / QR-code peer verification to prevent local man-in-the-middle attacks on open Wi-Fi.

---

### [COMPLETED] Phase 6: Production Packaging & Installers (v1.0.0 Release)
- **Status:** Verified and stable
- **Scope:**
  - **Network-Readiness Hardening:** Explicit `0.0.0.0` wildcard interface binding for UDP socket (`8888`), TCP server (`8889`), and Spring Boot HTTP/WS (`8080`).
  - **Interface-Specific Broadcasts:** Multi-adapter resolution targeting individual subnet broadcast addresses (e.g., `192.168.1.255`) and global `255.255.255.255` with unicast subnet fallback.
  - **Self-Peer Loopback Sanitization:** Physical sender IP fallback when peers advertise loopback or 127.0.0.1.
  - **Minimal JRE Bundling (jlink + jpackage):** Automated generation of a 57MB tailored JRE with only essential JDK modules.
  - **Electron Builder Integration:** Cross-platform packaging config for Windows NSIS, macOS DMG, and Linux AppImage, embedding the minimal JRE and Spring Boot 1.0.0 JAR as extra resources.
  - **Version 1.0.0 Tagging:** All package descriptors (`backend/pom.xml`, `electron/package.json`, `frontend/package.json`, root `package.json`) aligned to `1.0.0`.
