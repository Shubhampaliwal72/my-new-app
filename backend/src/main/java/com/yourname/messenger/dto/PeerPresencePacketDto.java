package com.yourname.messenger.dto;

import java.io.Serializable;

/**
 * Lightweight UDP broadcast packet for LAN peer discovery announcements.
 */
public class PeerPresencePacketDto implements Serializable {

    private String type = "PRESENCE"; // "PRESENCE" or "LEAVING"
    private String id;
    private String displayName;
    private int tcpPort;
    private String status = "ONLINE";
    private long timestamp;
    private String hostname;
    private String advertisedIp;

    public PeerPresencePacketDto() {
    }

    public PeerPresencePacketDto(String id, String displayName, int tcpPort, String status) {
        this.type = "PRESENCE";
        this.id = id;
        this.displayName = displayName;
        this.tcpPort = tcpPort;
        this.status = status;
        this.timestamp = System.currentTimeMillis();
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    public int getTcpPort() {
        return tcpPort;
    }

    public void setTcpPort(int tcpPort) {
        this.tcpPort = tcpPort;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public long getTimestamp() {
        return timestamp;
    }

    public void setTimestamp(long timestamp) {
        this.timestamp = timestamp;
    }

    public String getHostname() {
        return hostname;
    }

    public void setHostname(String hostname) {
        this.hostname = hostname;
    }

    public String getAdvertisedIp() {
        return advertisedIp;
    }

    public void setAdvertisedIp(String advertisedIp) {
        this.advertisedIp = advertisedIp;
    }
}
