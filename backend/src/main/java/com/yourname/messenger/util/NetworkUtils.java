package com.yourname.messenger.util;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Utility for active network interface detection, default route / gateway routing,
 * OS network diagnostic command fallbacks, and system hostname resolution.
 * Supports Wi-Fi, Ethernet, Mobile Hotspot (iOS/Android/Windows Wi-Fi Direct), and ad-hoc networks.
 */
public final class NetworkUtils {

    private static final Logger log = LoggerFactory.getLogger(NetworkUtils.class);

    private static final Pattern IPV4_PATTERN = Pattern.compile(
            "\\b(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\." +
            "(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\." +
            "(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\." +
            "(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\b"
    );

    // Public DNS targets used to query the OS kernel routing table.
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
     * native OS command execution ("hostname"), and InetAddress.getLocalHost().
     * Filters out raw numbers, IP addresses, or loopback identifiers.
     */
    public static String resolveHostname() {
        // 1. Windows environment variable (e.g. "SHUBHAM-PC")
        String host = System.getenv("COMPUTERNAME");
        if (isValidHostname(host)) {
            return host.trim();
        }

        // 2. Native OS 'hostname' command execution
        String cmdHost = runCommand("hostname");
        if (isValidHostname(cmdHost)) {
            return cmdHost.trim();
        }

        // 3. Linux/macOS environment variable
        host = System.getenv("HOSTNAME");
        if (isValidHostname(host)) {
            return host.trim();
        }

        // 4. Java InetAddress lookup
        try {
            String inetHost = InetAddress.getLocalHost().getHostName();
            if (isValidHostname(inetHost)) {
                return inetHost.trim();
            }
        } catch (Exception ignored) {}

        return "DESKTOP-LAN";
    }

    private static boolean isValidHostname(String host) {
        if (host == null) return false;
        String h = host.trim();
        if (h.isEmpty() || h.equalsIgnoreCase("localhost") || h.equalsIgnoreCase("127.0.0.1") || h.equalsIgnoreCase("0.0.0.0")) {
            return false;
        }
        // Reject if hostname is just numbers, dots, colons, or looks like an IP address
        if (h.matches("^[0-9.:]+$")) {
            return false;
        }
        return true;
    }

    /**
     * Resolves the primary active IPv4 address based on current network context.
     * 1. Direct UDP socket connect lookup (identifies the active default route interface in 1ms).
     * 2. OS diagnostic command execution (route print, ipconfig, powershell on Windows).
     * 3. Physical & hotspot interface enumeration with prioritized site-local sorting.
     * 4. InetAddress.getLocalHost() fallback.
     * 5. Final fallback: "127.0.0.1".
     */
    public static String resolveLocalIpv4() {
        // Step 1: Query kernel routing table for the active default route interface via UDP socket connect
        // This is the fastest and most accurate method across all operating systems.
        for (byte[] target : DEFAULT_ROUTE_TARGETS) {
            try (DatagramSocket testSocket = new DatagramSocket()) {
                testSocket.connect(InetAddress.getByAddress(target), 53);
                InetAddress localAddr = testSocket.getLocalAddress();
                if (localAddr instanceof Inet4Address inet4 && isValidLocalIpv4(inet4)) {
                    String ip = inet4.getHostAddress();
                    if (!ip.startsWith("127.") && !ip.startsWith("169.254.") && !"0.0.0.0".equals(ip)) {
                        log.info("[NetworkUtils] Resolved active outbound local IPv4 via kernel route: {}", ip);
                        return ip;
                    }
                }
            } catch (Exception ignored) {
                // Route target not reachable; try next
            }
        }

        // Step 2: Query native OS routing table / default gateway directly (Highest precision on Windows)
        String diagIp = resolveIpViaDiagnosticCommand();
        if (diagIp != null && !diagIp.trim().isEmpty() && !"127.0.0.1".equals(diagIp.trim())) {
            log.info("[NetworkUtils] Resolved active local IPv4 via OS routing diagnostic: {}", diagIp);
            return diagIp.trim();
        }

        // Step 3: Enumerate interfaces with prioritized filtering (Wi-Fi, Ethernet, Hotspot)
        List<Inet4Address> primaryCandidates = new ArrayList<>();
        List<Inet4Address> secondaryCandidates = new ArrayList<>();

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
                    if (addr instanceof Inet4Address inet4 && isValidLocalIpv4(inet4)) {
                        String hostAddr = inet4.getHostAddress();
                        if (isPrivateSubnet(hostAddr)) {
                            if (isPreferredAdapter(iface)) {
                                primaryCandidates.add(0, inet4);
                            } else {
                                primaryCandidates.add(inet4);
                            }
                        } else {
                            secondaryCandidates.add(inet4);
                        }
                    }
                }
            }
        } catch (Exception e) {
            log.warn("[NetworkUtils] Failed to enumerate network interfaces: {}", e.getMessage());
        }

        if (!primaryCandidates.isEmpty()) {
            return primaryCandidates.get(0).getHostAddress();
        }

        if (!secondaryCandidates.isEmpty()) {
            return secondaryCandidates.get(0).getHostAddress();
        }

        // Step 4: Hostname address lookup fallback
        try {
            InetAddress localHost = InetAddress.getLocalHost();
            if (localHost instanceof Inet4Address inet4 && isValidLocalIpv4(inet4)) {
                return inet4.getHostAddress();
            }
        } catch (Exception ignored) {}

        // Step 5: Isolated loopback fallback
        return "127.0.0.1";
    }

    /**
     * Executes a native OS network diagnostic command to detect the active local IPv4 address
     * when standard socket and interface enumeration cannot determine the route.
     */
    public static String resolveIpViaDiagnosticCommand() {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);

        if (os.contains("win")) {
            // 1. route print 0.0.0.0: parse all active default routes, sort by metric ascending
            String routeResult = runCommand("route print 0.0.0.0");
            if (routeResult != null) {
                record RouteEntry(String ifaceIp, String gateway, int metric) {}
                List<RouteEntry> routes = new ArrayList<>();
                String[] lines = routeResult.split("\n");
                for (String line : lines) {
                    line = line.trim();
                    if (line.startsWith("0.0.0.0")) {
                        String[] parts = line.split("\\s+");
                        // Format: Destination Netmask Gateway Interface Metric
                        if (parts.length >= 5 && "0.0.0.0".equals(parts[0])) {
                            String gateway = parts[2];
                            String ifaceIp = parts[3];
                            try {
                                int metric = Integer.parseInt(parts[4]);
                                if (isValidIpv4String(ifaceIp) && !ifaceIp.startsWith("169.254.") && !ifaceIp.startsWith("127.")) {
                                    routes.add(new RouteEntry(ifaceIp, gateway, metric));
                                }
                            } catch (NumberFormatException ignored) {}
                        }
                    }
                }
                if (!routes.isEmpty()) {
                    routes.sort(java.util.Comparator.comparingInt(RouteEntry::metric));
                    String bestIp = routes.get(0).ifaceIp();
                    log.info("[NetworkUtils] Active Windows default route IP from 'route print' (metric {}): {}",
                            routes.get(0).metric(), bestIp);
                    return bestIp;
                }
            }

            // 2. ipconfig: parse section by section, find non-virtual adapter with active Default Gateway
            String ipconfigResult = runCommand("ipconfig");
            if (ipconfigResult != null) {
                String parsedIp = parseWindowsIpconfigText(ipconfigResult);
                if (isValidIpv4String(parsedIp)) {
                    log.info("[NetworkUtils] Active Windows interface IP from parsed ipconfig: {}", parsedIp);
                    return parsedIp;
                }
            }

            // 3. PowerShell query sorted by lowest metric
            String psResult = runCommand("powershell.exe -NoProfile -Command \"(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1 | Get-NetIPAddress -ErrorAction SilentlyContinue | Where-Object { $_.AddressFamily -eq 'IPv4' -and $_.IPAddress -notlike '169.254*' -and $_.IPAddress -ne '127.0.0.1' } | Select-Object -ExpandProperty IPAddress -First 1)\"");
            if (isValidIpv4String(psResult)) {
                log.info("[NetworkUtils] Active Windows default route IP from PowerShell: {}", psResult.trim());
                return psResult.trim();
            }
        } else {
            // Linux / macOS: try ip route get 1.1.1.1 or hostname -I
            String ipRouteResult = runCommand("ip -4 route get 1.1.1.1");
            if (ipRouteResult != null) {
                Matcher matcher = Pattern.compile("src\\s+([0-9.]+)").matcher(ipRouteResult);
                if (matcher.find()) {
                    String ip = matcher.group(1);
                    if (isValidIpv4String(ip)) {
                        return ip;
                    }
                }
            }

            String hostnameIResult = runCommand("hostname -I");
            if (hostnameIResult != null) {
                Matcher matcher = IPV4_PATTERN.matcher(hostnameIResult);
                while (matcher.find()) {
                    String ip = matcher.group();
                    if (isValidIpv4String(ip)) {
                        return ip;
                    }
                }
            }

            String ifconfigResult = runCommand("ifconfig");
            if (ifconfigResult != null) {
                Matcher matcher = Pattern.compile("inet (?:addr:)?([0-9.]+)").matcher(ifconfigResult);
                while (matcher.find()) {
                    String ip = matcher.group(1);
                    if (isValidIpv4String(ip)) {
                        return ip;
                    }
                }
            }
        }

        return null;
    }

    /**
     * Parses Windows ipconfig output block-by-block to prioritize adapters with an active Default Gateway
     * while ignoring disconnected media and virtual adapters (WSL, VirtualBox, Docker).
     */
    public static String parseWindowsIpconfigText(String output) {
        if (output == null) return null;
        String[] sections = output.split("\\r?\\n(?=[A-Za-z0-9])");
        record AdapterInfo(String name, String ip, boolean hasGateway, boolean isPreferred, boolean isVirtual) {}
        List<AdapterInfo> adapters = new ArrayList<>();

        for (String section : sections) {
            String lower = section.toLowerCase(Locale.ROOT);
            if (lower.contains("media disconnected") || lower.contains("windows ip configuration")) {
                continue;
            }
            Matcher ipMatcher = Pattern.compile("IPv4 Address[ .:]*:[ ]*([0-9.]+)").matcher(section);
            Matcher gwMatcher = Pattern.compile("Default Gateway[ .:]*:[ ]*([0-9.]+)").matcher(section);

            if (ipMatcher.find()) {
                String ip = ipMatcher.group(1).trim();
                boolean hasGw = gwMatcher.find() && isValidIpv4String(gwMatcher.group(1));
                boolean isVirtual = lower.contains("docker") || lower.contains("vbox") ||
                        lower.contains("virtual") || lower.contains("vmware") ||
                        lower.contains("wsl") || lower.contains("hyper-v") || lower.contains("loopback");
                boolean isPreferred = (lower.contains("wi-fi") || lower.contains("wifi") ||
                        lower.contains("wireless") || lower.contains("ethernet") ||
                        lower.contains("lan") || lower.contains("hotspot") ||
                        lower.contains("ndis") || lower.contains("rndis") ||
                        lower.contains("cellular") || lower.contains("tether")) && !isVirtual;

                if (isValidIpv4String(ip)) {
                    adapters.add(new AdapterInfo(section.lines().findFirst().orElse(""), ip, hasGw, isPreferred, isVirtual));
                }
            }
        }

        adapters.sort((a, b) -> {
            if (a.hasGateway != b.hasGateway) return a.hasGateway ? -1 : 1;
            if (a.isPreferred != b.isPreferred) return a.isPreferred ? -1 : 1;
            if (a.isVirtual != b.isVirtual) return a.isVirtual ? 1 : -1;
            return 0;
        });

        return adapters.isEmpty() ? null : adapters.get(0).ip;
    }

    private static String runCommand(String commandLine) {
        try {
            ProcessBuilder pb;
            String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
            if (os.contains("win")) {
                pb = new ProcessBuilder("cmd.exe", "/c", commandLine);
            } else {
                pb = new ProcessBuilder("sh", "-c", commandLine);
            }
            pb.redirectErrorStream(true);
            Process process = pb.start();
            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream()))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line).append("\n");
                }
            }
            boolean finished = process.waitFor(3, java.util.concurrent.TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
            }
            return sb.toString().trim();
        } catch (Exception e) {
            log.debug("[NetworkUtils] Command '{}' execution failed: {}", commandLine, e.getMessage());
            return null;
        }
    }

    /**
     * Determines whether a network interface is an eligible adapter.
     * Rejects loopback, down, virtual container bridges (docker, vbox, vmware, wsl), and VPN tunnels.
     * EXPLICITLY PERMITS Mobile Hotspot, Wi-Fi Direct, Wi-Fi, Ethernet, and USB tethering.
     */
    public static boolean isEligibleInterface(NetworkInterface iface) {
        try {
            if (iface == null) {
                return false;
            }

            // Loopback interfaces are never eligible for LAN peer communication
            if (iface.isLoopback()) {
                return false;
            }

            // Check if the interface actually holds a non-loopback, non-link-local IPv4 address
            boolean hasValidIpv4 = false;
            Enumeration<InetAddress> addrs = iface.getInetAddresses();
            while (addrs.hasMoreElements()) {
                InetAddress a = addrs.nextElement();
                if (a instanceof Inet4Address inet4 && isValidLocalIpv4(inet4)) {
                    hasValidIpv4 = true;
                    break;
                }
            }

            if (!hasValidIpv4) {
                return false;
            }

            String name = iface.getName().toLowerCase(Locale.ROOT);
            String displayName = iface.getDisplayName() != null ? iface.getDisplayName().toLowerCase(Locale.ROOT) : "";

            // 1. Explicitly check for Mobile Hotspot, Wi-Fi Direct, and Tethering
            // On Windows: "Microsoft Wi-Fi Direct Virtual Adapter" or "Microsoft Hosted Network Virtual Adapter"
            // On Android/Linux: "ap0", "p2p-wlan0", "rndis0", "usb0"
            // On macOS: "iPhone USB", "iPad", "Personal Hotspot"
            boolean isHotspotOrTethering =
                    displayName.contains("wi-fi direct") ||
                    displayName.contains("wifi direct") ||
                    displayName.contains("hotspot") ||
                    displayName.contains("hosted network") ||
                    displayName.contains("tether") ||
                    displayName.contains("rndis") ||
                    name.contains("ap") ||
                    name.contains("p2p") ||
                    name.contains("rndis") ||
                    name.contains("usb");

            // 2. Filter out container hypervisors and virtual bridges (Docker, VMware, VirtualBox, WSL)
            // Note: If isHotspotOrTethering is true, we DO NOT filter it out even if it has "virtual" in its name!
            if (!isHotspotOrTethering) {
                if (iface.isVirtual()) {
                    return false;
                }

                if (name.contains("docker") || name.contains("veth") || name.contains("vmnet") ||
                    name.contains("vbox") || name.contains("wsl") || name.contains("virbr") ||
                    name.contains("br-") || name.contains("dummy") || name.contains("pseudo") ||
                    displayName.contains("docker") || displayName.contains("vmware") ||
                    displayName.contains("vbox") || displayName.contains("virtualbox") ||
                    displayName.contains("hyper-v") || displayName.contains("host-only") ||
                    displayName.contains("wsl") || displayName.contains("virtual")) {
                    return false;
                }
            }

            // 3. Filter out VPN tunnels (OpenVPN, WireGuard, Tailscale, ZeroTier, IPsec, etc.)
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

    private static boolean isPreferredAdapter(NetworkInterface iface) {
        String name = iface.getName().toLowerCase(Locale.ROOT);
        String displayName = iface.getDisplayName() != null ? iface.getDisplayName().toLowerCase(Locale.ROOT) : "";

        return name.contains("wlan") || name.contains("wifi") || name.contains("wi-fi") ||
               name.contains("eth") || name.contains("en") || name.contains("ap") ||
               displayName.contains("wi-fi") || displayName.contains("wireless") ||
               displayName.contains("ethernet") || displayName.contains("hotspot") ||
               displayName.contains("local area connection");
    }

    private static boolean isValidLocalIpv4(Inet4Address addr) {
        if (addr == null || addr.isLoopbackAddress() || addr.isAnyLocalAddress() || addr.isLinkLocalAddress()) {
            return false;
        }
        String ip = addr.getHostAddress();
        return isValidIpv4String(ip);
    }

    public static boolean isValidIpv4String(String ip) {
        if (ip == null || ip.trim().isEmpty()) {
            return false;
        }
        ip = ip.trim();
        if (ip.equals("127.0.0.1") || ip.equals("0.0.0.0") || ip.startsWith("169.254.")) {
            return false;
        }
        return IPV4_PATTERN.matcher(ip).matches();
    }

    private static boolean isPrivateSubnet(String ip) {
        if (ip == null) return false;
        // 192.168.0.0/16
        if (ip.startsWith("192.168.")) return true;
        // 10.0.0.0/8
        if (ip.startsWith("10.")) return true;
        // 172.16.0.0/12 (172.16.x.x - 172.31.x.x)
        if (ip.startsWith("172.")) {
            String[] parts = ip.split("\\.");
            if (parts.length >= 2) {
                try {
                    int second = Integer.parseInt(parts[1]);
                    return second >= 16 && second <= 31;
                } catch (NumberFormatException ignored) {}
            }
        }
        return false;
    }

    /**
     * Gathers diagnostic details for all network interfaces on the host.
     * Consumed by /api/diagnostics endpoint.
     */
    public static List<Map<String, Object>> getNetworkInterfacesDetails() {
        List<Map<String, Object>> list = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();
                Map<String, Object> map = new HashMap<>();
                map.put("name", iface.getName());
                map.put("displayName", iface.getDisplayName());
                
                boolean isUp = false;
                try { isUp = iface.isUp(); } catch (Exception ignored) {}
                map.put("isUp", isUp);

                boolean isLoopback = false;
                try { isLoopback = iface.isLoopback(); } catch (Exception ignored) {}
                map.put("isLoopback", isLoopback);

                boolean isVirtual = false;
                try { isVirtual = iface.isVirtual(); } catch (Exception ignored) {}
                map.put("isVirtual", isVirtual);

                map.put("isEligible", isEligibleInterface(iface));

                List<String> ipv4s = new ArrayList<>();
                Enumeration<InetAddress> addrs = iface.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress a = addrs.nextElement();
                    if (a instanceof Inet4Address) {
                        ipv4s.add(a.getHostAddress());
                    }
                }
                map.put("ipv4Addresses", ipv4s);
                list.add(map);
            }
        } catch (Exception e) {
            log.warn("[NetworkUtils] Error gathering interface diagnostics: {}", e.getMessage());
        }
        return list;
    }

    /**
     * Resolves all active, non-virtual physical network adapters (Wi-Fi, Ethernet, Hotspot)
     * with their associated IP addresses.
     */
    public static List<Map<String, Object>> getAllPhysicalAdapters() {
        List<Map<String, Object>> adapters = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();
                if (!isEligibleInterface(iface)) continue;

                Enumeration<InetAddress> addresses = iface.getInetAddresses();
                while (addresses.hasMoreElements()) {
                    InetAddress addr = addresses.nextElement();
                    if (addr instanceof Inet4Address inet4 && isValidLocalIpv4(inet4)) {
                        String ip = inet4.getHostAddress();
                        Map<String, Object> map = new HashMap<>();
                        String displayName = iface.getDisplayName() != null && !iface.getDisplayName().isEmpty()
                                ? iface.getDisplayName()
                                : iface.getName();
                        map.put("name", displayName);
                        map.put("ip", ip);
                        map.put("hasGateway", true);
                        map.put("isPreferred", isPreferredAdapter(iface));
                        adapters.add(map);
                    }
                }
            }
        } catch (Exception e) {
            log.warn("[NetworkUtils] Error discovering physical adapters: {}", e.getMessage());
        }
        return adapters;
    }
}
