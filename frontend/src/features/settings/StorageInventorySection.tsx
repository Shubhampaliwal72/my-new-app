import { useState } from 'react';
import { HardDrive, Loader2, RefreshCw } from 'lucide-react';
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
