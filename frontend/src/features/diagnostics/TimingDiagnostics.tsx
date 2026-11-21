import { useState } from 'react';
import { readDesktopDiagnostics } from '../../integrations/electron/bridge';
import { readIndependentDiagnostics } from '../../services/backendFetch';
import { rendererDiagnostics } from '../../services/diagnostics';
import type { BackendDiagnostics, EventTimeline } from '../../types/diagnostics';
import { errorMessage } from '../../types/guards';
import { createSafeDiagnosticExport, safeDiagnosticTimeline } from './safeDiagnosticExport';

export default function TimingDiagnostics({ snapshot }: { snapshot: BackendDiagnostics | null }) {
  const [copyStatus, setCopyStatus] = useState('Copy diagnostics');
  const events: EventTimeline[] = snapshot?.eventTimelines || [];
  const copy = async () => {
    try {
      setCopyStatus('Collecting…');
      const [{ backend, timings }, electron] = await Promise.all([
        readIndependentDiagnostics(),
        readDesktopDiagnostics(),
      ]);
      const data = createSafeDiagnosticExport({ backend, timings, renderer: rendererDiagnostics(), electron });
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopyStatus('Copied');
    } catch (e: unknown) { setCopyStatus(`Copy failed: ${errorMessage(e)}`); }
  };
  return <section className="network-support-panel timing-diagnostics space-y-3">
    <div className="timing-heading">
      <h3 className="text-sm font-bold">Message and typing timings · last 20</h3>
      <button type="button" onClick={copy} className="ui-button">{copyStatus === 'Copy diagnostics' ? 'Copy safe summary' : copyStatus}</button>
    </div>
    <p className="text-xs opacity-70">Measured durations on this PC. Correlate event IDs across both PCs. Missing stages mean no observation; one-way network transit and visible Windows toasts are not verified.</p>
    {!events.length && <p className="text-xs opacity-70">No message or typing events measured yet.</p>}
    {[...events].reverse().map((event, index) => { const safeEvent = safeDiagnosticTimeline(event); if (!safeEvent) return null; return <details key={`${safeEvent.eventId || index}-${index}`} className="text-xs border-t border-slate-500/20 pt-2">
      <summary className="cursor-pointer break-all">{safeEvent.kind} · {safeEvent.direction} · {safeEvent.transport} · {safeEvent.eventId || 'event'} · {safeEvent.phases.at(-1)?.elapsedMs?.toFixed(3) ?? 0} ms</summary>
      <pre className="whitespace-pre-wrap break-all mt-2 max-h-80 overflow-y-auto">{JSON.stringify(safeEvent, null, 2)}</pre>
    </details>})}
    <p className="text-xs opacity-70">Copied summaries omit names, addresses, message text, paths, raw errors and notification details. Full local data is not copied.</p>
  </section>;
}
