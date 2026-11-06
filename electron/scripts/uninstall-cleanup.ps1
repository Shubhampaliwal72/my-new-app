param(
    [Parameter(Mandatory = $true)][string]$InstallDirectory,
    [ValidateSet('0', '1')][string]$RemoveUserData = '0',
    [switch]$FirewallOnly
)

$ErrorActionPreference = 'Stop'

function Get-LymoraOwnedDirectories([string]$RoamingDirectory) {
    $root = [IO.Path]::GetFullPath($RoamingDirectory).TrimEnd('\')
    foreach ($name in @('lymoralan-desktop', 'Lymora LAN')) {
        $target = [IO.Path]::GetFullPath((Join-Path $root $name))
        if ([IO.Path]::GetDirectoryName($target) -ne $root) { throw 'Invalid application data path.' }
        $target
    }
}

function Remove-LymoraOwnedTree([string]$Target, [string]$AllowedRoot) {
    $targetPath = [IO.Path]::GetFullPath($Target).TrimEnd('\')
    $root = [IO.Path]::GetFullPath($AllowedRoot).TrimEnd('\')
    if ($targetPath -ne $root -and -not $targetPath.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Cleanup path escaped the application directory.' }
    if ((Test-Path -LiteralPath $root) -and ((Get-Item -LiteralPath $root -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'A linked application-data root was kept unchanged.' }
    if (-not (Test-Path -LiteralPath $targetPath)) { return }
    $item = Get-Item -LiteralPath $targetPath -Force
    # Never follow a junction or symlink, including a replaced application-data root.
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'A linked data directory was kept unchanged.' }
    if ($item.PSIsContainer) {
        foreach ($child in Get-ChildItem -LiteralPath $targetPath -Force) {
            if ($child.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                if ($child.PSIsContainer) { [IO.Directory]::Delete($child.FullName) } else { [IO.File]::Delete($child.FullName) }
            } else { Remove-LymoraOwnedTree $child.FullName $root }
        }
        [IO.Directory]::Delete($targetPath)
    } else { Remove-Item -LiteralPath $targetPath -Force }
}

function Test-LymoraStartupTarget([string]$Command, [string]$Executable) {
    $match = [regex]::Match($Command, '^\s*(?:"([^"]+)"|(\S+))')
    if (-not $match.Success) { return $false }
    $candidate = if ($match.Groups[1].Success) { $match.Groups[1].Value } else { $match.Groups[2].Value }
    return $candidate.Equals($Executable, [StringComparison]::OrdinalIgnoreCase)
}

function Remove-LymoraLocalFiles([string]$Directory, [bool]$DeleteData) {
    if ($DeleteData) { Remove-LymoraOwnedTree $Directory $Directory; return }
    foreach ($cache in @('Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'Crashpad', 'blob_storage')) {
        Remove-LymoraOwnedTree (Join-Path $Directory $cache) $Directory
    }
    Remove-LymoraOwnedTree (Join-Path $Directory 'launch.log') $Directory
}

function Remove-LymoraUpdaterCache([string]$LocalDirectory) {
    $root = [IO.Path]::GetFullPath($LocalDirectory).TrimEnd('\')
    # electron-builder stores a copy even when the app has no automatic updater.
    # This exact name follows electron/package.json's name, not the product title.
    $target = [IO.Path]::GetFullPath((Join-Path $root 'lymoralan-desktop-updater'))
    if ([IO.Path]::GetDirectoryName($target) -ne $root) { throw 'Invalid updater cache path.' }
    Remove-LymoraOwnedTree $target $root
}

function Remove-LymoraStartup([string]$Executable) {
    $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
    if (-not (Test-Path -LiteralPath $key)) { return }
    $values = Get-ItemProperty -LiteralPath $key
    foreach ($property in $values.PSObject.Properties) {
        if ($property.Value -is [string] -and (Test-LymoraStartupTarget $property.Value $Executable)) {
            Remove-ItemProperty -LiteralPath $key -Name $property.Name
        }
    }
}

function Remove-LymoraFirewall([string]$Directory) {
    $program = Join-Path $Directory 'resources\backend\messenger-backend.exe'
    $names = @('Lymora LAN Backend UDP 8888', 'Lymora LAN Backend TCP 8889', 'Lymora LAN TCP Messaging', 'Lymora LAN UDP Discovery', 'Lymora LAN Outbound TCP', 'Lymora LAN Outbound UDP')
    $rules = @(Get-NetFirewallRule -PolicyStore PersistentStore | Where-Object { $_.DisplayName -in $names })
    foreach ($rule in $rules) {
        $filters = @($rule | Get-NetFirewallApplicationFilter)
        $owned = @($filters | Where-Object { $_.Program -and $_.Program.Trim('"').Equals($program, [StringComparison]::OrdinalIgnoreCase) })
        if ($owned.Count) { $rule | Remove-NetFirewallRule }
        else { Write-Warning "Kept a legacy or unrelated rule not bound to this installation: $($rule.DisplayName)" }
    }
}

function Invoke-LymoraCleanup {
    $directory = [IO.Path]::GetFullPath($InstallDirectory).TrimEnd('\')
    if (-not [IO.Path]::IsPathRooted($InstallDirectory) -or $directory -eq [IO.Path]::GetPathRoot($directory).TrimEnd('\')) { throw 'Invalid installation path.' }
    $failed = $false
    if (-not $FirewallOnly) {
        try { Remove-LymoraStartup (Join-Path $directory 'Lymora LAN.exe') } catch { Write-Warning 'Could not remove the startup entry.'; $failed = $true }
        $roaming = [Environment]::GetFolderPath('ApplicationData')
        foreach ($owned in Get-LymoraOwnedDirectories $roaming) {
            try {
                Remove-LymoraLocalFiles $owned ($RemoveUserData -eq '1')
            } catch { Write-Warning "Some local files were kept: $($_.Exception.Message)"; $failed = $true }
        }
        try {
            Remove-LymoraUpdaterCache ([Environment]::GetFolderPath('LocalApplicationData'))
        } catch { Write-Warning "Some installer cache files were kept: $($_.Exception.Message)"; $failed = $true }
    }
    try { Remove-LymoraFirewall $directory }
    catch {
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
        $admin = ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
        if (-not $admin -and -not $FirewallOnly) {
            try {
                $arguments = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $PSCommandPath + '"'), '-InstallDirectory', ('"' + $directory + '"'), '-FirewallOnly')
                $process = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $arguments -Verb RunAs -WindowStyle Hidden -Wait -PassThru
                if ($process.ExitCode -ne 0) { $failed = $true }
            } catch { Write-Warning 'Firewall cleanup was not approved or could not finish. Existing rules can be removed in Windows Firewall.'; $failed = $true }
        } else { Write-Warning 'Could not remove firewall rules for this installation.'; $failed = $true }
    }
    if ($failed) { return 2 }
    return 0
}

# Dot-sourcing exposes the functions to isolated tests without touching system state.
if ($MyInvocation.InvocationName -ne '.') { exit (Invoke-LymoraCleanup) }
