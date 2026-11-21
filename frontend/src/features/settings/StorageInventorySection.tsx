import { useEffect, useState } from 'react';
import { HardDrive, Loader2, RefreshCw, Save } from 'lucide-react';
import { BackendHttpClient } from '../../services/httpClient';
import { errorMessage } from '../../types/guards';

type Inventory = {
  files: number;
  bytes: number;
  referencedFiles: number;
  reviewCandidates: number;
  reviewCandidateBytes: number;
  unreadableEntries: number;
};

const http = new BackendHttpClient();
const validCount = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const validBytes = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const mebibyte = 1024 * 1024;
const maximumLimitMiB = 1024 * 1024;
function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(size)} ${units[unit]}`;
}

export default function StorageInventorySection() {
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [limitMiB, setLimitMiB] = useState('0');
  const [storageLimitMiB, setStorageLimitMiB] = useState('0');
  const [policyBusy, setPolicyBusy] = useState(false);
  const [policyError, setPolicyError] = useState('');
  const [policyReady, setPolicyReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    void http.request<{ maxFileBytes: number; maxStorageBytes: number }>('/api/storage/attachments/policy').then(result => {
      if (!validBytes(result.maxFileBytes) || result.maxFileBytes > maximumLimitMiB * mebibyte || !validBytes(result.maxStorageBytes) || result.maxStorageBytes > maximumLimitMiB * mebibyte) throw new Error('The saved attachment limits are invalid.');
      if (mounted) { setLimitMiB(String(Math.floor(result.maxFileBytes / mebibyte))); setStorageLimitMiB(String(Math.floor(result.maxStorageBytes / mebibyte))); setPolicyReady(true); }
    }).catch(failure => {
      if (mounted) setPolicyError(errorMessage(failure, 'Could not read the attachment limits.'));
    });
    return () => { mounted = false; };
  }, []);

  const savePolicy = async () => {
    const value = Number(limitMiB);
    const total = Number(storageLimitMiB);
    if (!Number.isSafeInteger(value) || value < 0 || value > maximumLimitMiB || !Number.isSafeInteger(total) || total < 0 || total > maximumLimitMiB) {
      setPolicyError(`Enter whole-number limits from 0 to ${maximumLimitMiB} MiB.`);
      return;
    }
    setPolicyBusy(true); setPolicyError('');
    try {
      const result = await http.request<{ maxFileBytes: number; maxStorageBytes: number }>('/api/storage/attachments/policy', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ maxFileBytes: value * mebibyte, maxStorageBytes: total * mebibyte }),
      });
      if (!validBytes(result.maxFileBytes) || !validBytes(result.maxStorageBytes)) throw new Error('The saved attachment limits are invalid.');
      setLimitMiB(String(Math.floor(result.maxFileBytes / mebibyte)));
      setStorageLimitMiB(String(Math.floor(result.maxStorageBytes / mebibyte)));
    } catch (failure) { setPolicyError(errorMessage(failure, 'Could not save the attachment limits.')); }
    finally { setPolicyBusy(false); }
  };

  const refresh = async () => {
    setBusy(true); setError('');
    try {
      const result = await http.request<Inventory>('/api/storage/attachments');
      if (!validCount(result.files) || !validBytes(result.bytes) || !validCount(result.referencedFiles) || !validCount(result.reviewCandidates) || !validBytes(result.reviewCandidateBytes) || !validCount(result.unreadableEntries)) {
        throw new Error('The storage inventory response was invalid.');
      }
      setInventory(result);
    } catch (failure) { setError(errorMessage(failure, 'Could not inspect attachment storage.')); }
    finally { setBusy(false); }
  };

  return <section className="storage-inventory-section" aria-labelledby="storage-inventory-title">
    <div className="settings-section-heading">
      <h3 id="storage-inventory-title">Attachment storage</h3>
      <p className="ui-muted">Review local attachment usage. This check never changes files.</p>
    </div>
    <div className="storage-policy-editor">
      <label className="ui-field" htmlFor="attachment-limit-mib">Per-file upload and receive limit (MiB)
        <input id="attachment-limit-mib" type="number" min={0} max={maximumLimitMiB} step={1} value={limitMiB} disabled={!policyReady || policyBusy} onChange={event => setLimitMiB(event.target.value)} />
        <small>0 means no app-level per-file limit. This applies to new uploads and incoming files; existing attachments are unchanged. Free-space checks still apply.</small>
      </label>
      <label className="ui-field" htmlFor="attachment-storage-limit-mib">Total saved attachment limit (MiB)
        <input id="attachment-storage-limit-mib" type="number" min={0} max={maximumLimitMiB} step={1} value={storageLimitMiB} disabled={!policyReady || policyBusy} onChange={event => setStorageLimitMiB(event.target.value)} />
        <small>0 means unlimited. Counts saved attachment file bytes, including unreferenced files. Lowering this limit never removes files; new files are refused until usage is below it. Resumable partials use their separate budget.</small>
      </label>
      <div className="ui-actions">
        <button className="ui-button" type="button" onClick={() => void savePolicy()} disabled={!policyReady || policyBusy}>
          {policyBusy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          {policyBusy ? 'Saving…' : 'Save limits'}
        </button>
      </div>
      {policyError && <p role="alert" className="ui-error">{policyError}</p>}
    </div>
    <div className="ui-actions">
      <button className="ui-button" type="button" onClick={() => void refresh()} disabled={busy}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : inventory ? <RefreshCw size={15} /> : <HardDrive size={15} />}
        {busy ? 'Checking…' : inventory ? 'Refresh inventory' : 'Check storage'}
      </button>
    </div>
    {inventory && <dl className="storage-inventory-grid" aria-live="polite">
      <div><dt>Recognized attachments</dt><dd>{inventory.files} <span>{formatBytes(inventory.bytes)}</span></dd></div>
      <div><dt>Referenced by saved messages</dt><dd>{inventory.referencedFiles}</dd></div>
      <div><dt>Review candidates</dt><dd>{inventory.reviewCandidates} <span>{formatBytes(inventory.reviewCandidateBytes)}</span></dd></div>
      <div><dt>Incomplete or unreadable entries</dt><dd>{inventory.unreadableEntries}</dd></div>
    </dl>}
    {inventory && inventory.reviewCandidates > 0 && <p className="ui-muted storage-inventory-notice">A review candidate is only an attachment not referenced by the current message snapshot. It may still belong to retained transfers, backups, or recovery state. Lymora does not offer automatic cleanup here.</p>}
    {error && <p role="alert" className="ui-error">{error}</p>}
  </section>;
}
