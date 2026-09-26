package com.yourname.messenger.facade;

import com.yourname.messenger.dto.HealthResponseDto;
import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.dto.SendMessageRequestDto;

import java.util.List;

/**
 * MessengerFacade: Primary facade mediating between REST/WebSocket controller
 * endpoints and the underlying domain services (Discovery, Messaging, Storage).
 *
 * Implements the Facade Pattern specified in the architectural guidelines.
 * Insulates the frontend from socket internals, thread synchronization,
 * and persistence details.
 */
public interface MessengerFacade {

    /**
     * Obtains the overall backend health and subsystem statuses.
     */
    HealthResponseDto checkHealth();

    /**
     * Retrieves all peers currently active and responding on the LAN.
     */
    List<PeerDto> getOnlinePeers();

    /**
     * Retrieves all known peers (both online and offline).
     */
    List<PeerDto> getAllKnownPeers();

    /**
     * Returns this node's profile information.
     */
    PeerDto getSelfProfile();

    /**
     * Updates this user's display name and re-broadcasts presence.
     */
    void updateDisplayName(String displayName);

    /**
     * Triggers an immediate network rescan and presence announcement.
     */
    void rescanNetwork();

    /**
     * Dispatches a message to a peer over TCP and persists it.
     */
    MessagePayloadDto sendMessage(SendMessageRequestDto request);

    /**
     * Manually registers a peer by IP and port for testing without UDP broadcast.
     */
    PeerDto addManualPeer(String displayName, String ipAddress, int tcpPort);

    /**
     * Returns the message history for a given conversation.
     */
    List<MessagePayloadDto> getConversation(String peerId);
}
