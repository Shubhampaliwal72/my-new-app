$ErrorActionPreference = 'Stop'
$workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$fixture = Join-Path $workspace ('.codex-backup\cleanup-test-' + [guid]::NewGuid().ToString('N'))
$outside = Join-Path $fixture 'unrelated'
$owned = Join-Path $fixture 'Lymora LAN'
New-Item -ItemType Directory -Path $outside, $owned -Force | Out-Null
. (Join-Path $PSScriptRoot '..\scripts\uninstall-cleanup.ps1') -InstallDirectory (Join-Path $fixture 'install')
function Assert-True($Value, [string]$Message) { if (-not $Value) { throw $Message } }
try {
    Set-Content -LiteralPath (Join-Path $outside 'keep.txt') -Value 'keep'
    New-Item -ItemType Directory -Path (Join-Path $owned 'Cache') -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $owned 'history.json') -Value 'history'
    Set-Content -LiteralPath (Join-Path $owned 'access-preferences.json') -Value 'preferences'
    Set-Content -LiteralPath (Join-Path $owned 'launch.log') -Value 'log'
    Set-Content -LiteralPath (Join-Path $owned 'Cache\cache.txt') -Value 'cache'
    Remove-LymoraLocalFiles $owned $false
    Assert-True (Test-Path -LiteralPath (Join-Path $owned 'history.json')) 'Cache cleanup removed history.'
    Assert-True (Test-Path -LiteralPath (Join-Path $owned 'access-preferences.json')) 'Default cleanup removed preferences.'
    Assert-True (-not (Test-Path -LiteralPath (Join-Path $owned 'Cache'))) 'Default cleanup left cache.'
    Assert-True (-not (Test-Path -LiteralPath (Join-Path $owned 'launch.log'))) 'Default cleanup left launch log.'
    $rejected = $false
    try { Remove-LymoraOwnedTree $outside $owned } catch { $rejected = $true }
    Assert-True $rejected 'Cleanup accepted a path outside the app root.'
    New-Item -ItemType Junction -Path (Join-Path $owned 'linked') -Target $outside | Out-Null
    Remove-LymoraLocalFiles $owned $true
    Assert-True (-not (Test-Path -LiteralPath $owned)) 'Opt-in deletion left ordinary app data.'
    Assert-True (Test-Path -LiteralPath (Join-Path $outside 'keep.txt')) 'Cleanup followed a junction into unrelated files.'
    New-Item -ItemType Junction -Path $owned -Target $outside | Out-Null
    $rejected = $false
    try { Remove-LymoraOwnedTree $owned $owned } catch { $rejected = $true }
    Assert-True $rejected 'A replaced application root was accepted.'
    [IO.Directory]::Delete($owned)
    $exe = Join-Path $fixture 'install\Lymora LAN.exe'
    Assert-True (Test-LymoraStartupTarget ('"' + $exe + '" --hidden') $exe) 'Valid quoted startup target not recognized.'
    Assert-True (-not (Test-LymoraStartupTarget '"C:\Other\Lymora LAN.exe"' $exe)) 'Another installation would lose startup.'
    Assert-True (-not (Test-LymoraStartupTarget ('"' + $exe + '.other"') $exe)) 'Partial executable match accepted.'
    # Shadow firewall commands: this test never reads or changes the real firewall.
    $script:removed = @()
    function Get-NetFirewallRule { param($PolicyStore) @([pscustomobject]@{DisplayName='Lymora LAN TCP Messaging';Program=(Join-Path $fixture 'install\resources\backend\messenger-backend.exe');Id=1},[pscustomobject]@{DisplayName='Lymora LAN TCP Messaging';Program='C:\Other\messenger-backend.exe';Id=2},[pscustomobject]@{DisplayName='Other application';Program=(Join-Path $fixture 'install\resources\backend\messenger-backend.exe');Id=3}) }
    function Get-NetFirewallApplicationFilter { param([Parameter(ValueFromPipeline=$true)]$Rule) process { [pscustomobject]@{Program=$Rule.Program} } }
    function Remove-NetFirewallRule { param([Parameter(ValueFromPipeline=$true)]$Rule) process { $script:removed += $Rule.Id } }
    Remove-LymoraFirewall (Join-Path $fixture 'install')
    Assert-True ($script:removed.Count -eq 1 -and $script:removed[0] -eq 1) 'Firewall cleanup removed another installation or unrelated rule.'
    Write-Output 'Cleanup boundary, preserved history, explicit deletion, junction safety, startup and firewall ownership checks passed.'
} finally {
    $resolved = [IO.Path]::GetFullPath($fixture)
    Assert-True ($resolved.StartsWith((Join-Path $workspace '.codex-backup\'), [StringComparison]::OrdinalIgnoreCase)) 'Invalid fixture cleanup path.'
    if (Test-Path -LiteralPath $owned) {
        $item = Get-Item -LiteralPath $owned -Force
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { [IO.Directory]::Delete($owned) }
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
