package com.yourname.messenger.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yourname.messenger.config.MessengerProperties;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.dto.PeerPresencePacketDto;
import com.yourname.messenger.repository.PeerRepository;
import com.yourname.messenger.service.PeerDiscoveryService;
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
 * Robust UDP Broadcast implementation of PeerDiscoveryService.
 * Uses managed ExecutorService threads and pushes peer state updates
 * to the Next.js frontend over STOMP WebSocket topic /topic/peers.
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
    private DatagramSocket socket;
    private String selfInstanceId;
    private String selfDisplayName;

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
            this.selfDisplayName = properties.getUser().getDisplayName();

            log.info("[DiscoveryService] Initializing UDP discovery: user='{}', discoveryPort={}, tcpPort={}",
                    selfDisplayName, properties.getNetwork().getDiscoveryPort(), properties.getNetwork().getTcpPort());

            try {
                // Initialize socket with address reuse for cross-platform LAN compatibility
                socket = new DatagramSocket(null);
                socket.setReuseAddress(true);
                socket.setBroadcast(true);
                socket.bind(new InetSocketAddress(properties.getNetwork().getDiscoveryPort()));
                log.info("[DiscoveryService] UDP DatagramSocket bound to port {}", properties.getNetwork().getDiscoveryPort());
            } catch (SocketException e) {
                log.error("[DiscoveryService] Failed to bind UDP discovery socket on port {}: {}",
                        properties.getNetwork().getDiscoveryPort(), e.getMessage());
                return;
            }

            // Launch listener loop using the managed ExecutorService
            listenerExecutor.submit(this::listenLoop);

            // Schedule periodic broadcast presence
            long interval = properties.getNetwork().getBroadcastIntervalMs();
            scheduledExecutor.scheduleAtFixedRate(this::broadcastPresence, 500, interval, TimeUnit.MILLISECONDS);

            // Schedule periodic stale peer pruning
            scheduledExecutor.scheduleAtFixedRate(this::pruneStalePeers, interval * 2, interval * 2, TimeUnit.MILLISECONDS);
        }
    }

    private void listenLoop() {
        byte[] buffer = new byte[4096];
        log.info("[DiscoveryService] UDP listening thread active.");

        while (running.get() && socket != null && !socket.isClosed()) {
            try {
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                socket.receive(packet);

                String senderIp = packet.getAddress().getHostAddress();
                String rawPayload = new String(packet.getData(), packet.getOffset(), packet.getLength(), StandardCharsets.UTF_8);

                handleIncomingPacket(rawPayload, senderIp);
            } catch (SocketException e) {
                if (running.get()) {
                    log.warn("[DiscoveryService] UDP SocketException in listen loop: {}", e.getMessage());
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

            // Ignore broadcasts originating from this self instance
            if (selfInstanceId.equals(packet.getId())) {
                return;
            }

            String peerId = senderIp + ":" + packet.getTcpPort();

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
            peer.setIpAddress(senderIp);
            peer.setTcpPort(packet.getTcpPort());
            peer.setStatus("ONLINE");
            peer.setLastSeenEpochMs(System.currentTimeMillis());

            peerRepository.save(peer);

            if (wasOffline) {
                log.info("[DiscoveryService] Discovered new online peer: '{}' at {}:{}",
                        peer.getDisplayName(), peer.getIpAddress(), peer.getTcpPort());
            }

            notifyPeersUpdated();
        } catch (Exception e) {
            log.debug("[DiscoveryService] Ignored invalid packet payload: {}", e.getMessage());
        }
    }

    @Override
    public void broadcastPresence() {
        if (!running.get() || socket == null || socket.isClosed()) return;

        try {
            PeerPresencePacketDto packet = new PeerPresencePacketDto(
                    selfInstanceId,
                    selfDisplayName,
                    properties.getNetwork().getTcpPort(),
                    "ONLINE"
            );
            byte[] bytes = objectMapper.writeValueAsBytes(packet);

            Set<InetAddress> targets = getBroadcastAddresses();
            for (InetAddress address : targets) {
                try {
                    DatagramPacket datagram = new DatagramPacket(bytes, bytes.length, address, properties.getNetwork().getDiscoveryPort());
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
            long timeout = properties.getNetwork().getPeerTimeoutMs();
            List<PeerDto> before = peerRepository.findOnlinePeers();
            peerRepository.pruneInactivePeers(timeout);
            List<PeerDto> after = peerRepository.findOnlinePeers();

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
            List<PeerDto> onlinePeers = peerRepository.findOnlinePeers();
            // Pushes live peer list to frontend over STOMP WebSocket
            messagingTemplate.convertAndSend("/topic/peers", onlinePeers);
        } catch (Exception e) {
            log.warn("[DiscoveryService] Could not push peer update to WebSocket: {}", e.getMessage());
        }
    }

    private Set<InetAddress> getBroadcastAddresses() {
        Set<InetAddress> addresses = new HashSet<>();
        try {
            addresses.add(InetAddress.getByName("255.255.255.255"));
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();
                if (!iface.isUp() || iface.isLoopback()) continue;

                for (InterfaceAddress ifaceAddr : iface.getInterfaceAddresses()) {
                    InetAddress broadcast = ifaceAddr.getBroadcast();
                    if (broadcast != null) {
                        addresses.add(broadcast);
                    }
                }
            }
        } catch (Exception e) {
            log.debug("[DiscoveryService] Error resolving network interfaces: {}", e.getMessage());
        }
        return addresses;
    }

    @Override
    public List<PeerDto> getOnlinePeers() {
        return peerRepository.findOnlinePeers();
    }

    @Override
    public List<PeerDto> getAllKnownPeers() {
        return peerRepository.findAll();
    }

    @Override
    public PeerDto getSelfPeer() {
        String localIp = "127.0.0.1";
        try {
            localIp = InetAddress.getLocalHost().getHostAddress();
        } catch (Exception ignored) {}

        PeerDto self = new PeerDto(
                selfInstanceId,
                selfDisplayName,
                localIp,
                properties.getNetwork().getTcpPort(),
                "ONLINE",
                System.currentTimeMillis()
        );
        return self;
    }

    @Override
    public void updateDisplayName(String displayName) {
        if (displayName != null && !displayName.trim().isEmpty()) {
            this.selfDisplayName = displayName.trim();
            broadcastPresence();
            notifyPeersUpdated();
        }
    }

    @PreDestroy
    @Override
    public void stopDiscovery() {
        if (running.compareAndSet(true, false)) {
            log.info("[DiscoveryService] Stopping peer discovery...");
            // Announce departure packet
            try {
                if (socket != null && !socket.isClosed()) {
                    PeerPresencePacketDto leavingPacket = new PeerPresencePacketDto(
                            selfInstanceId,
                            selfDisplayName,
                            properties.getNetwork().getTcpPort(),
                            "OFFLINE"
                    );
                    leavingPacket.setType("LEAVING");
                    byte[] bytes = objectMapper.writeValueAsBytes(leavingPacket);
                    DatagramPacket packet = new DatagramPacket(bytes, bytes.length, InetAddress.getByName("255.255.255.255"), properties.getNetwork().getDiscoveryPort());
                    socket.send(packet);
                }
            } catch (Exception ignored) {}

            if (socket != null && !socket.isClosed()) {
                socket.close();
            }
        }
    }
}
