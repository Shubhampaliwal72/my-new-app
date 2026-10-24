import React, { useState } from 'react';
import { CONFIG } from '../config/env';
import { messengerSocket } from '../services/socket';
import { rendererDiagnostics } from '../services/diagnostics';

export default function TimingDiagnostics({snapshot}: {snapshot: any}) {
  const [copyStatus,setCopyStatus]=useState('Copy diagnostics');
  const events: any[] = snapshot?.eventTimelines || [];
  const copy = async () => {
    try {
      setCopyStatus('Collecting…');
      const read = async (path:string) => {
        try {
          const response=await fetch(`${CONFIG.backendUrl}${path}`,{signal:AbortSignal.timeout(3000)});
          if(!response.ok)throw new Error(`HTTP ${response.status}`);
          return await response.json();
        } catch(e:any) {return {error:e.message,measurement:'NOT VERIFIED'};}
      };
      const [backend,timings,electron]=await Promise.all([
        read('/api/diagnostics'),read('/api/diagnostics/timings'),
        Promise.race([
          Promise.resolve().then(()=>(window as any).electronAPI?.getDiagnostics?.()).catch((e:any)=>({error:e.message})),
          new Promise(resolve=>setTimeout(()=>resolve({error:'Main diagnostics timed out after 3000ms'}),3000)),
        ]),
      ]);
      const data={schemaVersion:1,measurement:'MEASURED local durations; two-PC root cause NOT VERIFIED',backend,timings,renderer:{...rendererDiagnostics(),webSocket:messengerSocket.getDiagnosticState()},electron:electron || {status:'NOT VERIFIED: browser session'},notes:['Event IDs correlate the two PCs; do not subtract timestamps between processes or PCs.','ACK received is current protocol behavior; does not establish durable storage.','Electron show event does not prove a visible Windows toast.']};
      await navigator.clipboard.writeText(JSON.stringify(data,null,2));
      setCopyStatus('Copied');
    } catch(e:any) {setCopyStatus(`Copy failed: ${e.message}`);}
  };
  return <section className="p-5 rounded-3xl border border-slate-500/25 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-sm font-bold">Message and typing timings · last 20</h3>
      <button type="button" onClick={copy} className="px-3 py-1.5 rounded-xl border border-slate-500/30 text-xs">{copyStatus}</button>
    </div>
    <p className="text-xs opacity-70">Measured durations on this PC. Correlate event IDs across both PCs. Missing stages mean no observation; one-way network transit and visible Windows toasts are not verified.</p>
    {!events.length && <p className="text-xs opacity-70">No message or typing events measured yet.</p>}
    {[...events].reverse().map((event,index)=><details key={`${event.eventId}-${index}`} className="text-xs border-t border-slate-500/20 pt-2">
      <summary className="cursor-pointer break-all">{event.kind} · {event.direction} · {event.transport} · {event.eventId} · {event.phases?.at(-1)?.elapsedMs?.toFixed(3) ?? 0} ms</summary>
      <pre className="whitespace-pre-wrap break-all mt-2 max-h-80 overflow-y-auto">{JSON.stringify(event,null,2)}</pre>
    </details>)}
    <details className="text-xs"><summary className="cursor-pointer">UI and notification observations</summary><pre className="whitespace-pre-wrap break-all max-h-80 overflow-y-auto">{JSON.stringify(snapshot?.clientObservations || [],null,2)}</pre></details>
  </section>;
}
