# Duplicate device entries and missing typing

Historical build evidence: the installer at the same filename has since been replaced by [the clear-chat/interface follow-up](UI_CLEAR_CHAT_REFRESH.md). Use its latest artifact hashes.

MEASURED: the already-running installed local backend returned two rows for `DESKTOP-5NKG9H7`, both on TCP port 8889: `10.65.90.40:8889` ONLINE and `172.20.10.4:8889` OFFLINE. This matches the screenshot. The app was inspected read-only and kept running.

The peer registry retained old addresses, and the renderer merged complete peer snapshots into its previous list forever. TCP liveness updates also erased the discovered hostname when their smaller payload omitted it. Together these left old/new address records for the same discovered device.

The typing cleanup used display names as well as endpoints. An offline row with the live device's name could erase that device's typing indicator whenever a peer snapshot arrived. The actual renderer reproduces this: typing appears, then a snapshot containing the offline address clears it. This is a verified local UI defect; physical-PC confirmation of this repaired build still requires installing it.

## Changes

- Preserve discovered hostname on partial TCP updates. Present one preferred address for a discovered hostname/listening-port group with at most one live endpoint. Keep raw historical address records, expose retired addresses as optional `aliases` in the local peer DTO, and resolve them to the live route. Two simultaneously live endpoints and separate listening ports remain distinct; equal friendly names alone do not merge devices.
- Replace full renderer peer snapshots rather than retaining unlisted rows forever. Reconcile address aliases and protect newer socket liveness from an older HTTP snapshot.
- Match typing to the canonical endpoint, and clear it by endpoint/alias rather than shared display name. A stale offline alias cannot suppress or clear the live peer. Counters and existing three-/five-second timers remain.
- Keep one increasing typing-counter stream across address/chat changes. Every peer receives an increasing subsequence; a new address cannot restart below the stopped event already received by that device.
- Preserve conversation history across retired addresses, retarget an already-open chat, and apply read/clear to exact aliases. Clearing this device does not clear a different IP sharing its textual prefix. Initial sends and recovered messages use the canonical peer lane.

The peer TCP/UDP protocol remains v2. Existing golden files are unchanged. The local HTTP/WS peer DTO gains only an optional `aliases` string array; existing clients can ignore it. Notification implementation is unchanged; the user reports it is working. This is a targeted follow-up to 3A, not the 3B transport or 3C lifecycle redesign.

## Evidence

| Regression | Before | After |
| --- | --- | --- |
| Actual renderer shows duplicate online/offline rows | [Failure](peer-typing-evidence/duplicates-before.txt) | [Final pass](peer-typing-evidence/duplicates-final.txt) |
| Peer refresh erases the live typing indicator | [Failure](peer-typing-evidence/typing-before.txt) | [Final pass](peer-typing-evidence/typing-final.txt) |
| Typing counter restarts after address change | [Failure](peer-typing-evidence/counters-before.txt) | [Pass](peer-typing-evidence/counters-after.txt) |
| Backend identity, hostname preservation, history | [Failures](peer-typing-evidence/backend-before.txt) | [Passes](peer-typing-evidence/backend-after-final.txt) |
| Go format/vet/build/tests, including architecture/contracts | | [Output](peer-typing-evidence/go-checks.txt) |
| Frontend typechecks, peer/typing/history unit tests, composer tests | | [Output](peer-typing-evidence/frontend-checks.txt) |

The renderer harness now uses an ephemeral loopback port and rewrites only that port in a test copy of the compiled preload. It does not connect to, stop or alter the installed app on 8085. Both explicit renderer regressions fail before the fix and pass after it. Backend checks also cover legacy records missing hostname, preserving distinct devices, routing old aliases, retaining history, and reading/clearing only the correct device.

No physical-PC typing latency, hardware-identity guarantee for cloned hostnames, or race-detector result is claimed. Ambiguous multiple live endpoints remain separate. The previous 3B/3C checkpoint gates remain in place.

## Final build and verification

MEASURED: runtime commits `5ae6326` and `6a136ea`; the final `build-exe.bat` run completed with EXIT 0. [Final build output](peer-typing-evidence/build-exe.txt), [verified source/binary manifests and hashes](peer-typing-evidence/artifacts.json), [packaging guard](peer-typing-evidence/packaging-guard.txt). The earlier build log is retained as an initial build, before the extra counter correction; it is not the delivered artifact.

Installer: [Lymora LAN-Setup-1.0.0.exe](../electron/dist-installer/Lymora%20LAN-Setup-1.0.0.exe), 74,931,340 bytes. SHA-256: `8043dce85feed89bdbd4afe285d73d1be8fdbcf833a91602f55137c8662bf1b8`.

Go format/vet/build/tests and architecture/contracts pass, as do frontend and test typechecks, 29 frontend tests, composer checks, four Electron/package tests, the full hidden renderer smoke and both explicit screenshot regressions. [Post-commit Go output](peer-typing-evidence/counter-go-postcommit.txt), [frontend output](peer-typing-evidence/frontend-checks.txt), [Electron tests](peer-typing-evidence/electron-checks.txt), [packaged renderer smoke](peer-typing-evidence/packaged-renderer-smoke.txt). All existing golden files are unchanged from `3333c65`. The final documentation commit is additionally checked with output in ignored `.codex-backup/peer-typing-final-check.txt`.

To apply: quit the old app from the tray on both PCs, install this same rebuilt installer on both, then reopen. Check that `DESKTOP-5NKG9H7` appears once, typing remains visible through peer refreshes, and stopped typing clears normally. The currently installed application was not replaced or stopped during this work. The pre-existing untracked `frontend/package-lock.json` was preserved and not included in the fix commits.
