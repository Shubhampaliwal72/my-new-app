# S04 isolated MLS feasibility report

Date: **2026-11-17**. Production checkpoint: **`a70c7c8` on local `dev`**. Owner approval covers research/prototyping/testing only. **No production MLS integration, protocol/schema/trust changes, user-profile access, push, merge, installer or release. S05 not started.** Prototype and documentation remain uncommitted.

**Commit checkpoint:** the owner subsequently approved committing this completed research and starting a design-only follow-up. The commit containing this note records the tested prototype and prior design documents; earlier uncommitted notes describe the pre-commit state. No push or production MLS is authorized.

**Latest decision:** that research commit is `f976105`. The approved [architecture follow-up](s04-mls-architecture-decision.md) is complete and defers production MLS under the owner's complexity condition. This report preserves the original experiment results; no further integration is scheduled. [S05](s05-trust-controls-handoff.md) is queued next, implementation not started.

## Decision

**MLS is technically feasible over offline LAN transport on this Windows/Go stack. It is not ready for production Lymora integration.** OpenMLS **0.9.2** is the best-supported candidate from this evaluation for further qualification, with a Go-owned native helper as the demonstrated bridge. This is a conditional research recommendation, not approval of that architecture or a claim that the helper is production-safe.

For today's small, directly connected LAN groups, retain the current authenticated TLS/signed-membership architecture while deciding whether application-layer group ratcheting is a product requirement. Its extra key lifecycle and operational burden is not justified merely to rename existing encrypted transport. If the product needs independently protected group payloads, future relaying/store-and-forward through untrusted devices, or an explicit application-level compromise-recovery model, MLS is worth a separate design phase. It does not eliminate offline delivery, original-owner authority, persistence, endpoint compromise or recovery problems.

## Scope and reproducibility

- Standalone [research crate and Go test module](../research/s04-mls/README.md), outside all application build manifests. Exact versions and registry checksums are in `research/s04-mls/Cargo.lock`.
- Generated Ed25519/MLS identities only. In-memory protocol traffic and Go temporary directories; fixture snapshots use Windows current-user DPAPI. No real keys, contacts, trust database, history or attachment bytes were read.
- Rust **1.94.0**, Go **1.25.6**, Windows x64, installed MSVC **14.50.35717**. Rust tooling was bootstrapped from official checksum-verified files into ignored workspace `.build`, without system PATH changes. No system Rust installation, production dependency or database change.
- Protocol tests use no internet service or network listener. One compatibility test uses real existing pairing/TLS APIs over **127.0.0.1 only**, not physical PCs. Cargo tests/builds use `--locked --offline` after the initial dependency fetch; Go bridge tests run with dependency network access disabled. This demonstrates no runtime internet-service dependency, not a physical disconnected-office deployment.
- Cipher suite **1**: X25519, AES-128-GCM, SHA-256, Ed25519. No experimental/post-quantum features enabled by this crate. Other crypto code remains in the provider dependency graph; do not infer those code paths were qualified.

## Implementations evaluated

| Implementation | Maintenance/license evidence as checked today | Go/Windows fit and result |
|---|---|---|
| **OpenMLS 0.9.2** | Maintained Rust project, MIT; published security policy, advisories and prior independent audit history | Executed natively on Windows x64; Go 1.25-owned helper works without CGO. Selected for this prototype, conditional candidate for further design |
| **mls-rs** | Maintained Rust project; README offers Apache-2.0 or MIT and says it has not received a full third-party security audit | Supported provider/credential/storage abstractions are relevant; same native-runtime/bridge review needed. Source evaluated, not compiled or performance-tested here |
| **thomas-vilte/mls-go v1.3.0** | Active in 2026, MIT; upstream reports interoperability but explicitly no external audit and lists remaining validation/reinitialization caveats | Native Go is attractive, but its current module requires Go 1.26 versus Lymora's 1.25. Young implementation; not selected, compiled or independently interoperability-tested here. No production toolchain upgrade |
| **trevex/mls-go** | Repository created June 2026; inspected latest push July 2026; provider reports conformance work | Go 1.26.4 minimum and integration-specific layers; not selected or executed. Maintenance/assurance not established by this review; license needs qualification |
| **cisco/go-mls** | Archived; older draft implementation | Rejected as an assumed maintained RFC-9420 dependency |

Primary sources: [OpenMLS project](https://github.com/openmls/openmls), [OpenMLS supported platforms](https://book.openmls.tech/), [mls-rs README](https://github.com/awslabs/mls-rs/blob/main/README.md), [Go candidate README](https://github.com/thomas-vilte/mls-go/blob/v1.3.0/README.md), [Go candidate security policy](https://github.com/thomas-vilte/mls-go/blob/v1.3.0/SECURITY.md), [Go candidate module](https://github.com/thomas-vilte/mls-go/blob/v1.3.0/go.mod), [trevex module](https://github.com/trevex/mls-go/blob/main/go.mod), [archived Cisco project](https://github.com/cisco/go-mls). Upstream test claims are not counted as our test results.

OpenMLS has [published independent audit history](https://blog.phnx.im/openmls-independent-security-audit/). That review does not certify this version, provider graph, storage wrapper, Go helper or Lymora integration. We did not conduct an independent cryptographic audit.

## Demonstrated scenarios and observed limits

**16 Rust scenario tests and 4 Go bridge tests passed.** Several passing tests reproduce limitations intentionally; the distinction below matters.

| Scenario | Exact observation | Classification |
|---|---|---|
| Create/add/synchronize | Three generated clients agree on epoch and an internally compared MLS exporter after Welcome/commit processing | Demonstrated |
| Message protection | Synthetic application payload decrypts for intended current members; tampered wire and wrong group rejected | Demonstrated for suite 1 |
| Key rotation | Self-update advances epoch and converges peers; current traffic works | Demonstrated; no claim of formal post-compromise validation |
| Remove | Removed fixture becomes inactive, cannot send or decrypt next-epoch traffic; remaining member continues | Demonstrated after the removal is applied |
| Rejoin | Fresh leaf/join material and Welcome restore membership; pre-join epoch message does not decrypt | Demonstrated; stable-device credential certification is not integrated |
| Offline member | Member misses five rotations, refuses latest message/commit initially, then catches up through all retained commits in order | Demonstrated; commit-chain availability is required |
| Permanently missing update | A later commit alone cannot reconstruct the missing predecessor | Expected unsupported recovery; needs retained chain or approved fresh rejoin |
| Delayed old-epoch message | Refused after transition with default zero past-epoch retention | Demonstrated conservative behavior; legitimate delayed traffic can be lost |
| Same-epoch reordering | Two messages delivered second-before-first both decrypt; repeated consumed message rejected | Demonstrated within provider's default skipped-key window |
| Excessive generation gap | Generation beyond default forward-distance bound rejected; generation zero remains usable | Demonstrated bounded refusal, not a resource/fuzzing certification |
| Duplicate commits | Already-applied old commit rejected after catch-up | Demonstrated rejection; app must distinguish benign retransmission from failure |
| Concurrent membership changes | Owner and another valid MLS member create incompatible removal commits at the same starting epoch; branches cannot merge by simply exchanging them | Expected ordering gap, not solved by MLS |
| Owner authorization | MLS permits another member's valid removal commit; a valid self-asserted BasicCredential can be admitted without Lymora pairing | Expected application-policy gaps; production must prevent these before accepting state |
| Credential feasibility | Generated existing-style device identity signs a fresh MLS leaf's public bytes; original key validates it, changed leaf fails | Signature/API feasibility only; no production credential/certificate protocol implemented |
| Existing transport/admission | Actual S02 mutual pairing, current TLS data channel, `CheckIncoming`, owner-signature verification and `GroupActor` accept the synthetic intended peers; unsigned revision and revoked outer device denied | Demonstrated loopback API composition; no production MLS handler registered |
| Restart | A real helper process stops, new process loads DPAPI snapshots, rejects consumed ciphertext and sends/rotates successfully | Demonstrated explicit checkpoint recovery |
| Failed snapshot operations | Corruption, missing files, save-name collision and path traversal refused; saved bytes unchanged and valid fixture restoration works | Demonstrated non-destructive fixture behavior |
| Future/malformed snapshot | Decoder rejects malformed/future version and OS-protection tampering | Demonstrated; provider storage invariants still need production validation |
| Full snapshot rollback | Restoring a valid older protected snapshot permits previously consumed traffic again | Reproduced limitation: DPAPI is not anti-rollback |
| Abrupt process exit | Receive succeeds only in memory, child is killed before checkpoint, old snapshot reload permits the message again | Reproduced durability gap: this prototype has no atomic history/key/outbox transaction |
| Published vector | Suite-1 public KeyPackage from MLS working-group corpus decodes and validates | Demonstrated one vector only; source Git blob recorded in fixture |

The tests do not simulate all cryptographic compromise models. Offline peers may continue under old accepted state until updates arrive; no instantaneous global revocation or recall of past plaintext is claimed. The scope has no production file-encryption, settings, UI or release integration.

## Performance and compatibility

Release-mode single-run observations on this machine, not statistically rigorous benchmarks or latency guarantees. Rust tests hold all simulated peers in one process. Network, disk transaction, Go serialization and UI costs are excluded from protocol timings.

| Members | Sequential full-group setup | Owner self-update creation | 1 KiB send + all other members decrypt | Protected owner snapshot |
|---|---:|---:|---:|---:|
| 2 | 4.534 ms | 0.725 ms | 0.219 ms | 26,598 bytes |
| 8 | 42.153 ms | 1.901 ms | 0.903 ms | 53,190 bytes |
| 32 (current Lymora ceiling) | 809.194 ms | 2.888 ms | 4.274 ms | 144,998 bytes |

A separate three-member sample measured 100 sends with two decryptions each: **0.338 ms/iteration**, 1,185 ciphertext bytes for a 1,024-byte payload, 32,646-byte sealed snapshot, 2.274 ms sealing and 2.024 ms restore. Snapshot size varies with random group identifiers/state serialization; do not compare small byte differences as regressions. No memory-peak, mobile/macOS/Linux, large-attachment or sustained-load result is claimed. Debug timings are much slower and are recorded separately.

The Windows x64 release helper measured **3,548,160 bytes** in this build; it is not an installer. Go 1.25 starts it successfully with anonymous stdin/stdout pipes. This avoids CGO in Go, but adds a Rust build, child lifecycle, authenticated caller/channel ownership, timeouts, protocol versioning and packaging review. The prototype's marked-directory/stdio guards are not a process sandbox or a reviewed production IPC authorization design.

## Dependency and security review

The final lockfile metadata contains **194 external package records plus the research crate**, including build/other-target records; that is not 194 runtime network services. An unused fixture dependency was removed before the final lockfile check. The inventory includes MPL-2.0 `hpke-rs` family components as well as permissive licenses. License notices/source-distribution obligations require review before redistribution; no legal clearance is claimed.

We fetched the official RustSec database at **`233155b4025b854c68a4b199c0e32d7fd53291a2`**, listed matching locked package/version advisory entries and manually reviewed the relevant ranges. This was an inventory/manual review, **not a complete `cargo audit` or proven reachability analysis**. It must not be reported as a clean dependency audit.

| Finding | Treatment in this prototype | Production gate |
|---|---|---|
| OpenMLS recursion parsing fix in 0.9.1; removal/regrown-tree and rejected-ratchet fixes in 0.9.2 | Replaced the initial 0.9.0 research pin with **0.9.2 before executing scenarios** | Recheck upstream advisories and exact pinned graph at integration time |
| `crypto-bigint` 0.5.5, RUSTSEC-2026-0387 | Advisory remains in dependency graph; tests use X25519/Ed25519 suite 1, not P-256/P-384 | Qualify provider features/reachability or updated dependencies; do not waive globally |
| `libcrux-kem` 0.0.9, RUSTSEC-2026-0330 / 0331 | Advisory remains in graph; no hybrid/PQ suite is enabled or tested here | Same review; do not assume compiled unused suites are harmless without evidence |
| `proc-macro-error2` 2.0.1, RUSTSEC-2026-0173 | Unmaintained build dependency recorded | Maintenance/removal or explicitly reviewed acceptance required |
| `ctutils` 0.4.8 and older crypto advisory matches | Relevant listed patch floor satisfied for the inspected entry | Not evidence that all dependency risks are absent |

Sources: [OpenMLS recursion advisory](https://github.com/openmls/openmls/security/advisories/GHSA-gc79-23g3-8g52), [removal-state advisory](https://github.com/openmls/openmls/security/advisories/GHSA-94v4-rg25-x625), [ratchet advisory](https://github.com/openmls/openmls/security/advisories/GHSA-p276-g3f3-wwgh), [RustSec crypto-bigint](https://rustsec.org/advisories/RUSTSEC-2026-0387.html), [RustSec libcrux-kem](https://rustsec.org/advisories/RUSTSEC-2026-0331.html), [RustSec maintenance notice](https://rustsec.org/advisories/RUSTSEC-2026-0173.html).

## Integration requirements the prototype does not solve

1. **Identity/pairing binding:** certify or externally sign fresh MLS leaf credentials using supported provider mechanisms. Preserve installation seed ownership and explicit pairing; never trust a display name or unauthenticated BasicCredential. The signature feasibility probe is not a specified enrollment protocol.
2. **Owner policy and forks:** authenticate the relation between original owner, application revision, MLS group/epoch, roster and predecessor. Validate staged transitions before merging. Serialize owner membership changes, pause on conflicting/missing predecessors and keep truthful per-device pending status. MLS acceptance alone is insufficient.
3. **Durable progress:** sender ratchet advancement plus exact ciphertext outbox must be committed before transmission; receiver ratchet/dedup plus message history before durable ACK. Current one-file JSON transactions cannot just be combined with a separately persisted provider and called atomic. The abrupt-exit experiment intentionally demonstrates why.
4. **Secret retention:** current-user DPAPI protects fixture bytes under the [Windows user-credential model](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata), not against same-user malware, rollback or old-key retention. Snapshot serialization and provider memory may retain copies. Never back up live ratchet state alongside ordinary exact-byte history backups and claim old-key deletion. A protected store, authenticated integrity, bounded state, transactional recovery and an explicit deletion/backup policy require design and fault tests. See [provider persistence requirements](https://book.openmls.tech/user_manual/persistence.html).
5. **Recovery/availability:** choose bounds for retained commit chains, skipped generations, offline duration and pending payloads. If a required transition is irretrievably lost, require owner-approved fresh rejoin; no cloud rescue, automatic identity reset or restoration of an old active ratchet. Keep historical messages readable without exporting old secrets to new members.
6. **Files and history:** no attachment encryption/streaming/resume protocol is qualified. Existing saved history stays plaintext; MLS does not retroactively encrypt it. No claim that all group data is E2EE until each applicable payload path is reviewed.
7. **Migration and versions:** explicit coordinated member upgrade, identity-bound capability negotiation, validated copy-first metadata migration and no fallback to legacy plaintext/application payload mode. Production version/schema identifiers remain unallocated. Do not copy fixture format 1 into history schema 4.
8. **Independent validation:** full official vectors, independently run cross-provider interoperability, malicious-input fuzzing, broad fault injection, secret-erasure review, physical multi-PC/offline/rejoin and packaged upgrade tests remain NOT TESTED. One public vector and successful self-provider scenarios are not certification.

## Comparison with current authenticated TLS groups

| Aspect | Current Lymora | Possible MLS integration |
|---|---|---|
| Runtime internet service | None | None required; commit delivery/recovery still needed locally |
| Transport/identities | Explicit pairing, pinned TLS 1.3, signed owner membership | Preserve these; add authenticated MLS credential/epoch association |
| Group payload key lifecycle | Per-recipient TLS fan-out; no application group ratchet | Provider-managed epoch and sender ratchets if safely integrated |
| Owner authorization | Existing signed revisions | Still application policy; MLS alone permits member commits |
| Offline operation | Current pending/retry behavior | Adds ordered commit-chain retention, stale epoch policy and rejoin recovery |
| Removal | Applied revisions gate future activity; offline notification remains asynchronous | Key transition can exclude removed clients from new epochs; same offline/global-revocation limitation |
| Persistence | JSON history and outbox, with checked management transactions | Additional protected ratchet-state/history/outbox commit boundary and anti-reuse requirements |
| Windows/build cost | Existing Go/Electron toolchain | Demonstrated candidate adds Rust/MSVC build and owned helper packaging/lifecycle |
| Security maintenance | Existing TLS/pairing/application review | Adds provider/transitive advisories, key deletion, forks, credential and integration audits |
| Migration | Current version | Coordinated opt-in group upgrade; no transparent downgrade or in-place assumptions |

No cost estimate in engineer-days is reliable until the storage/ownership design is settled. Relative implementation and operational complexity is substantially higher. The measured cryptographic cost is not the main blocker for groups up to 32 members.

## Conditional phased plan: no integration authorized

The positive Windows/offline/Go results support further design **if the product chooses application-level group ratcheting**. They do not support direct production enablement.

1. **Design only, next approval gate:** settle the user threat model and benefit over present TLS; review identity/owner/epoch association, commit sequencing, file coverage and a crash-safe protected-store/history/outbox design. Select a provider/bridge only after resolving dependency/advisory and licensing gates. If JSON requirements cannot support safe key progress/deletion, present the tradeoff rather than silently changing the database.
2. **Separate integration approval:** implement the approved boundary in a disabled development mode using synthetic profiles, with complete I/O/process-exit fault matrix and external vectors/interoperability. No production negotiation or user migration by default.
3. **Separate migration/pilot approval:** copy-first history migration with exact-byte preservation, coordinated opt-in test groups, unsupported-version refusal, physical Windows multi-PC/rejoin/recovery and independent security review. Old active ratchet rollback is not an acceptable recovery shortcut.
4. **Separate release approval:** only after the previous gates pass, review truthful UI/security wording, installer packaging, operational recovery and release evidence. Do not auto-enable on legacy groups or start S05 as part of this work.

## Verification record

| Command/check | Result |
|---|---|
| `research/s04-mls/run.ps1 test` | PASS **16/16** scenario tests, debug; final log `.build/s04-mls-cargo-test-final.log` |
| `research/s04-mls/run.ps1 build` | PASS native Windows x64 release helper; not an installer |
| `research/s04-mls/run.ps1 measure` | PASS **2** release measurement scenarios; `.build/s04-mls-release-measure.log` |
| `research/s04-mls/run.ps1 fmt` | PASS after formatting |
| `research/s04-mls/run.ps1 clippy` | PASS all prototype targets with `-D warnings` |
| `go vet ./...` in `research/s04-mls/bridge` | PASS after using a public session DTO instead of copying a lock-containing production Session |
| `go test ./... -count=1 -v -timeout=120s` in bridge | PASS **4/4**, including actual child restart/kill and existing TLS/pairing APIs; `.build/s04-mls-go-bridge-final.log` |
| `go test -p 1 ./... -count=1 -timeout=180s` in unchanged production `backend-go` | PASS all packages, including architecture/security/storage/groups/S03; `.build/s04-mls-production-regression.log` |
| Dependency/license/advisory inventory | Completed with limitations above; not a clean audit |
| Product source/manifests comparison, local doc links, `git diff --check` | PASS; production source/manifests unchanged |

Initial prototype compilation needed a Rust trait-import fix and the public Welcome extraction API. The initial PowerShell wrapper also needed correct MSVC quoting/native-output handling. These were research-only defects, corrected before the final runs; no production assertions/timeouts were relaxed. Frontend/Electron/installer suites were not rerun because their code and manifests did not change; prior S04 evidence remains in [hardening results](s04-group-security-results.md), including the unrelated versioning fixture failure (17/18). Race detection, full crash/power-loss matrix and installed-user migration were not performed.

**Current progress:** F37 defect fixed; S01 verified; S02 implemented; S03 implemented; S04 hardening committed plus isolated MLS feasibility completed, **F04 still PARTIAL**. Counts unchanged: **5 implemented, 23 partial, 9 missing, 0 broken**. No production MLS-based encryption claim is justified. Stop here for owner review; no S05 or automatic production integration.
