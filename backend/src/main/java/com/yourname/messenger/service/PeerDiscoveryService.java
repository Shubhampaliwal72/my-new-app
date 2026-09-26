package com.yourname.messenger.service;

import com.yourname.messenger.dto.PeerDto;

import java.util.List;

/**
 * Service interface for local network peer discovery (UDP Broadcast).
 * Abstraction allows swapping UDP broadcast with mDNS or other discovery mechanisms.
 */
public interface PeerDiscoveryService {

    /**
     * Starts listening for UDP presence packets and initiates periodic announcements.
     */
    void startDiscovery();

    /**
     * Stops the discovery listener and announces exit/leaving to the network.
     */
    void stopDiscovery();

    /**
     * Broadcasts an immediate presence packet to the LAN.
     */
    void broadcastPresence();

    /**
     * Returns currently discovered active peers.
     */
    List<PeerDto> getOnlinePeers();

    /**
     * Returns all known peers (online + offline).
     */
    List<PeerDto> getAllKnownPeers();

    /**
     * Returns this node's own profile / peer details.
     */
    PeerDto getSelfPeer();

    /**
     * Updates local display name and re-announces to peers.
     */
    void updateDisplayName(String displayName);
}
