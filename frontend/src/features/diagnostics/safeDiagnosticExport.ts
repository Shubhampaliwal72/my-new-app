import { isRecord } from '../../types/guards';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const safeKinds = new Set(['message', 'typing', 'file']);
const safeDirections = new Set(['sender', 'receiver']);
const safeTransports = new Set(['TCP', 'WebSocket']);

function finiteDuration(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 86_400_000
    ? Math.round(value * 1000) / 1000
    : undefined;
}

export function safeDiagnosticTimeline(value: unknown) {
  if (!isRecord(value)) return null;
  const kind = typeof value.kind === 'string' && safeKinds.has(value.kind) ? value.kind : undefined;
  const direction = typeof value.direction === 'string' && safeDirections.has(value.direction) ? value.direction : undefined;
  const transport = typeof value.transport === 'string' && safeTransports.has(value.transport) ? value.transport : undefined;
  const phases = Array.isArray(value.phases) ? value.phases.slice(-20).flatMap((phase) => {
    if (!isRecord(phase) || typeof phase.stage !== 'string' || !/^[a-z][a-z0-9_]{0,47}$/.test(phase.stage)) return [];
    const elapsedMs = finiteDuration(phase.elapsedMs);
    const durationMs = finiteDuration(phase.durationMs);
    if (elapsedMs === undefined) return [];
    return [{ stage: phase.stage, elapsedMs, ...(durationMs === undefined ? {} : { durationMs }) }];
  }) : [];
  const safeTimeline = {
    ...(typeof value.eventId === 'string' && uuidPattern.test(value.eventId) ? { eventId: value.eventId } : {}),
    ...(kind ? { kind } : {}),
    ...(direction ? { direction } : {}),
    ...(transport ? { transport } : {}),
    phases,
  };
  return safeTimeline.eventId || safeTimeline.kind || safeTimeline.direction || safeTimeline.transport || safeTimeline.phases.length > 0
    ? safeTimeline
    : null;
}

function safeSummary(value: unknown) {
  if (!isRecord(value)) return { available: false };
  const summary: Record<string, boolean | number> = { available: true };
  for (const key of ['backendReachable', 'udpBound', 'tcpBound', 'bindFailed', 'appearOffline', 'wsConnected']) {
    if (typeof value[key] === 'boolean') summary[key] = value[key];
  }
  for (const key of ['onlinePeersCount', 'allPeersCount', 'pooledConnectionsCount', 'wsConnectedClients', 'uptimeSeconds']) {
    if (typeof value[key] === 'number' && Number.isFinite(value[key]) && value[key] >= 0) summary[key] = Math.min(Math.floor(value[key]), 2_147_483_647);
  }
  return summary;
}

function safeElectronSummary(value: unknown) {
  if (!isRecord(value)) return { available: false };
  const websocket = isRecord(value.webSocket) ? value.webSocket : {};
  const notification = isRecord(value.notification) ? value.notification : {};
  const states = new Set(['not-started', 'connecting', 'open', 'stomp-connected', 'closed', 'failed']);
  return {
    available: true,
    ...(typeof notification.supported === 'boolean' ? { notificationsSupported: notification.supported } : {}),
    ...(typeof value.rendererVisible === 'boolean' ? { rendererVisible: value.rendererVisible } : {}),
    ...(typeof value.rendererDestroyed === 'boolean' ? { rendererDestroyed: value.rendererDestroyed } : {}),
    ...(typeof websocket.state === 'string' && states.has(websocket.state) ? { webSocketState: websocket.state } : {}),
  };
}

function safeTimelines(...values: unknown[]) {
  const seen = new Set<string>();
  const output: ReturnType<typeof safeDiagnosticTimeline>[] = [];
  for (const value of values) {
    if (!Array.isArray(value)) continue;
    for (const item of value.slice(-20)) {
      const timeline = safeDiagnosticTimeline(item);
      if (!timeline) continue;
      const identity = timeline.eventId
        ? `${timeline.eventId}:${timeline.direction || ''}:${timeline.transport || ''}`
        : JSON.stringify(timeline);
      if (seen.has(identity)) continue;
      seen.add(identity);
      output.push(timeline);
    }
  }
  return output.slice(-20);
}

/** Allowlisted clipboard payload: raw addresses, names, IDs, errors and paths never pass through. */
export function createSafeDiagnosticExport(input: {
  backend: unknown;
  timings: unknown;
  renderer: unknown;
  electron: unknown;
}) {
  const timingRecord = isRecord(input.timings) ? input.timings : {};
  const rendererRecord = isRecord(input.renderer) ? input.renderer : {};
  return {
    schemaVersion: 1,
    measurement: 'MEASURED local durations; two-PC root cause NOT VERIFIED',
    backend: safeSummary(input.backend),
    eventTimelines: safeTimelines(
      isRecord(input.backend) ? input.backend.eventTimelines : undefined,
      timingRecord.eventTimelines,
      rendererRecord.eventTimelines,
    ),
    renderer: { clock: 'performance.now (local monotonic durations)', oneWayTransit: 'NOT VERIFIED' },
    electron: safeElectronSummary(input.electron),
    notes: [
      'Addresses, device names, message contents, file paths, raw errors and notification details are excluded.',
      'Event IDs are included only when they match a UUID; do not subtract timestamps between PCs.',
      'ACK received is current protocol behavior; it does not establish durable storage.',
      'Electron show event does not prove a visible Windows toast.',
    ],
  };
}
