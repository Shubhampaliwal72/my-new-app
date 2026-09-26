package com.yourname.messenger.util;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;

/**
 * Utility for active network interface detection, default route / gateway routing,
 * and system hostname resolution.
 */
public final class NetworkUtils {

    private static final Logger log = LoggerFactory.getLogger(NetworkUtils.class);

    // Well-known public DNS targets used to query the OS kernel routing table.
    // In UDP, socket.connect() sends NO packets over the wire; it triggers an OS routing lookup
    // to identify the interface carrying the default gateway for outbound traffic.
    private static final byte[][] DEFAULT_ROUTE_TARGETS = new byte[][] {
            {8, 8, 8, 8},                           // Google Public DNS
            {1, 1, 1, 1},                           // Cloudflare DNS
            {(byte) 208, 67, (byte) 222, (byte) 222}, // OpenDNS
            {9, 9, 9, 9}                            // Quad9 DNS
    };

    private NetworkUtils() {}

    /**
     * Resolves the computer's system hostname (e.g., "SHUBHAM-PC").
     * Checks OS environment variables (COMPUTERNAME, HOSTNAME) first,
     * then queries InetAddress.getLocalHost().getHostName().
     */
    public static String resolveHostname() {
        String host = System.getenv("COMPUTERNAME");
        if (host != null && !host.trim().isEmpty()) {
            return host.trim();
        }
        host = System.getenv("HOSTNAME");
        if (host != null && !host.trim().isEmpty()) {
            return host.trim();
        }

        try {
            String inetHost = InetAddress.getLocalHost().getHostName();
            if (inetHost != null && !inetHost.trim().isEmpty() && !inetHost.equalsIgnoreCase("localhost")) {
                return inetHost.trim();
            }
        } catch (Exception ignored) {}

        return "localhost";
    }

    /**
     * Resolves the primary active IPv4 address based on current network context.
     * 1. First preference: The interface actively used by the OS default route/gateway
     *    (handles Wi-Fi, Ethernet, and Hotspot switches dynamically).
     * 2. Excludes virtual adapters (docker, veth, vbox, vmnet, wsl) and VPN tunnels.
     * 3. Fallback: Active physical interface with site-local IPv4.
     */
    public static String resolveLocalIpv4() {
        // Step 1: Query kernel routing table for the active default route interface
        for (byte[] target : DEFAULT_ROUTE_TARGETS) {
            try (DatagramSocket testSocket = new DatagramSocket()) {
                testSocket.connect(InetAddress.getByAddress(target), 53);
                InetAddress localAddr = testSocket.getLocalAddress();
                if (localAddr instanceof Inet4Address inet4 &&
                        !inet4.isLoopbackAddress() &&
                        !inet4.isAnyLocalAddress() &&
                        !inet4.isLinkLocalAddress()) {

                    NetworkInterface iface = NetworkInterface.getByInetAddress(inet4);
                    if (iface != null && isEligibleInterface(iface)) {
                        log.debug("[NetworkUtils] Active default route IP: {} via interface '{}'",
                                inet4.getHostAddress(), iface.getName());
                        return inet4.getHostAddress();
                    }
                }
            } catch (Exception ignored) {
                // Route target not reachable; try next or fall back to interface scan
            }
        }

        // Step 2: Fallback to physical interface enumeration (for offline LANs / ad-hoc networks)
        List<Inet4Address> siteLocalCandidates = new ArrayList<>();
        List<Inet4Address> otherCandidates = new ArrayList<>();

        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();
                if (!isEligibleInterface(iface)) {
                    continue;
                }

                Enumeration<InetAddress> addresses = iface.getInetAddresses();
                while (addresses.hasMoreElements()) {
                    InetAddress addr = addresses.nextElement();
                    if (addr instanceof Inet4Address inet4 &&
                            !addr.isLoopbackAddress() &&
                            !addr.isAnyLocalAddress() &&
                            !addr.isLinkLocalAddress()) {
                        if (inet4.isSiteLocalAddress()) {
                            siteLocalCandidates.add(inet4);
                        } else {
                            otherCandidates.add(inet4);
                        }
                    }
                }
            }
        } catch (Exception e) {
            log.warn("[NetworkUtils] Failed to enumerate network interfaces: {}", e.getMessage());
        }

        if (!siteLocalCandidates.isEmpty()) {
            return siteLocalCandidates.get(0).getHostAddress();
        }
        if (!otherCandidates.isEmpty()) {
            return otherCandidates.get(0).getHostAddress();
        }

        // Step 3: Last resort fallback
        try {
            InetAddress localHost = InetAddress.getLocalHost();
            if (localHost instanceof Inet4Address inet4 && !localHost.isLoopbackAddress()) {
                return inet4.getHostAddress();
            }
        } catch (Exception ignored) {}

        return "127.0.0.1";
    }

    /**
     * Determines whether a network interface is an eligible physical adapter.
     * Rejects down, loopback, virtual (docker, vbox, vmware, wsl, etc.), and VPN tunnel interfaces.
     */
    public static boolean isEligibleInterface(NetworkInterface iface) {
        try {
            if (iface == null || !iface.isUp() || iface.isLoopback() || iface.isVirtual()) {
                return false;
            }

            String name = iface.getName().toLowerCase();
            String displayName = iface.getDisplayName() != null ? iface.getDisplayName().toLowerCase() : "";

            // Filter out virtual/docker/vmware/vbox/wsl/hyper-v adapters
            if (name.contains("docker") || name.contains("veth") || name.contains("vmnet") ||
                name.contains("vbox") || name.contains("wsl") || name.contains("virbr") ||
                name.contains("dummy") || name.contains("pseudo") ||
                displayName.contains("virtual") || displayName.contains("pseudo") ||
                displayName.contains("vmware") || displayName.contains("vbox") ||
                displayName.contains("virtualbox") || displayName.contains("hyper-v") ||
                displayName.contains("host-only") || displayName.contains("wsl")) {
                return false;
            }

            // Filter out VPN tunnels (OpenVPN, WireGuard, Tailscale, ZeroTier, IPsec, etc.)
            if (name.contains("tun") || name.contains("tap") || name.contains("utun") ||
                name.contains("wg") || name.contains("wireguard") || name.contains("tailscale") ||
                name.contains("zerotier") || name.contains("ppp") || name.contains("ipsec") ||
                displayName.contains("tap") || displayName.contains("tun") ||
                displayName.contains("wireguard") || displayName.contains("tailscale") ||
                displayName.contains("zerotier") || displayName.contains("vpn") ||
                displayName.contains("nord") || displayName.contains("proton") ||
                displayName.contains("openvpn") || displayName.contains("cisco") ||
                displayName.contains("anyconnect") || displayName.contains("forti") ||
                displayName.contains("globalprotect")) {
                return false;
            }

            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
