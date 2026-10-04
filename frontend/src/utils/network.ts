export interface NetworkInterfaceDetail {
  name: string;
  address: string;
  family: string;
  internal: boolean;
  mac?: string;
  netmask?: string;
  cidr?: string | null;
  hasGateway?: boolean;
}

/**
 * Resolves available physical network interfaces reported by the operating system / Electron bridge,
 * filtering out loopback (127.0.0.1, ::1) and link-local (169.254.x.x) addresses.
 *
 * Runs cleanly without repetitive console spam.
 */
export async function resolveLocalIpv4(): Promise<NetworkInterfaceDetail[]> {
  const detectedList: NetworkInterfaceDetail[] = [];

  try {
    // 1. Check native Electron bridge if running inside desktop environment
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      const electronAPI = (window as any).electronAPI;

      // Try getAllAdapters first (which includes gateway and adapter names)
      if (typeof electronAPI.getAllAdapters === 'function') {
        try {
          const adapters = await electronAPI.getAllAdapters();
          if (Array.isArray(adapters) && adapters.length > 0) {
            for (const ad of adapters) {
              const ip = (ad.ip || '').trim();
              if (ip && ip !== '127.0.0.1' && ip !== '::1' && !ip.startsWith('169.254.')) {
                detectedList.push({
                  name: ad.name || 'Network Adapter',
                  address: ip,
                  family: ip.includes(':') ? 'IPv6' : 'IPv4',
                  internal: false,
                  hasGateway: !!ad.hasGateway,
                });
              }
            }
            if (detectedList.length > 0) {
              return detectedList;
            }
          }
        } catch {}
      }

      // Try getNetworkInterfaces (standard os.networkInterfaces() from Electron main process)
      if (typeof electronAPI.getNetworkInterfaces === 'function') {
        try {
          const raw = await electronAPI.getNetworkInterfaces();
          if (raw && typeof raw === 'object') {
            for (const [name, addrs] of Object.entries<any>(raw)) {
              if (!Array.isArray(addrs)) continue;
              for (const addr of addrs) {
                const ip = (addr.address || '').trim();
                if (
                  ip &&
                  ip !== '127.0.0.1' &&
                  ip !== '::1' &&
                  !addr.internal &&
                  !ip.startsWith('169.254.')
                ) {
                  detectedList.push({
                    name,
                    address: ip,
                    family: addr.family || (ip.includes(':') ? 'IPv6' : 'IPv4'),
                    internal: !!addr.internal,
                    mac: addr.mac,
                    netmask: addr.netmask,
                    cidr: addr.cidr,
                  });
                }
              }
            }
          }
        } catch {}
      }

      // If list is still empty, query getLocalIp
      if (detectedList.length === 0 && typeof electronAPI.getLocalIp === 'function') {
        try {
          const singleIp = await electronAPI.getLocalIp();
          if (singleIp && singleIp !== '127.0.0.1' && !singleIp.includes('Detecting')) {
            detectedList.push({
              name: 'Primary Adapter',
              address: singleIp,
              family: 'IPv4',
              internal: false,
              hasGateway: true,
            });
          }
        } catch {}
      }
    }
  } catch {}

  return detectedList;
}

/**
 * Synchronous fallback for legacy callers.
 */
export function resolveLocalIpv4Sync(): NetworkInterfaceDetail[] {
  return [];
}

/**
 * Helper to get primary active IPv4 string from detected interfaces.
 */
export async function resolvePrimaryLocalIpv4(): Promise<string> {
  const allInterfaces = await resolveLocalIpv4();
  const ipv4Only = allInterfaces.filter((i) => i.family === 'IPv4' || (i.family as any) === 4);

  if (ipv4Only.length === 0) {
    return '127.0.0.1';
  }

  const preferred = ipv4Only.find((i) => {
    const lower = i.name.toLowerCase();
    return (
      (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('ethernet') || lower.includes('hotspot')) &&
      !lower.includes('vbox') &&
      !lower.includes('wsl') &&
      !lower.includes('docker')
    );
  });

  return preferred ? preferred.address : ipv4Only[0].address;
}

/**
 * Namespace export for NetworkUtils matching Java and frontend references.
 */
export const NetworkUtils = {
  resolveLocalIpv4,
  resolveLocalIpv4Sync,
  resolvePrimaryLocalIpv4,
};
