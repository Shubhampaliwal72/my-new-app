import { electronBridge } from '../integrations/electron/bridge';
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
 * browser WebRTC candidates, or active window location.
 * Filters out loopback (127.0.0.1, ::1) and link-local (169.254.x.x) addresses.
 */
export async function resolveLocalIpv4(): Promise<NetworkInterfaceDetail[]> {
  const detectedList: NetworkInterfaceDetail[] = [];
  const seenIps = new Set<string>();

  const addValidIp = (name: string, ip: string, hasGateway: boolean = false) => {
    const clean = (ip || '').trim();
    if (
      clean &&
      clean !== '127.0.0.1' &&
      clean !== '::1' &&
      clean !== '0.0.0.0' &&
      !clean.startsWith('169.254.') &&
      !seenIps.has(clean)
    ) {
      seenIps.add(clean);
      detectedList.push({
        name,
        address: clean,
        family: clean.includes(':') ? 'IPv6' : 'IPv4',
        internal: false,
        hasGateway,
      });
    }
  };

  try {
    // 1. Check native Electron bridge if running inside desktop environment
    if (typeof window !== 'undefined' && electronBridge) {
      const electronAPI = electronBridge;

      // Try getAllAdapters first
      if (typeof electronAPI.getAllAdapters === 'function') {
        try {
          const adapters = await electronAPI.getAllAdapters();
          if (Array.isArray(adapters) && adapters.length > 0) {
            for (const ad of adapters) {
              addValidIp(ad.name || 'Network Adapter', ad.ip, !!ad.hasGateway);
            }
          }
        } catch { }
      }

      // Try getNetworkInterfaces (standard os.networkInterfaces())
      if (typeof electronAPI.getNetworkInterfaces === 'function') {
        try {
          const raw = await electronAPI.getNetworkInterfaces();
          if (raw && typeof raw === 'object') {
            for (const [name, addrs] of Object.entries(raw)) {
              if (!Array.isArray(addrs)) continue;
              for (const addr of addrs) {
                if (!addr.internal) {
                  addValidIp(name, addr.address, true);
                }
              }
            }
          }
        } catch { }
      }

      // Query getLocalIp
      if (typeof electronAPI.getLocalIp === 'function') {
        try {
          const singleIp = await electronAPI.getLocalIp();
          if (singleIp && !singleIp.includes('Detecting')) {
            addValidIp('Primary Adapter', singleIp, true);
          }
        } catch { }
      }
    }

    // 2. Check window.location.hostname in browser if accessed via LAN IP (e.g. http://192.168.1.15:3000)
    if (typeof window !== 'undefined' && window.location && window.location.hostname) {
      const host = window.location.hostname;
      if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) {
        addValidIp('Browser LAN Host', host, true);
      }
    }

    // 3. WebRTC ICE Candidate local IP detection (supported in modern browsers)
    if (typeof window !== 'undefined' && window.RTCPeerConnection && detectedList.length === 0) {
      try {
        const webrtcIp = await getBrowserWebRtcCandidate();
        if (webrtcIp) {
          addValidIp('Wi-Fi / Ethernet', webrtcIp, true);
        }
      } catch { }
    }
  } catch { }

  return detectedList;
}

/**
 * Extracts local IPv4 address using browser WebRTC RTCPeerConnection without external STUN.
 */
function getBrowserWebRtcCandidate(): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const RTCPC = window.RTCPeerConnection;
      if (!RTCPC) {
        resolve(null);
        return;
      }

      const pc = new RTCPC({ iceServers: [] });
      let resolved = false;

      const finish = (ip: string | null) => {
        if (!resolved) {
          resolved = true;
          try {
            pc.close();
          } catch { }
          clearTimeout(timer);
          resolve(ip);
        }
      };

      const timer = setTimeout(() => finish(null), 1200);

      pc.onicecandidate = (event: RTCPeerConnectionIceEvent) => {
        if (!event || !event.candidate || !event.candidate.candidate) return;
        const cand = event.candidate.candidate;
        const match = cand.match(/\b(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)\b/);
        if (match) {
          clearTimeout(timer);
          finish(match[0]);
        }
      };

      pc.createDataChannel('');
      pc.createOffer()
        .then((offer: RTCSessionDescriptionInit) => pc.setLocalDescription(offer))
        .catch(() => finish(null));
    } catch {
      resolve(null);
    }
  });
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
  const ipv4Only = allInterfaces.filter((i) => i.family === 'IPv4');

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
