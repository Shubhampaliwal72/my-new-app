import type { ChildProcess } from 'node:child_process';
import type { BackendEndpoint } from '../../shared/backend-endpoint';

export function waitForReady(child: ChildProcess, timeoutMs = 15000, expectedDeviceId?: string): Promise<BackendEndpoint> {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => finish(new Error('Lymora could not start its messaging service. Please try again.')), timeoutMs);
    const finish = (error?: Error, endpoint?: BackendEndpoint) => {
      clearTimeout(timer); child.stdout?.off('data', data); child.off('error', failed); child.off('close', exited);
      if (error) reject(error); else resolve(endpoint!);
    };
    const failed = () => finish(new Error('Lymora could not open its messaging service. Please try again.'));
    const exited = () => finish(new Error('The messaging service stopped while starting. Please try again.'));
    const data = (chunk: Buffer) => {
      buffer += chunk.toString();
      if (buffer.length > 65536) { finish(new Error('The messaging service sent an invalid startup response.')); return; }
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim(); buffer = buffer.slice(newline + 1);
        if (line === 'LYMORA_START_ERROR DATA_IN_USE') { finish(new Error('Another Lymora window is using your chats. Close it, then try again.')); return; }
        if (line === 'LYMORA_START_ERROR DEVICE_TRUST_UNREADABLE') { finish(new Error('Lymora could not safely open or migrate saved device trust. Close Lymora and preserve a copy of the entire user-data folder, including security files and trust backups. Check file access and use a compatible Lymora version; do not reset device keys or downgrade the trust file to bypass this error.')); return; }
        if (line === 'LYMORA_START_ERROR HISTORY_UNREADABLE') { finish(new Error('Lymora could not read or safely back up your saved history. The original history has not been changed. Close Lymora and preserve a copy of the data folder before restoring a known-good backup or correcting file access. Recovery steps: docs/history-recovery.md.')); return; }
        if (line === 'LYMORA_START_ERROR HISTORY_SCHEMA_UNSUPPORTED') { finish(new Error('Your saved history uses a version this Lymora cannot open. The original history has not been changed. Use the compatible Lymora version that created it, or close Lymora and preserve the data folder before restoring a compatible backup. Recovery steps: docs/history-recovery.md.')); return; }
        if (!line.startsWith('LYMORA_READY ')) continue;
        try {
          const row = JSON.parse(line.slice('LYMORA_READY '.length)) as BackendEndpoint;
          const security = row as BackendEndpoint & { secureProtocol?: number; deviceId?: string };
          if (expectedDeviceId && (security.secureProtocol !== 3 || security.deviceId !== expectedDeviceId)) { finish(new Error('The messaging service is outdated or has a different device identity. Rebuild and update the complete Lymora application.')); return; }
          if (row.pid !== child.pid || ![row.httpPort, row.tcpPort].every(port => Number.isInteger(port) && port > 0 && port <= 65535) || !Number.isInteger(row.discoveryPort) || row.discoveryPort < 0 || row.discoveryPort > 65535) throw new Error();
          finish(undefined, row); return;
        } catch { finish(new Error('The messaging service sent an invalid startup response.')); return; }
      }
    };
    child.stdout?.on('data', data); child.once('error', failed); child.once('close', exited);
  });
}
