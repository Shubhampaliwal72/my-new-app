# Step 2 final report

**MEASURED — completed on dev, 25 October 2026.** The Go backend is split into the requested packages with an app facade, consumer-owned interfaces, a bounded event bus, discovery strategies, repository implementation and fixed outbox backoff policy. Root main.go is absent. cmd/messenger/main.go is 39 lines; root appconfig.go still embeds the unchanged shared JSON.

**STOP: Step 2 only. Step 3 has not started.** Known transport, persistence, lifecycle and security defects are retained. This is evidence of the tested external contracts, not proof that every possible runtime behavior or interleaving is identical.

| Deliverable | Measured result |
| --- | --- |
| Baseline/branch | step1-baseline -> a403d553aae18570f8d522f6d04e974fd51cf4d4; work committed on dev; main ref unchanged |
| File sizes | 130 Go files, all below 300 lines; largest production file 185 lines, largest test 290 |
| Entrypoint | cmd/messenger/main.go 39 lines; composition helpers wire.go 92 and lifecycle.go 56 |
| Contract goldens | All 80 byte-identical to safety-net commit 342a99b; moved only to integration/testdata |
| Original tests | 129 assertion calls/containing conditions across 19 original test/helper functions match after mechanical identifier-case normalization; failure text unchanged |
| Frontend / Electron | Source, shared config, package manifests and Electron lockfile unchanged from step1-baseline |
| Build tooling exception | electron/scripts/verify-packaging.cjs recovery command changes to ./cmd/messenger; build-exe and root build/hash/cleanup scripts updated |
| Packaging | Full build-exe.bat EXIT 0, including frontend typecheck/build, backend build/stage, Electron tsc and NSIS installer |
| Stale guard | Internal source mutation rejected; rebuild/stage accepted; restoring source rejected again until another rebuild |
| Application name | Unchanged Lymora LAN JSON embedded by Go and copied byte-identically into packaged resources; frontend/Electron build successfully using existing config readers |

The [full tree and function-size inventory](STEP2_TREE.md), [complete old-range move map](STEP2_MAP.md), [architecture/dependency/goroutine map](ARCHITECTURE.md), [wire protocol](PROTOCOL.md), [Decisions list](STEP2_DECISIONS.md) and [Known Defects list](KNOWN_DEFECTS.md) are checkpoint artifacts, written from the final code.

MEASURED verification output excerpts, copied from the real command logs:

```text
> go version
go version go1.25.6 windows/amd64
EXIT 0
> gofmt -l .
EXIT 0
> go vet ./...
EXIT 0
> go build ./...
EXIT 0
```

MEASURED: three separate uncached invocations of `go test -count=1 -timeout=120s ./...` all exited 0. The integration-package lines were:

```text
ok  github.com/yourname/messenger-backend/internal/integration  16.640s
ok  github.com/yourname/messenger-backend/internal/integration  17.298s
ok  github.com/yourname/messenger-backend/internal/integration  17.067s
```

These are loopback test runtimes, not LAN latency measurements. All other packages in each invocation also passed or had no tests. The full output, every contract subtest and architecture output are retained in [12-final-checks.txt](step2-evidence/12-final-checks.txt).

```text
> go test ./internal/integration -run TestContract -count=1 -timeout=120s -v
PASS
ok  github.com/yourname/messenger-backend/internal/integration  3.076s
EXIT 0
> go test ./internal/architecture -count=1 -v
=== RUN   TestDependencies
--- PASS: TestDependencies (0.05s)
PASS
ok  github.com/yourname/messenger-backend/internal/architecture  0.877s
EXIT 0
```

**NOT VERIFIED — unavailable tools, explicitly attempted:**

```text
> staticcheck -version
Error: spawnSync staticcheck ENOENT
EXIT null
> golangci-lint version
Error: spawnSync golangci-lint ENOENT
EXIT null
> gcc --version
Error: spawnSync gcc ENOENT
EXIT null
> clang --version
Error: spawnSync clang ENOENT
EXIT null
> go env CGO_ENABLED CC
0
gcc
EXIT 0
> go test -race ./...
go: -race requires cgo; enable cgo by setting CGO_ENABLED=1
EXIT 2
```

No staticcheck/golangci-lint, cyclomatic-complexity result, race-clean claim or installed-app test is implied by vet/build/test passing.

MEASURED packaging output and artifacts:

```text
> npm run verify:packaging && npm run build && npx electron-builder --config electron-builder.cjs --win nsis --publish never
[PASS] Frontend and backend source/binary hashes match current source inputs.
BUILD SUCCESSFUL
EXIT 0
```

Installer: `electron/dist-installer/Lymora LAN-Setup-1.0.0.exe`, **74,919,001 bytes**.

SHA-256: `a5c7d5f55b6c8ae25af37409619bf4138abbcbc4591a94ed1a4e6841b4c10f56`.

The source manifest, staged backend and backend inside win-unpacked match; packaged frontend/source manifests match; packaged app-config.json bytes match source. Exact hashes are in [11-artifacts.txt](step2-evidence/11-artifacts.txt). The complete [build-exe output](step2-evidence/11-build-exe.txt) includes the actual frontend/Electron compiler output and NSIS build. Publication is explicitly disabled. The build is unsigned, emits the default-icon warning, and npm reports dependency advisories; no dependency remediation is part of this Go-only step.

The [stale-guard proof](step2-evidence/11-stale-guard.txt) records this sequence:

| Source state / operation | Actual guard result |
| --- | --- |
| Current source, build + stage | EXIT 0 |
| Append temporary comment to internal/domain/peer.go | EXIT 1, staged backend stale |
| Rebuild + stage modified source | EXIT 0 |
| Restore original source bytes | EXIT 1, staged backend stale |
| Rebuild + stage restored source | EXIT 0 |

The mutation was restored. The subsequent successful full installer build uses the restored committed source. [12-provenance.txt](step2-evidence/12-provenance.txt) records golden equality, unchanged frontend/Electron/shared sources and branch/tag/main-ref evidence.

Real exploratory failures remain visible: [contract caught a newline omission](step2-evidence/12-contract-caught-framing.txt), fixed before commit without changing the golden; [packaging rejected a concurrent stale build](step2-evidence/11-build-exe-stale-during-refactor.txt); [restricted npm fetches failed EACCES](step2-evidence/11-npm-restricted.txt); [CI default packaging attempt](step2-evidence/11-build-exe-ci-default.txt) was stopped before completion and rerun with publication disabled. These are local implementation/build observations, not two-PC root-cause evidence.

All committed code checkpoints have retained pre/post gofmt/vet/build/test output in [step2-evidence/](step2-evidence/). The diagnostic leaf prerequisite moved immediately before transport to avoid a cycle; the aggregate collector moved at the later diagnostics checkpoint. The explicit concurrency/state/size decisions matter:

- Existing dispatcher, accepted-connection, async-job and persistence shutdown gaps remain. New bus/hub/watcher code supports context cancellation, but complete legacy goroutine cancellation/join is **not implemented** because it would change behavior.
- Existing status assignments remain unchecked despite the centralized forward-transition helper. The old heartbeat deadlock, retry Close, unread typing ACK, Store lock/network wait and early delivery ACK are all preserved for Step 3.
- Twenty legacy functions exceed the approximate 40-line target, longest 127 lines. Every file remains below 300; the exact function exceptions are listed in STEP2_TREE.md.
- Integration fixtures retain old names and concrete wiring, including an injected outbox publisher and moved diagnostic HTTP adapter. Assertions are retained; package/import/name/wiring changes are listed in STEP2_DECISIONS.md.
- Logging is one extra standard-library-only leaf with a written dependency exception. No DI framework, global service singleton, transport rewrite or new runtime Go dependency was introduced.

**NOT VERIFIED:** two physical PCs, real LAN discovery/delay, firewall/router behavior, installed app startup, actual notification subscription/window-focus outcomes, visible OS toasts, UDP per-datagram source selection, cross-PC clock alignment, race freedom and linter cleanliness. The required two-PC JSON/log/note evidence was not supplied with this brief; no root-cause quote or latency improvement is claimed.

The earlier renderer SENDING/DELIVERED fix and Electron ws replacement predate step1-baseline and are unchanged here. Loopback HTTP binding, restricted origins and the random per-launch token remain in [FOLLOWUP_PLAN.md](FOLLOWUP_PLAN.md) as a separate, unimplemented security change.

Step 2 stops at this checkpoint. Step 3 still requires the requested two-PC evidence and approval.

