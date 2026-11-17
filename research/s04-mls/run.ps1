param(
    [ValidateSet('fetch', 'lock', 'test', 'measure', 'build', 'metadata', 'fmt', 'format', 'clippy')]
    [string]$Action = 'test'
)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$toolRoot = Join-Path $repoRoot '.build/s04-mls-tools'
$env:RUSTUP_HOME = Join-Path $toolRoot 'rustup'
$env:CARGO_HOME = Join-Path $toolRoot 'cargo'
$env:CARGO_TARGET_DIR = Join-Path $repoRoot '.build/s04-mls-target'
$env:PATH = (Join-Path $env:CARGO_HOME 'bin') + ';' + $env:PATH
$env:RUSTUP_TOOLCHAIN = '1.94.0-x86_64-pc-windows-msvc'
$cargoPath = Join-Path $env:CARGO_HOME 'bin/cargo.exe'
if (-not (Test-Path -LiteralPath $cargoPath)) { throw 'Workspace Rust toolchain is absent; see README. No automatic installation.' }
$vsTool = 'C:\Program Files\Microsoft Visual Studio\18\Community\Common7\Tools\VsDevCmd.bat'
if (-not (Test-Path -LiteralPath $vsTool)) { throw 'Configure the installed MSVC environment before running this prototype.' }
# Import compiler variables only into this child PowerShell; no machine/user PATH edits.
$vsEnvironment = & $env:COMSPEC /d /c "call `"$vsTool`" -arch=x64 -host_arch=x64 >nul && set"
if ($LASTEXITCODE -ne 0) { throw 'Could not initialize MSVC environment' }
foreach ($entry in $vsEnvironment) {
    if ($entry -match '^([^=][^=]*)=(.*)$') { [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process') }
}
$manifest = Join-Path $PSScriptRoot 'Cargo.toml'
$cargoArguments = switch ($Action) {
    'fetch' { 'fetch --manifest-path "' + $manifest + '" --locked' }
    'lock' { 'generate-lockfile --manifest-path "' + $manifest + '" --offline' }
    'test' { 'test --manifest-path "' + $manifest + '" --locked --offline -- --test-threads=1 --nocapture' }
    'measure' { 'test --manifest-path "' + $manifest + '" --locked --offline --release --test scenarios measure_ -- --test-threads=1 --nocapture' }
    'build' { 'build --manifest-path "' + $manifest + '" --locked --offline --release' }
    'metadata' { 'metadata --manifest-path "' + $manifest + '" --locked --offline --format-version 1' }
    'fmt' { 'fmt --manifest-path "' + $manifest + '" -- --check' }
    'format' { 'fmt --manifest-path "' + $manifest + '"' }
    'clippy' { 'clippy --manifest-path "' + $manifest + '" --locked --offline --all-targets -- -D warnings' }
}
# Cargo writes ordinary progress to stderr. Drain both streams asynchronously;
# Windows PowerShell must not mistake that progress for a native failure.
$cargoStart = New-Object System.Diagnostics.ProcessStartInfo
$cargoStart.FileName = $cargoPath
$cargoStart.Arguments = $cargoArguments
$cargoStart.UseShellExecute = $false
$cargoStart.CreateNoWindow = $true
$cargoStart.RedirectStandardOutput = $true
$cargoStart.RedirectStandardError = $true
$cargoProcess = New-Object System.Diagnostics.Process
$cargoProcess.StartInfo = $cargoStart
[void]$cargoProcess.Start()
$cargoOutput = $cargoProcess.StandardOutput.ReadToEndAsync()
$cargoErrors = $cargoProcess.StandardError.ReadToEndAsync()
$cargoProcess.WaitForExit()
$outputText = $cargoOutput.GetAwaiter().GetResult()
$errorText = $cargoErrors.GetAwaiter().GetResult()
if ($outputText) { Write-Output $outputText }
if ($errorText) { Write-Output $errorText }
exit $cargoProcess.ExitCode
