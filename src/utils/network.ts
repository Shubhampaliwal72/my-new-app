import * as os from 'os';

/**
 * Resolves the primary local IPv4 address by iterating through os.networkInterfaces().
 * Filters for non-internal, non-loopback IPv4 addresses and prioritizes active WiFi/Ethernet adapters.
 */
export function resolveLocalIpv4(): string {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI?.getLocalIp) {
      // In Electron renderer
      const cached = (window as any).__cachedLocalIp;
      if (cached) return cached;
    }

    if (typeof os !== 'undefined' && typeof os.networkInterfaces === 'function') {
      const interfaces = os.networkInterfaces();
      const candidates: { address: string; name: string; priority: number }[] = [];

      const ifaceNames = Object.keys(interfaces);
      for (let i = 0; i < ifaceNames.length; i++) {
        const name = ifaceNames[i];
        const netAddrs = interfaces[name];
        if (!netAddrs) continue;

        const lowerName = name.toLowerCase();

        // Exclude virtual/container hypervisors
        if (
          lowerName.includes('docker') ||
          lowerName.includes('veth') ||
          lowerName.includes('vmnet') ||
          lowerName.includes('vboxnet') ||
          lowerName.includes('virbr') ||
          lowerName.includes('br-')
        ) {
          continue;
        }

        for (let j = 0; j < netAddrs.length; j++) {
          const addr = netAddrs[j];
          const isIpv4 = addr.family === 'IPv4' || (addr.family as any) === 4;
          if (!isIpv4 || addr.internal) continue;

          const ip = addr.address ? addr.address.trim() : '';
          if (!ip || ip === '127.0.0.1' || ip.startsWith('169.254.') || ip === '0.0.0.0') {
            continue;
          }

          let priority = 10;
          const isWifiOrHotspot =
            lowerName.includes('wi-fi') ||
            lowerName.includes('wifi') ||
            lowerName.includes('wlan') ||
            lowerName.includes('wlp') ||
            lowerName.includes('hotspot') ||
            lowerName.includes('ap') ||
            lowerName.includes('p2p') ||
            lowerName.includes('tether') ||
            lowerName.includes('rndis');
          const isEthernet =
            lowerName.includes('eth') ||
            lowerName.includes('en') ||
            lowerName.includes('ethernet') ||
            lowerName.includes('local area connection');

          const is192 = ip.startsWith('192.168.');
          const is10 = ip.startsWith('10.');
          const is172 = ip.startsWith('172.');

          if (isWifiOrHotspot && (is192 || is10 || is172)) {
            priority = 1;
          } else if (isEthernet && (is192 || is10 || is172)) {
            priority = 2;
          } else if (is192 || is10 || is172) {
            priority = 3;
          } else if (isWifiOrHotspot || isEthernet) {
            priority = 4;
          }

          candidates.push({ address: ip, name, priority });
        }
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => a.priority - b.priority);
        return candidates[0].address;
      }
    }
  } catch (err) {
    console.warn('[resolveLocalIpv4] Interface enumeration error:', err);
  }

  return '192.168.1.15';
}

/**
 * Async version that also queries Electron IPC bridge or diagnostic API if available.
 */
export async function detectActiveLocalIp(): Promise<string> {
  // 1. Check Electron IPC bridge if present
  if (typeof window !== 'undefined' && (window as any).electronAPI?.getLocalIp) {
    try {
      const electronIp = await (window as any).electronAPI.getLocalIp();
      if (electronIp && electronIp !== '127.0.0.1') {
        (window as any).__cachedLocalIp = electronIp;
        return electronIp;
      }
    } catch {}
  }

  // 2. Resolve via os.networkInterfaces()
  const localIp = resolveLocalIpv4();
  if (localIp && localIp !== '127.0.0.1') {
    return localIp;
  }

  // 3. Fallback to active LAN IP
  return '192.168.1.15';
}
