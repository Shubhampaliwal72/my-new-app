import { CONFIG } from '../config/env';

type UITrace = { eventId: string; kind: string; target: string; start: number; phases: Array<{stage: string; elapsedMs: number; detail?: string}> };
const traces: UITrace[] = [];
const errors: string[] = [];

export function newDiagnosticID() {return globalThis.crypto?.randomUUID?.() || ('event-'+Date.now()+'-'+Math.random().toString(36).slice(2));}
export function ensureUIEvent(eventId:string,kind:string,target:string) {if(!traces.some(t=>t.eventId===eventId))startUIEvent(eventId,kind,target);return eventId;}
export function startUIEvent(eventId: string, kind: string, target: string, start = performance.now()) {
  const trace: UITrace = {eventId, kind, target, start, phases: [{stage:'ui_send', elapsedMs:0}]};
  traces.push(trace);
  if (traces.length > 20) traces.shift();
  return eventId;
}
export function markUIEvent(eventId: string, stage: string, detail?: string) {
  const trace = [...traces].reverse().find(t => t.eventId === eventId);
  if (!trace) return;
  trace.phases.push({stage, elapsedMs: +(performance.now() - trace.start).toFixed(3), detail});
  if (trace.phases.length > 80) trace.phases.splice(1, 1);
}
export function uiElapsed(eventId: string) {
  const trace = [...traces].reverse().find(t => t.eventId === eventId);
  return trace ? performance.now() - trace.start : 0;
}
export function reportObservation(eventId: string, stage: string, durationMs: number, detail = '') {
  const body = {eventId, source:'renderer', stage, durationMs:Math.max(0,durationMs), detail};
  // Defer telemetry until the current event/paint scheduling work has returned.
  setTimeout(() => {
    const bridge = (window as any).electronAPI;
    const result = Promise.resolve().then(() => bridge?.invokeBackend
      ? bridge.invokeBackend('/api/diagnostics/events', {method:'POST', body})
      : fetch(`${CONFIG.backendUrl}/api/diagnostics/events`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(1500)}));
    Promise.resolve(result).catch((e: any) => {errors.push(String(e?.message || e)); if(errors.length>20)errors.shift();});
  }, 0);
}
export function observeSocketPayload(payload: any, destination: string, started: number) {
  if (!['/topic/messages','/topic/typing'].includes(destination)) return;
  const id = payload?.diagnosticId || payload?.id;
  if (!id) return;
  const kind = destination === '/topic/typing' ? 'typing' : 'message';
  const duration = performance.now() - started;
  if (!payload.outgoing) startUIEvent(id, kind, payload.senderPeerId || payload.peerId || payload.from || '', started);
  markUIEvent(id,'ui_received', 'STOMP frame parsed; cross-process transit is not measured');
  reportObservation(id,'ui_received',duration,'local WebSocket callback start -> JSON parsed; excludes one-way IPC/network transit');
}
export function rendererDiagnostics() {
  return {eventTimelines:traces.map(({start,...trace})=>trace),lastErrors:[...errors],clock:'performance.now (local monotonic durations)',oneWayTransit:'NOT VERIFIED'};
}
