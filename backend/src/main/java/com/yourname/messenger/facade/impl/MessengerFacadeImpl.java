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
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Implementation of MessengerFacade.
 * Mediates between controllers and domain services (Discovery, Messaging, Storage).
 */
@Component
public class MessengerFacadeImpl implements MessengerFacade {

    private final PeerDiscoveryService discoveryService;
    private final MessagingService messagingService;
    private final SystemStatusService systemStatusService;
    private final PeerRepository peerRepository;

    public MessengerFacadeImpl(
            PeerDiscoveryService discoveryService,
            MessagingService messagingService,
            SystemStatusService systemStatusService,
            PeerRepository peerRepository) {
        this.discoveryService = discoveryService;
        this.messagingService = messagingService;
        this.systemStatusService = systemStatusService;
        this.peerRepository = peerRepository;
    }

    @Override
    public HealthResponseDto checkHealth() {
        return systemStatusService.getSystemHealth();
    }

    @Override
    public List<PeerDto> getOnlinePeers() {
        return discoveryService.getOnlinePeers();
    }

    @Override
    public List<PeerDto> getAllKnownPeers() {
        return discoveryService.getAllKnownPeers();
    }

    @Override
    public PeerDto getSelfProfile() {
        return discoveryService.getSelfPeer();
    }

    @Override
    public void updateProfile(String displayName, String manualIpOverride) {
        if (displayName != null && !displayName.trim().isEmpty()) {
            discoveryService.updateDisplayName(displayName);
        }
        discoveryService.setManualIpOverride(manualIpOverride);
    }

    @Override
    public void updateDisplayName(String displayName) {
        discoveryService.updateDisplayName(displayName);
    }

    @Override
    public PeerDto addManualPeer(String displayName, String ipAddress, int tcpPort) {
        if (discoveryService.isSelfPeer(ipAddress, tcpPort)) {
            throw new IllegalArgumentException("Cannot add yourself as a peer (" + ipAddress + ":" + tcpPort + " matches your local station identity).");
        }
        String peerId = ipAddress + ":" + tcpPort;
        PeerDto peer = new PeerDto(
                peerId,
                (displayName != null && !displayName.trim().isEmpty()) ? displayName.trim() : "Peer (" + ipAddress + ")",
                ipAddress,
                tcpPort,
                "ONLINE",
                System.currentTimeMillis()
        );
        peerRepository.save(peer);
        // Immediately ping the peer over UDP discovery to establish two-way presence
        discoveryService.sendDirectPresenceTo(ipAddress);
        return peer;
    }

    @Override
    public void rescanNetwork() {
        discoveryService.recheckNetworkAndRescan();
    }

    @Override
    public MessagePayloadDto sendMessage(SendMessageRequestDto request) {
        return messagingService.sendMessage(request.getTargetPeerId(), request.getBody(), request.getType());
    }

    @Override
    public void markConversationAsRead(String peerId) {
        messagingService.markConversationAsRead(peerId);
    }

    @Override
    public void sendReadReceipt(String peerId, String messageId) {
        messagingService.sendReadReceipt(peerId, messageId);
    }

    @Override
    public List<MessagePayloadDto> getConversation(String peerId) {
        return messagingService.getConversation(peerId);
    }
}
