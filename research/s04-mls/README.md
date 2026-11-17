# S04 isolated MLS feasibility prototype

**Research only. Do not package, link or copy this implementation into Lymora.**

This is a standalone Cargo crate and a separate Go test module. It is not referenced by the production Go, Electron, React or installer manifests. No UI, history schema, group envelope, ALPN or trust policy changes are made. Full findings and approval gates: [feasibility report](../../docs/s04-mls-feasibility-report.md).

## What runs

- OpenMLS **0.9.2**, RustCrypto provider **0.6.0**, RFC-9420 cipher suite 1 (X25519/AES-128-GCM/SHA-256/Ed25519). All MLS protocol cryptography comes from that provider; no custom group encryption.
- `src/lib.rs`: small fixture adapter for group lifecycle, wire messages and snapshots.
- `src/main.rs`: owned JSON-lines helper with no network listener. Requires an explicitly marked disposable directory; never uses an installed application's data path. It returns public keys, protocol bytes and synthetic plaintext only, not private keys or snapshot plaintext.
- `tests/scenarios.rs`: lifecycle, adversarial, snapshot, expected-limit and performance experiments.
- `tests/fixtures/official-key-package.json`: one public key-package vector from the MLS working group's published corpus; source blob recorded. No private vector key is retained. This is not the full conformance suite.
- `bridge/`: Go 1.25 test module. Reads existing production security APIs through a local `replace`, but production never imports the prototype. Tests real pairing/TLS on **127.0.0.1 only**, signed membership verification, Go-owned helper restart/abrupt exit and failed-load byte preservation.

Some tests intentionally demonstrate missing protections: competing commits fork, an unpaired self-asserted MLS credential is not Lymora authorization, restored old state accepts previously consumed traffic, and non-checkpointed receive progress is lost on abrupt exit. Their PASS results mean those limitations were reproduced, not fixed.

## Tooling and isolation

Tested on Windows x64 using Go **1.25.6**, Rust **1.94.0** and installed MSVC **14.50.35717**. The wrapper's Visual Studio path is machine-specific and must be reviewed on another machine. No runtime download is required by the fixture once built.

Rust tools/caches are restricted to repository `.build/s04-mls-tools/`; compilation goes to `.build/s04-mls-target/`. The official `rustup-init.exe` download was checked against its official SHA-256 file before execution. Its observed version was **1.29.3**. Installation used `--no-modify-path --profile minimal`; no user/machine PATH or system Rust installation was changed. Rustfmt and Clippy were added to this same workspace-local toolchain.

On a fresh research checkout, first obtain the official Windows MSVC rustup bootstrap and checksum from [Rust](https://www.rust-lang.org/tools/install). Verify the checksum; do not execute a copied unverified binary. From the repo root, use these workspace-scoped variables and options:

```powershell
$env:RUSTUP_HOME = Join-Path $PWD '.build/s04-mls-tools/rustup'
$env:CARGO_HOME = Join-Path $PWD '.build/s04-mls-tools/cargo'
# Use the verified bootstrap saved under this workspace:
& .build/s04-mls-tools/rustup-init.exe -y --no-modify-path --profile minimal --default-toolchain 1.94.0-x86_64-pc-windows-msvc --no-update-default-toolchain
& .build/s04-mls-tools/cargo/bin/rustup.exe component add rustfmt clippy --toolchain 1.94.0-x86_64-pc-windows-msvc
```

These setup/download actions are separate from the test command. `run.ps1` does not silently install anything. It initializes compiler environment variables in its own PowerShell process, not persistently. The helper executable is a research artifact, not a Lymora installer.

## Reproduce

Run from the repository root; invoke the PowerShell wrapper in a child process to keep compiler variables scoped:

```powershell
# Only this first action uses the network to fetch locked research dependencies.
powershell -NoProfile -File research/s04-mls/run.ps1 fetch
powershell -NoProfile -File research/s04-mls/run.ps1 test
powershell -NoProfile -File research/s04-mls/run.ps1 build
powershell -NoProfile -File research/s04-mls/run.ps1 measure
powershell -NoProfile -File research/s04-mls/run.ps1 fmt
powershell -NoProfile -File research/s04-mls/run.ps1 clippy

$env:S04_MLS_HELPER = (Resolve-Path .build/s04-mls-target/release/lymora-mls-feasibility.exe).Path
$env:GOTOOLCHAIN = 'local'
$env:GOPROXY = 'off'
$env:GOSUMDB = 'off'
Push-Location research/s04-mls/bridge
try {
    go vet ./...
    go test ./... -count=1 -v -timeout=120s
} finally { Pop-Location }
```

Every Rust test/build after fetching uses `--locked --offline`. `measure` uses release optimizations; ordinary `test` uses debug builds. Timings cannot be compared without recording that distinction. The bridge needs no external Go module download: its only dependency is the existing backend directory. Test fixtures use Go temporary directories with cleanup; snapshots contain only generated research identities and are Windows current-user DPAPI protected.

`Client::snapshot` exposes plaintext state to **research code in memory** for fixture construction. Only `protected_snapshot` goes to fixture files. This is not a reviewed production secret store: serialization/provider buffers can retain copies, DPAPI does not prevent rollback, snapshots are manual, and no atomic transaction with chat history/outbox exists. Never use this helper with real profiles or secrets.

## Dependency review

`Cargo.lock` pins the research graph and registry checksums. Run `inventory.ps1` to create a local package/license inventory and list matching entries from an already fetched official RustSec database. Its regex extraction is a review aid, **not** a semantic-version vulnerability scanner or substitute for `cargo audit`. The report records the actual findings and unresolved risks; no blanket clean-audit claim is made.

Logs and inventories from the recorded run live under ignored `.build/s04-mls-*`. Dependency caches, binaries, advisory checkout and synthetic snapshots must not be committed. No commit, push, branch merge, installer or release is part of this prototype.
