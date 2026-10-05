package com.yourname.messenger.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yourname.messenger.config.MessengerProperties;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.dto.PeerPresencePacketDto;
import com.yourname.messenger.repository.PeerRepository;
import com.yourname.messenger.service.PeerDiscoveryService;
import com.yourname.messenger.util.NetworkUtils;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Implementation of PeerDiscoveryService using UDP Broadcast.
 * Dynamically tracks network interface changes (WiFi, Ethernet, Hotspot)
 * based on the active routing context, supports manual IP overrides,
 * and maintains the node's system hostname.
 */
@Service
public class UdpPeerDiscoveryServiceImpl implements PeerDiscoveryService {

    private static final Logger log = LoggerFactory.getLogger(UdpPeerDiscoveryServiceImpl.class);

    private final MessengerProperties properties;
    private final PeerRepository peerRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final ExecutorService listenerExecutor;
    private final ScheduledExecutorService scheduledExecutor;
    private final ObjectMapper objectMapper;

    private final AtomicBoolean running = new AtomicBoolean(false);
    private final AtomicBoolean isSweeping = new AtomicBoolean(false);
    private DatagramSocket socket;
    private String selfInstanceId;
    private String selfDisplayName;
    private volatile String hostname = "localhost";
    private volatile String lastAutoDetectedIp = "127.0.0.1";
    private volatile String manualIpOverride = null;

    public UdpPeerDiscoveryServiceImpl(
            MessengerProperties properties,
            PeerRepository peerRepository,
            SimpMessagingTemplate messagingTemplate,
            @Qualifier("networkListenerExecutor") ExecutorService listenerExecutor,
            @Qualifier("scheduledNetworkExecutor") ScheduledExecutorService scheduledExecutor,
            ObjectMapper objectMapper) {
        this.properties = properties;
        this.peerRepository = peerRepository;
        this.messagingTemplate = messagingTemplate;
        this.listenerExecutor = listenerExecutor;
        this.scheduledExecutor = scheduledExecutor;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    @Override
    public void startDiscovery() {
        if (running.compareAndSet(false, true)) {
            this.selfInstanceId = UUID.randomUUID().toString();
            this.hostname = NetworkUtils.resolveHostname();
            String configured = properties.getUser().getDisplayName();
            if (configured == null || configured.trim().isEmpty() || configured.startsWith("User-") || "My Station".equalsIgnoreCase(configured.trim())) {
                this.selfDisplayName = this.hostname;
            } else {
                this.selfDisplayName = configured.trim();
            }
            this.lastAutoDetectedIp = NetworkUtils.resolveLocalIpv4();

            log.info(
                    "[DiscoveryService] Initializing: user='{}', hostname='{}', autoDetectedIp='{}', discoveryPort={}, tcpPort={}",
                    selfDisplayName, hostname, lastAutoDetectedIp, properties.getNetwork().getDiscoveryPort(),
                    properties.getNetwork().getTcpPort());

            cleanStaleSelfPeers();
            bindUdpSocket();

            // Launch listener loop using the managed ExecutorService
            listenerExecutor.submit(this::listenLoop);

            // Schedule periodic broadcast presence
            long interval = properties.getNetwork().getBroadcastIntervalMs();
            scheduledExecutor.scheduleAtFixedRate(this::broadcastPresence, 500, interval, TimeUnit.MILLISECONDS);

            // Schedule periodic stale peer pruning
            scheduledExecutor.scheduleAtFixedRate(this::pruneStalePeers, interval * 2, interval * 2,
                    TimeUnit.MILLISECONDS);

            // Schedule periodic active subnet sweep (initial 2s, then every 10s with fixed delay)
            // Bridges Wi-Fi <-> Ethernet and penetrates mobile hotspots without thread starvation
            scheduledExecutor.scheduleWithFixedDelay(this::triggerSubnetSweep, 2, 10, TimeUnit.SECONDS);

            // Schedule periodic active network context re-check (every 5s for fast Wi-Fi/hotspot switching)
            scheduledExecutor.scheduleAtFixedRate(this::checkNetworkInterfaceChange, 5, 5, TimeUnit.SECONDS);
        }
    }

    private synchronized void bindUdpSocket() {
        if (socket != null && !socket.isClosed()) {
            return; // Socket is already bound to 0.0.0.0 and active across all adapters
        }
        try {
            socket = new DatagramSocket(null);
            socket.setReuseAddress(true);
            socket.setBroadcast(true);
            socket.bind(new InetSocketAddress(InetAddress.getByName("0.0.0.0"), properties.getNetwork().getDiscoveryPort()));
            log.info("[DiscoveryService] UDP DatagramSocket bound to 0.0.0.0:{}", properties.getNetwork().getDiscoveryPort());
        } catch (Exception e) {
            log.error("[DiscoveryService] Failed to bind UDP discovery socket on 0.0.0.0:{}: {}",
                    properties.getNetwork().getDiscoveryPort(), e.getMessage());
        }
    }

    private synchronized void restartUdpSocket() {
        if (socket != null && !socket.isClosed()) {
            // Do NOT tear down an active 0.0.0.0 socket during routine operations; prevents dropped packets
            return;
        }
        log.info("[DiscoveryService] Re-binding UDP socket on discovery port {}...", properties.getNetwork().getDiscoveryPort());
        bindUdpSocket();
    }

    /**
     * Periodically re-checks the machine's active network context.
     * If the user switches between WiFi, Ethernet, or iPhone Hotspot,
     * updates the detected IP, refreshes sockets, and re-broadcasts immediately.
     */
    private void checkNetworkInterfaceChange() {
        if (!running.get())
            return;

        try {
            String latestDetectedIp = NetworkUtils.resolveLocalIpv4();
            boolean ipChanged = !Objects.equals(latestDetectedIp, this.lastAutoDetectedIp);

            if (ipChanged) {
                log.info("[DiscoveryService] Network change detected! Previous IP: '{}', New active route IP: '{}'",
                        this.lastAutoDetectedIp, latestDetectedIp);
                this.lastAutoDetectedIp = latestDetectedIp;

                // Re-evaluate broadcast targets and refresh UDP socket for new network adapter
                restartUdpSocket();

                // Broadcast immediate presence packet on the new network
                broadcastPresence();

                // Notify frontend over WebSocket that profile and peer list updated
                notifySelfUpdated();
                notifyPeersUpdated();
            }
        } catch (Exception e) {
            log.warn("[DiscoveryService] Error checking network interface change: {}", e.getMessage());
        }
    }

    @Override
    public void recheckNetworkAndRescan() {
        log.info("[DiscoveryService] Force network refresh triggered.");
        String freshIp = NetworkUtils.resolveLocalIpv4();
        if (freshIp != null && !freshIp.trim().isEmpty()) {
            this.lastAutoDetectedIp = freshIp;
        }
        restartUdpSocket();
        broadcastPresence();
        notifySelfUpdated();
        notifyPeersUpdated();
        triggerSubnetSweep();
    }

    private void triggerSubnetSweep() {
        if (!running.get() || socket == null || socket.isClosed()) return;
        // Strictly prevent multiple sweep tasks from piling up in executor
        if (!isSweeping.compareAndSet(false, true)) return;

        listenerExecutor.submit(() -> {
            try {
                String activeIp = getActiveIp();
                if (activeIp == null || activeIp.startsWith("127.") || !activeIp.contains(".")) {
                    return;
                }

                String[] parts = activeIp.split("\\.");
                if (parts.length != 4) return;
                byte[] baseIp = new byte[4];
                for (int i = 0; i < 4; i++) {
                    baseIp[i] = (byte) Integer.parseInt(parts[i]);
                }
                int selfHostPart = Integer.parseInt(parts[3]);

                PeerPresencePacketDto packet = new PeerPresencePacketDto(
                        selfInstanceId,
                        selfDisplayName,
                        properties.getNetwork().getTcpPort(),
                        "ONLINE"
                );
                packet.setHostname(this.hostname);
                packet.setAdvertisedIp(activeIp);
                byte[] bytes = objectMapper.writeValueAsBytes(packet);

                // Sweep the /24 subnet addresses 1..254 using zero-DNS getByAddress
                for (int host = 1; host <= 254; host++) {
                    if (host == selfHostPart) continue; // Skip self IP
                    try {
                        byte[] targetBytes = new byte[] { baseIp[0], baseIp[1], baseIp[2], (byte) host };
                        InetAddress targetAddr = InetAddress.getByAddress(targetBytes);
                        DatagramPacket datagram = new DatagramPacket(bytes, bytes.length, targetAddr, properties.getNetwork().getDiscoveryPort());
                        socket.send(datagram);
                    } catch (Exception ignored) {}

                    // Gentle throttle after scanning the primary router pool (1..40)
                    if (host > 40 && host % 25 == 0) {
                        try {
                            Thread.sleep(4);
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt();
                            break;
                        }
                    }
                }
            } catch (Exception e) {
                log.debug("[DiscoveryService] Subnet sweep interrupted: {}", e.getMessage());
            } finally {
                isSweeping.set(false);
            }
        });
    }

    private void listenLoop() {
        byte[] buffer = new byte[4096];
        log.info("[DiscoveryService] UDP listening thread active.");

        while (running.get()) {
            DatagramSocket currentSocket = this.socket;
            if (currentSocket == null || currentSocket.isClosed()) {
                try {
                    Thread.sleep(300);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
                continue;
            }

            try {
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                currentSocket.receive(packet);

                String senderIp = packet.getAddress().getHostAddress();
                String rawPayload = new String(packet.getData(), packet.getOffset(), packet.getLength(),
                        StandardCharsets.UTF_8);

                handleIncomingPacket(rawPayload, senderIp);
            } catch (SocketException e) {
                if (running.get()) {
                    log.debug("[DiscoveryService] UDP socket interrupted or rebound: {}", e.getMessage());
                }
            } catch (Exception e) {
                if (running.get()) {
                    log.error("[DiscoveryService] Error processing incoming UDP packet: {}", e.getMessage());
                }
            }
        }
        log.info("[DiscoveryService] UDP listening thread terminated.");
    }

    private void handleIncomingPacket(String payload, String senderIp) {
        try {
            PeerPresencePacketDto packet = objectMapper.readValue(payload, PeerPresencePacketDto.class);

            String advertised = packet.getAdvertisedIp() != null ? packet.getAdvertisedIp().trim() : null;
            // If the peer advertises 127.0.0.1, localhost, 0.0.0.0, or blank, fallback to physical sender IP
            String peerIp = (advertised != null && !advertised.isEmpty()
                    && !"127.0.0.1".equals(advertised)
                    && !"localhost".equalsIgnoreCase(advertised)
                    && !"0.0.0.0".equals(advertised)
                    && !advertised.startsWith("127."))
                    ? advertised
                    : senderIp;

            // Ignore broadcasts originating from this self instance ID or self IP and TCP
            // port
            if (selfInstanceId.equals(packet.getId())
                    || isSelfPeer(peerIp, packet.getTcpPort())
                    || isSelfPeer(senderIp, packet.getTcpPort())) {
                return;
            }

            String peerId = peerIp + ":" + packet.getTcpPort();

            if ("LEAVING".equalsIgnoreCase(packet.getType()) || "OFFLINE".equalsIgnoreCase(packet.getStatus())) {
                peerRepository.findById(peerId).ifPresent(p -> {
                    p.setStatus("OFFLINE");
                    p.setLastSeenEpochMs(System.currentTimeMillis());
                    peerRepository.save(p);
                    notifyPeersUpdated();
                });
                return;
            }

            // Peer announced presence - save or update
            PeerDto peer = peerRepository.findById(peerId).orElseGet(() -> {
                PeerDto newPeer = new PeerDto();
                newPeer.setId(peerId);
                return newPeer;
            });

            boolean wasOffline = !"ONLINE".equalsIgnoreCase(peer.getStatus());
            peer.setDisplayName(packet.getDisplayName());
            peer.setIpAddress(peerIp);
            peer.setTcpPort(packet.getTcpPort());
            peer.setStatus("ONLINE");
            peer.setLastSeenEpochMs(System.currentTimeMillis());
            if (packet.getHostname() != null && !packet.getHostname().trim().isEmpty()) {
                peer.setHostname(packet.getHostname().trim());
            }

            peerRepository.save(peer);

            if (wasOffline) {
                log.info("[DiscoveryService] Discovered online peer: '{}' (host: '{}') at {}:{}",
                        peer.getDisplayName(), peer.getHostname(), peer.getIpAddress(), peer.getTcpPort());
            }

            // Two-way handshake: Send direct unicast presence back to the peer that pinged us!
            // This guarantees instant mutual discovery on iPhone/Android hotspots and client-isolated Wi-Fi
            if (!"PONG".equalsIgnoreCase(packet.getType())) {
                sendDirectPresencePong(peerIp);
            }

            notifyPeersUpdated();
        } catch (Exception e) {
            log.debug("[DiscoveryService] Ignored invalid packet payload: {}", e.getMessage());
        }
    }

    @Override
    public void sendDirectPresenceTo(String ipAddress) {
        sendDirectPresencePacket(ipAddress, "ONLINE");
    }

    private void sendDirectPresencePong(String ipAddress) {
        sendDirectPresencePacket(ipAddress, "PONG");
    }

    private void sendDirectPresencePacket(String ipAddress, String packetType) {
        if (!running.get() || socket == null || socket.isClosed() || ipAddress == null || ipAddress.trim().isEmpty()) return;
        try {
            PeerPresencePacketDto packet = new PeerPresencePacketDto(
                    selfInstanceId,
                    selfDisplayName,
                    properties.getNetwork().getTcpPort(),
                    "ONLINE"
            );
            packet.setType(packetType);
            packet.setHostname(this.hostname);
            packet.setAdvertisedIp(getActiveIp());
            byte[] bytes = objectMapper.writeValueAsBytes(packet);

            InetAddress targetAddr = InetAddress.getByName(ipAddress.trim());
            DatagramPacket datagram = new DatagramPacket(bytes, bytes.length, targetAddr, properties.getNetwork().getDiscoveryPort());
            socket.send(datagram);
            log.info("[DiscoveryService] Sent direct unicast presence ({}) to {}", packetType, ipAddress);
        } catch (Exception e) {
            log.debug("[DiscoveryService] Could not send direct presence to {}: {}", ipAddress, e.getMessage());
        }
    }

    @Override
    public void broadcastPresence() {
        if (!running.get() || socket == null || socket.isClosed())
            return;

        try {
            PeerPresencePacketDto packet = new PeerPresencePacketDto(
                    selfInstanceId,
                    selfDisplayName,
                    properties.getNetwork().getTcpPort(),
                    "ONLINE");
            packet.setHostname(this.hostname);
            packet.setAdvertisedIp(getActiveIp());

            byte[] bytes = objectMapper.writeValueAsBytes(packet);

            Set<InetAddress> targets = getBroadcastAddresses();
            for (InetAddress address : targets) {
                try {
                    DatagramPacket datagram = new DatagramPacket(bytes, bytes.length, address,
                            properties.getNetwork().getDiscoveryPort());
                    socket.send(datagram);
                } catch (IOException ex) {
                    log.debug("[DiscoveryService] Failed sending broadcast to {}: {}", address, ex.getMessage());
                }
            }
        } catch (Exception e) {
            log.error("[DiscoveryService] Error broadcasting presence: {}", e.getMessage());
        }
    }

    private void pruneStalePeers() {
        try {
            cleanStaleSelfPeers();
            long timeout = properties.getNetwork().getPeerTimeoutMs();
            List<PeerDto> before = getOnlinePeers();
            peerRepository.pruneInactivePeers(timeout);
            List<PeerDto> after = getOnlinePeers();

            if (before.size() != after.size()) {
                log.info("[DiscoveryService] Peer status updated after prune. Active peers: {}", after.size());
                notifyPeersUpdated();
            }
        } catch (Exception e) {
            log.error("[DiscoveryService] Error pruning stale peers: {}", e.getMessage());
        }
    }

    private void notifyPeersUpdated() {
        try {
            List<PeerDto> onlinePeers = getOnlinePeers();
            messagingTemplate.convertAndSend("/topic/peers", onlinePeers);
        } catch (Exception e) {
            log.warn("[DiscoveryService] Could not push peer update to WebSocket: {}", e.getMessage());
        }
    }

    private void notifySelfUpdated() {
        try {
            PeerDto self = getSelfPeer();
            messagingTemplate.convertAndSend("/topic/profile", self);
        } catch (Exception e) {
            log.warn("[DiscoveryService] Could not push profile update to WebSocket: {}", e.getMessage());
        }
    }

    private Set<InetAddress> getBroadcastAddresses() {
        Set<InetAddress> addresses = new HashSet<>();
        try {
            // General IPv4 broadcast
            addresses.add(InetAddress.getByName("255.255.255.255"));

            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();
                try {
                    if (iface.isLoopback() || !iface.isUp()) continue;
                } catch (Exception ignored) {
                    continue;
                }

                for (InterfaceAddress ifaceAddr : iface.getInterfaceAddresses()) {
                    InetAddress broadcast = ifaceAddr.getBroadcast();
                    if (broadcast != null) {
                        addresses.add(broadcast);
                    }
                }
            }
        } catch (Exception e) {
            log.debug("[DiscoveryService] Error resolving broadcast addresses: {}", e.getMessage());
        }
        return addresses;
    }

    @Override
    public List<PeerDto> getOnlinePeers() {
        return peerRepository.findOnlinePeers().stream()
                .filter(p -> !isSelfPeer(p))
                .collect(java.util.stream.Collectors.toList());
    }

    @Override
    public List<PeerDto> getAllKnownPeers() {
        return peerRepository.findAll().stream()
                .filter(p -> !isSelfPeer(p))
                .collect(java.util.stream.Collectors.toList());
    }

    @Override
    public boolean isSelfPeer(PeerDto peer) {
        if (peer == null)
            return false;
        if (selfInstanceId != null && selfInstanceId.equals(peer.getId())) {
            return true;
        }
        return isSelfPeer(peer.getIpAddress(), peer.getTcpPort());
    }

    @Override
    public boolean isSelfPeer(String ip, int port) {
        if (port != properties.getNetwork().getTcpPort()) {
            return false;
        }
        if (ip == null || ip.trim().isEmpty()) {
            return false;
        }
        String cleanIp = ip.trim();
        if ("127.0.0.1".equals(cleanIp) || "localhost".equalsIgnoreCase(cleanIp) || "0.0.0.0".equals(cleanIp)) {
            return true;
        }
        if (cleanIp.equalsIgnoreCase(getActiveIp())) {
            return true;
        }
        if (cleanIp.equalsIgnoreCase(this.lastAutoDetectedIp)) {
            return true;
        }
        if (cleanIp.equalsIgnoreCase(this.hostname)) {
            return true;
        }

        // Check against all local interface IPv4 addresses
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();
                Enumeration<InetAddress> addresses = iface.getInetAddresses();
                while (addresses != null && addresses.hasMoreElements()) {
                    InetAddress addr = addresses.nextElement();
                    if (cleanIp.equalsIgnoreCase(addr.getHostAddress())) {
                        return true;
                    }
                }
            }
        } catch (Exception ignored) {
        }

        return false;
    }

    public void cleanStaleSelfPeers() {
        try {
            peerRepository.deleteMatching(this::isSelfPeer);
        } catch (Exception e) {
            log.debug("[DiscoveryService] Error cleaning stale self peers: {}", e.getMessage());
        }
    }

    @Override
    public PeerDto getSelfPeer() {
        String activeIp = getActiveIp();

        PeerDto self = new PeerDto(
                selfInstanceId,
                selfDisplayName,
                activeIp,
                properties.getNetwork().getTcpPort(),
                "ONLINE",
                System.currentTimeMillis());
        self.setHostname(this.hostname);
        self.setAutoDetectedIp(this.lastAutoDetectedIp);
        self.setManualIpOverride(this.manualIpOverride);
        return self;
    }

    @Override
    public void updateDisplayName(String displayName) {
        if (displayName != null && !displayName.trim().isEmpty()) {
            this.selfDisplayName = displayName.trim();
            broadcastPresence();
            notifySelfUpdated();
            notifyPeersUpdated();
        }
    }

    @Override
    public void setManualIpOverride(String overrideIp) {
        if (overrideIp != null && !overrideIp.trim().isEmpty() &&
                !overrideIp.equalsIgnoreCase("auto") &&
                !overrideIp.equalsIgnoreCase("clear")) {
            this.manualIpOverride = overrideIp.trim();
            log.info("[DiscoveryService] Manual IP override applied: '{}'", this.manualIpOverride);
        } else {
            this.manualIpOverride = null;
            log.info("[DiscoveryService] Manual IP override cleared; using auto-detected IP '{}'",
                    this.lastAutoDetectedIp);
        }
        cleanStaleSelfPeers();
        broadcastPresence();
        notifySelfUpdated();
        notifyPeersUpdated();
    }

    @Override
    public String getManualIpOverride() {
        return manualIpOverride;
    }

    @Override
    public String getAutoDetectedIp() {
        return lastAutoDetectedIp;
    }

    @Override
    public String getActiveIp() {
        if (manualIpOverride != null && !manualIpOverride.trim().isEmpty()) {
            return manualIpOverride.trim();
        }
        String fresh = NetworkUtils.resolveLocalIpv4();
        if (fresh != null && !fresh.trim().isEmpty() && !"127.0.0.1".equals(fresh)) {
            if (!Objects.equals(fresh, this.lastAutoDetectedIp)) {
                log.info("[DiscoveryService] Active IP dynamically refreshed: '{}' (was '{}')", fresh, this.lastAutoDetectedIp);
                this.lastAutoDetectedIp = fresh;
            }
            return fresh;
        }
        return (lastAutoDetectedIp != null && !lastAutoDetectedIp.trim().isEmpty()) ? lastAutoDetectedIp.trim() : "127.0.0.1";
    }

    @Override
    public String getHostname() {
        return hostname;
    }

    @PreDestroy
    @Override
    public void stopDiscovery() {
        if (running.compareAndSet(true, false)) {
            log.info("[DiscoveryService] Stopping peer discovery...");
            try {
                if (socket != null && !socket.isClosed()) {
                    PeerPresencePacketDto leavingPacket = new PeerPresencePacketDto(
                            selfInstanceId,
                            selfDisplayName,
                            properties.getNetwork().getTcpPort(),
                            "OFFLINE");
                    leavingPacket.setType("LEAVING");
                    byte[] bytes = objectMapper.writeValueAsBytes(leavingPacket);
                    DatagramPacket packet = new DatagramPacket(bytes, bytes.length,
                            InetAddress.getByName("255.255.255.255"), properties.getNetwork().getDiscoveryPort());
                    socket.send(packet);
                }
            } catch (Exception ignored) {
            }

            DatagramSocket socketToClose = socket;
            if (socketToClose != null && !socketToClose.isClosed()) {
                socketToClose.close();
            }
        }
    }
}