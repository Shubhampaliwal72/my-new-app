# Review aid only: list dependency metadata and candidate RustSec entries.
# No semantic-version matching, reachability analysis or clean-audit claim.
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$outputRoot = Join-Path $repoRoot '.build'
$metadataPath = Join-Path $outputRoot 's04-mls-metadata.json'
$databaseRoot = Join-Path $outputRoot 's04-mls-advisory-db'
if (-not (Test-Path -LiteralPath $databaseRoot)) { throw 'Official RustSec checkout absent. Fetch separately; this script never downloads.' }
& (Join-Path $PSScriptRoot 'run.ps1') metadata | Set-Content -LiteralPath $metadataPath -Encoding UTF8
if ($LASTEXITCODE -ne 0) { throw 'Cargo metadata failed' }
$metadata = Get-Content -LiteralPath $metadataPath -Raw -Encoding UTF8 | ConvertFrom-Json
$inventory = @($metadata.packages | Select-Object name,version,license,source)
$inventory | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $outputRoot 's04-mls-dependency-inventory.json') -Encoding UTF8
$matchesForReview = @(foreach ($package in $metadata.packages) {
    $directory = Join-Path (Join-Path $databaseRoot 'crates') $package.name
    if (Test-Path -LiteralPath $directory) {
        foreach ($file in Get-ChildItem -LiteralPath $directory -Filter '*.md') {
            $text = Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8
            [PSCustomObject]@{
                package=$package.name
                version=$package.version
                advisory=$file.BaseName
                patched=([regex]::Match($text, '(?ms)^patched\s*=\s*(\[.*?\])').Groups[1].Value)
                unaffected=([regex]::Match($text, '(?ms)^unaffected\s*=\s*(\[.*?\])').Groups[1].Value)
                informational=([regex]::Match($text, '(?m)^informational\s*=.*$').Value)
                withdrawn=([regex]::Match($text, '(?m)^withdrawn\s*=.*$').Value)
            }
        }
    }
})
$matchesForReview | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $outputRoot 's04-mls-advisory-matches.json') -Encoding UTF8
$revision = & git -C $databaseRoot rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Cannot identify advisory revision' }
Write-Output "Package records: $($inventory.Count); candidate advisory/version pairs: $($matchesForReview.Count); RustSec revision: $revision"
Write-Output 'Review version ranges and active call paths manually. Matches are not findings by themselves.'
