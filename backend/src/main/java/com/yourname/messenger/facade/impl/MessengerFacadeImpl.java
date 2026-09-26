package com.yourname.messenger.facade.impl;

import com.yourname.messenger.dto.HealthResponseDto;
import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.dto.SendMessageRequestDto;
import com.yourname.messenger.facade.MessengerFacade;
import com.yourname.messenger.repository.PeerRepository;
import com.yourname.messenger.service.MessagingService;
import com.yourname.messenger.service.PeerDiscoveryService;
import com.yourname.messenger.service.SystemStatusService;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Concrete implementation of MessengerFacade.
 * Uses constructor-based dependency injection (Dependency Inversion principle).
 * Coordinates discovery, messaging, and system status services.
 */
@Component
public class MessengerFacadeImpl implements MessengerFacade {

    private final SystemStatusService systemStatusService;
    private final PeerDiscoveryService peerDiscoveryService;
    private final MessagingService messagingService;
    private final PeerRepository peerRepository;
    private final SimpMessagingTemplate messagingTemplate;

    public MessengerFacadeImpl(
            SystemStatusService systemStatusService,
            PeerDiscoveryService peerDiscoveryService,
            MessagingService messagingService,
            PeerRepository peerRepository,
            SimpMessagingTemplate messagingTemplate) {
        this.systemStatusService = systemStatusService;
        this.peerDiscoveryService = peerDiscoveryService;
        this.messagingService = messagingService;
        this.peerRepository = peerRepository;
        this.messagingTemplate = messagingTemplate;
    }

    @Override
    public HealthResponseDto checkHealth() {
        return systemStatusService.getSystemHealth();
    }

    @Override
    public List<PeerDto> getOnlinePeers() {
        return peerDiscoveryService.getOnlinePeers();
    }

    @Override
    public List<PeerDto> getAllKnownPeers() {
        return peerDiscoveryService.getAllKnownPeers();
    }

    @Override
    public PeerDto getSelfProfile() {
        return peerDiscoveryService.getSelfPeer();
    }

    @Override
    public void updateDisplayName(String displayName) {
        peerDiscoveryService.updateDisplayName(displayName);
    }

    @Override
    public void rescanNetwork() {
        peerDiscoveryService.broadcastPresence();
    }

    @Override
    public MessagePayloadDto sendMessage(SendMessageRequestDto request) {
        return messagingService.sendMessage(request.getTargetPeerId(), request.getBody(), request.getType());
    }

    @Override
    public PeerDto addManualPeer(String displayName, String ipAddress, int tcpPort) {
        String cleanIp = ipAddress.trim();
        int port = tcpPort > 0 ? tcpPort : 8889;
        String peerId = cleanIp + ":" + port;
        String name = (displayName != null && !displayName.trim().isEmpty()) ? displayName.trim() : "Peer-" + cleanIp;

        PeerDto peer = new PeerDto(peerId, name, cleanIp, port, "ONLINE", System.currentTimeMillis());
        peerRepository.save(peer);

        // Notify subscribers over WebSocket STOMP /topic/peers
        try {
            messagingTemplate.convertAndSend("/topic/peers", peerRepository.findOnlinePeers());
        } catch (Exception ignored) {}

        return peer;
    }

    @Override
    public List<MessagePayloadDto> getConversation(String peerId) {
        return messagingService.getConversation(peerId);
    }
}
