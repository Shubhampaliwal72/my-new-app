import { useRef, useState } from 'react';
import { Download, Loader2, ShieldCheck, Upload } from 'lucide-react';
import { BackendHttpClient } from '../../services/httpClient';
import { errorMessage } from '../../types/guards';

type BackupReply = { archive: string; format: 'lymora-backup-v1' };
type RestoreReply = { messages: number; attachments: number; changed: boolean };
const http = new BackendHttpClient();
const maxBackupBytes = 256 * 1024 * 1024;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

export default function UserBackupSection() {
  const input = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const passwordLength = Array.from(password).length;
  const passwordValid = passwordLength >= 12 && passwordLength <= 1024;

  const exportBackup = async () => {
    setBusy(true); setError(''); setStatus('');
    try {
      const result = await http.request<BackupReply>('/api/user-backup', { method: 'POST', body: JSON.stringify({ action: 'export', password }) }, 120000);
      if (result.format !== 'lymora-backup-v1' || typeof result.archive !== 'string') throw new Error('The backup response was invalid.');
      const binary = atob(result.archive); const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.lymora.backup' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `lymora-backup-${new Date().toISOString().slice(0, 10)}.lymora`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000); setStatus('Encrypted backup created. Store the file and password separately; the password cannot be recovered.');
    } catch (failure) { setError(errorMessage(failure, 'Could not create the backup.')); }
    finally { setBusy(false); }
  };

  const restoreBackup = async () => {
    if (!file || !window.confirm('Merge this backup into the current history? Existing identity and device trust remain unchanged. Conflicting records are rejected; imported group conversations without current local authorization remain read-only.')) return;
    setBusy(true); setError(''); setStatus('');
    try {
      if (file.size > maxBackupBytes) throw new Error('Backup file exceeds the 256 MiB limit.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await http.request<RestoreReply>('/api/user-backup', { method: 'POST', body: JSON.stringify({ action: 'restore', password, archive: toBase64(bytes) }) }, 180000);
      setStatus(!result.changed ? 'This backup was already present; no duplicate records were added.' : `Merged ${result.messages} message${result.messages === 1 ? '' : 's'} and restored ${result.attachments} attachment${result.attachments === 1 ? '' : 's'}. Your identity and current device-trust decisions were preserved.`);
      setFile(null); if (input.current) input.current.value = '';
    } catch (failure) { setError(errorMessage(failure, 'Restore failed. Your existing history was preserved.')); }
    finally { setBusy(false); }
  };

  return <section className="user-backup-section" aria-labelledby="user-backup-title">
    <div className="settings-section-heading"><h3 id="user-backup-title">Backup & restore</h3><p className="ui-muted">Create an encrypted offline copy of your conversations and attachments.</p></div>
    <label className="ui-field">Backup password<input type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} minLength={12} maxLength={1024} aria-describedby="backup-password-help"/><small id="backup-password-help">Use at least 12 characters. Lymora cannot recover a forgotten password.</small></label>
    <label className="ui-field">Confirm backup password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} maxLength={1024}/></label>
    <div className="ui-actions user-backup-actions"><button className="ui-button ui-primary" type="button" disabled={busy || !passwordValid || password!==confirmPassword} onClick={() => void exportBackup()}>{busy ? <Loader2 size={15} className="animate-spin"/> : <Download size={15}/>}Create encrypted backup</button><button className="ui-button" type="button" disabled={busy || !passwordValid} onClick={() => input.current?.click()}><Upload size={15}/>Choose backup</button><input ref={input} className="user-backup-file" type="file" accept=".lymora,application/vnd.lymora.backup" onChange={event => setFile(event.target.files?.[0] ?? null)}/>{file&&<><span className="user-backup-filename">{file.name}</span><button className="ui-button" type="button" disabled={busy} onClick={() => void restoreBackup()}>{busy ? <Loader2 size={15} className="animate-spin"/> : <ShieldCheck size={15}/>}Merge backup</button></>}</div>
    <p className="ui-muted user-backup-notice">Private identity keys, device-trust records, and security-operation ledgers are never included. Imported group histories without current local trust remain read-only. Restore merges records; it does not replace your current identity or trust settings.</p>
    {status&&<p role="status" className="user-backup-status">{status}</p>}{error&&<p role="alert" className="ui-error">{error}</p>}
  </section>;
}
