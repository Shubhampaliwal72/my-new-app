import assert from 'node:assert/strict';
import test from 'node:test';
import { createSafeDiagnosticExport, safeDiagnosticTimeline } from '../src/features/diagnostics/safeDiagnosticExport';

test('diagnostic export excludes addresses, names, paths, raw errors and nested observations', () => {
  const secret = 'PRIVATE-DO-NOT-EXPORT';
  const value = createSafeDiagnosticExport({
    backend: {
      tcpBound: true,
      onlinePeersCount: 2,
      hostname: secret,
      ipAddress: '192.0.2.4',
      lastSentTarget: secret,
      adapters: [{ name: secret, address: secret }],
      eventTimelines: [{
        eventId: '123e4567-e89b-12d3-a456-426614174000', kind: 'message', direction: 'sender', transport: 'TCP',
        target: secret, localAddress: secret, remoteAddress: secret, peerAddressesTried: [secret], errors: [secret],
        phases: [{ stage: 'ack_received', elapsedMs: 12.34567, durationMs: 3, detail: secret }],
      }],
      clientObservations: [{ detail: secret }],
    },
    timings: { eventTimelines: [{ eventId: '123e4567-e89b-12d3-a456-426614174000', kind: 'message', direction: 'sender', transport: 'TCP', phases: [] }], clientObservations: [{ detail: secret }] },
    renderer: { eventTimelines: [{ eventId: secret, target: secret, phases: [{ stage: secret, detail: secret }] }], lastErrors: [secret] },
    electron: { launchLogPath: secret, webSocket: { url: secret, state: 'stomp-connected', lastError: secret }, notification: { supported: true, recent: [{ detail: secret }] } },
  });

  const json = JSON.stringify(value);
  assert.equal(json.includes(secret), false);
  assert.equal(json.includes('192.0.2.4'), false);
  assert.equal(json.includes('launchLogPath'), false);
  assert.deepEqual(value.backend, { available: true, tcpBound: true, onlinePeersCount: 2 });
  assert.equal(value.eventTimelines.length, 1);
  assert.deepEqual(value.eventTimelines[0]!.phases, [{ stage: 'ack_received', elapsedMs: 12.346, durationMs: 3 }]);
  assert.deepEqual(value.electron, { available: true, notificationsSupported: true, webSocketState: 'stomp-connected' });
});

test('timeline export bounds fields and rejects arbitrary identifiers, phases and durations', () => {
  const result = safeDiagnosticTimeline({
    eventId: 'user supplied text', kind: 'private message', direction: 'target-name', transport: 'secret',
    phases: [
      { stage: 'valid_stage', elapsedMs: 10, detail: 'hidden' },
      { stage: 'invalid stage with spaces', elapsedMs: 20 },
      { stage: 'too_large', elapsedMs: Number.MAX_VALUE },
    ],
    body: 'private chat', peerId: 'device-secret',
  });
  assert.deepEqual(result, { phases: [{ stage: 'valid_stage', elapsedMs: 10 }] });
});
