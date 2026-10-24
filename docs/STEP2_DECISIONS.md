# Step 2 decisions

MEASURED source-preservation choices; package/checkpoint outputs are retained in `docs/step2-evidence/`.

- The new instruction supersedes earlier proposed Step 2 bug repairs: every existing defect stays for Step 3. No wire-format, status-policy, latency or security fix is included.
- A same-package HTTP handler seam was extracted before the first package move so contract tests could call the unchanged route closures without launching LAN discovery. Recorded goldens use actual handlers and loopback sockets; numeric timings/IDs and OS interface identity are normalized, not invented.
- Legacy memory state exposes a repository view of the same mutex/maps/pointers. Copying pointed-to messages or changing the lock scope would repair existing races/locking behavior, which this step forbids. Service interfaces use this explicit compatibility view; it is not a second state store.
- Symbols inspected by the existing characterization tests were exported mechanically. Newly exported formerly private fields have `json:"-"` so diagnostic serialization does not gain fields. Assertions were retained.
- The event bus subscription directly replaces the old 512-entry hub queue; it does not add a second queue before fanout. The existing Electron notification subscriber still consumes the WebSocket feed.
- The diagnostics trace/ring types move immediately before transport because transport records socket metadata. Keeping that leaf in the old main package would require an import cycle or a large artificial interface. The snapshot collector still belongs to the later diagnostics checkpoint.
- Diagnostic connection metadata accepts the actual net.Conn and creation time instead of importing the transport connection wrapper. The same values are recorded.
- The root app-config.json stays in place. Its embed wrapper remains a temporary main-package file until the command extraction, when the root becomes the tiny importable appconfig package.

No two-PC, installed-app or real-network conclusion follows from these structural choices: **NOT VERIFIED**.
