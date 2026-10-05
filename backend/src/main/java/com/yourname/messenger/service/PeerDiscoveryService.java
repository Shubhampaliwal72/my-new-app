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

    /**
     * Sets or clears a manual IP override.
     */
    void setManualIpOverride(String overrideIp);

    /**
     * Gets the current manual IP override, if any.
     */
    String getManualIpOverride();

    /**
     * Gets the dynamically auto-detected IP based on active network context.
     */
    String getAutoDetectedIp();

    /**
     * Gets the active IP (returns manual override if present, else auto-detected IP).
     */
    String getActiveIp();

    /**
     * Gets the local computer hostname.
     */
    String getHostname();

    /**
     * Triggers an immediate re-check of network interface context and broadcasts presence.
     */
    void recheckNetworkAndRescan();

    /**
     * Determines whether the given IP and port correspond to this local station.
     */
    boolean isSelfPeer(String ip, int port);

    /**
     * Determines whether the given PeerDto corresponds to this local station.
     */
    boolean isSelfPeer(PeerDto peer);

    /**
     * Sends an immediate direct unicast UDP presence packet to a specific peer IP address.
     * Essential for mobile hotspots (iOS/Android) and routers with client isolation.
     */
    void sendDirectPresenceTo(String ipAddress);
}
