import { execFile } from 'node:child_process';
import * as path from 'node:path';

export type PreviousBackend = { pid: number; executable: string; created: string; sid: string; currentSid: string };
function execute(file: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => execFile(file, args, { windowsHide: true, timeout: 6000, maxBuffer: 65536 }, (error, stdout) => error ? reject(error) : resolve(stdout)));
}
export function matchesInstallation(row: PreviousBackend, executable: string) {
  return Number.isSafeInteger(row.pid) && row.pid > 0 && row.pid !== process.pid && typeof row.executable === 'string' && path.resolve(row.executable).toLowerCase() === path.resolve(executable).toLowerCase() && !!row.sid && row.sid === row.currentSid && typeof row.created === 'string' && !!row.created;
}
export async function previousBackends(executable: string): Promise<PreviousBackend[]> {
  if (process.platform !== 'win32') return [];
  const script = "$ErrorActionPreference='Stop'; $sid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value; @(Get-CimInstance Win32_Process -Filter \"Name='messenger-backend.exe'\" | ForEach-Object { $owner=Invoke-CimMethod -InputObject $_ -MethodName GetOwnerSid; [pscustomobject]@{pid=[int]$_.ProcessId;executable=$_.ExecutablePath;created=$_.CreationDate.ToUniversalTime().ToString('o');sid=$owner.Sid;currentSid=$sid} }) | ConvertTo-Json -Compress";
  const result = JSON.parse((await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script])).trim() || '[]');
  return (Array.isArray(result) ? result : [result]).filter(row => matchesInstallation(row, executable));
}
export async function stopConfirmedPrevious(row: PreviousBackend, executable: string) {
  const live = (await previousBackends(executable)).find(candidate => candidate.pid === row.pid && candidate.created === row.created);
  if (!live) return; // Exited or PID reused: never terminate a different process.
  await execute('taskkill.exe', ['/PID', String(live.pid), '/T', '/F']);
}
