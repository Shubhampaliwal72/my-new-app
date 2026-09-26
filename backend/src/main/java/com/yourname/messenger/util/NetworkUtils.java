package com.yourname.messenger.util;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;

/**
 * Utility for robust network interface and IP resolution.
 */
public final class NetworkUtils {

    private static final Logger log = LoggerFactory.getLogger(NetworkUtils.class);

    private NetworkUtils() {}

    /**
     * Resolves the primary active non-loopback IPv4 address for this station.
     * Prioritizes active, non-virtual, site-local addresses (e.g. 192.168.x, 10.x, 172.16-31.x).
     * Handles mobile hotspots (like iPhone 172.20.10.x), Wi-Fi, and Ethernet interfaces reliably.
     */
    public static String resolveLocalIpv4() {
        List<Inet4Address> candidates = new ArrayList<>();

        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();

                // Skip down, loopback, or virtual interfaces
                if (!iface.isUp() || iface.isLoopback() || iface.isVirtual()) {
                    continue;
                }

                String name = iface.getName().toLowerCase();
                String displayName = iface.getDisplayName() != null ? iface.getDisplayName().toLowerCase() : "";

                // Filter out virtual/docker/vmware/vbox/wsl adapters
                if (name.contains("docker") || name.contains("veth") || name.contains("vmnet") ||
                    name.contains("vbox") || name.contains("wsl") ||
                    displayName.contains("virtual") || displayName.contains("pseudo")) {
                    continue;
                }

                Enumeration<InetAddress> addresses = iface.getInetAddresses();
                while (addresses.hasMoreElements()) {
                    InetAddress addr = addresses.nextElement();
                    if (addr instanceof Inet4Address inet4 && !addr.isLoopbackAddress()) {
                        candidates.add(inet4);
                    }
                }
            }
        } catch (Exception e) {
            log.warn("[NetworkUtils] Failed to enumerate network interfaces: {}", e.getMessage());
        }

        if (candidates.isEmpty()) {
            // Fallback to getLocalHost if interface enumeration found nothing
            try {
                InetAddress localHost = InetAddress.getLocalHost();
                if (localHost instanceof Inet4Address inet4 && !localHost.isLoopbackAddress()) {
                    return inet4.getHostAddress();
                }
            } catch (Exception ignored) {}
            return "127.0.0.1";
        }

        // 1. First priority: Site-local IPv4 addresses (10.x, 172.16-31.x, 192.168.x)
        for (Inet4Address addr : candidates) {
            if (addr.isSiteLocalAddress()) {
                return addr.getHostAddress();
            }
        }

        // 2. Second priority: Any non-link-local IPv4 address
        for (Inet4Address addr : candidates) {
            if (!addr.isLinkLocalAddress()) {
                return addr.getHostAddress();
            }
        }

        // 3. Fallback: First candidate
        return candidates.get(0).getHostAddress();
    }
}
