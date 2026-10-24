# Step 1 source inventory (MEASURED)

Two-level working tree; dependency contents and local backup excluded. Generated binaries remain local and ignored, not committed app sources.

```text
.gitignore
backend-go/
  app-config.json
  build-manifest.json
  characterization_test.go
  data/
  diagnostics.go
  go.mod
  main.go
  main_test.go
  messenger-backend
  messenger-backend.exe
  test-backend
  websocket_characterization_test.go
build-exe.bat
docs/
  baseline-inventory.json
  baseline-test-output.txt
  CURRENT_STATE.md
  step1-composer.txt
  step1-electron-tsc.txt
  step1-frontend-build.txt
  step1-frontend-lint.txt
  step1-go-build.txt
  step1-go-test.txt
  step1-observed-burst-gap.txt
  step1-packaging-inputs.txt
  step1-stage-backend.txt
  STEP1_RUNBOOK.md
  STEP1_VERIFICATION.md
electron/
  data/
  dist/
  dist-installer/
  electron-builder.cjs
  package-lock.json
  package.json
  resources/
  scripts/
  src/
  tsconfig.json
fix-firewall.bat
frontend/
  .next/
  dist/
  index.html
  out/
  package.json
  src/
  tsconfig.json
  vite.config.ts
metadata.json
NETWORK_DEBUGGING.md
package.json
README.md
scripts/
  build-backend.cjs
  build-inputs.cjs
  clean-build.cjs
  package-backend.bat
  package-backend.sh
  stage-backend.cjs
  verify-step1.cjs
test/
  composer_and_states.test.ts
```

Largest 15 current text files (includes lockfiles and captured command output):

| File | Lines |
| --- | ---: |
| electron/package-lock.json | 5289 |
| backend-go/main.go | 3852 |
| frontend/src/ChatPage.tsx | 3816 |
| electron/src/main.ts | 1860 |
| frontend/src/utils/hooks.ts | 745 |
| docs/step1-observed-burst-gap.txt | 707 |
| docs/step1-go-test.txt | 706 |
| frontend/src/services/api.ts | 539 |
| backend-go/main_test.go | 404 |
| README.md | 343 |
| docs/STEP1_VERIFICATION.md | 322 |
| frontend/src/services/stomp.ts | 320 |
| docs/CURRENT_STATE.md | 290 |
| backend-go/characterization_test.go | 289 |
| NETWORK_DEBUGGING.md | 264 |
