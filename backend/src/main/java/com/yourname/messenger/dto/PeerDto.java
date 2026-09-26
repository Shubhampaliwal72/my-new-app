package com.yourname.messenger.dto;

import java.io.Serializable;
import java.util.Objects;

/**
 * Data Transfer Object representing a discovered LAN peer or local station profile.
 */
public class PeerDto implements Serializable {

    private String id;
    private String displayName;
    private String ipAddress;
    private int tcpPort;
    private String status; // ONLINE, AWAY, OFFLINE
    private long lastSeenEpochMs;
    private String avatarUrl;
    private String hostname;
    private String autoDetectedIp;
    private String manualIpOverride;

    public PeerDto() {
    }

    public PeerDto(String id, String displayName, String ipAddress, int tcpPort, String status, long lastSeenEpochMs) {
        this.id = id;
        this.displayName = displayName;
        this.ipAddress = ipAddress;
        this.tcpPort = tcpPort;
        this.status = status;
        this.lastSeenEpochMs = lastSeenEpochMs;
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

    public String getIpAddress() {
        return ipAddress;
    }

    public void setIpAddress(String ipAddress) {
        this.ipAddress = ipAddress;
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

    public long getLastSeenEpochMs() {
        return lastSeenEpochMs;
    }

    public void setLastSeenEpochMs(long lastSeenEpochMs) {
        this.lastSeenEpochMs = lastSeenEpochMs;
    }

    public String getAvatarUrl() {
        return avatarUrl;
    }

    public void setAvatarUrl(String avatarUrl) {
        this.avatarUrl = avatarUrl;
    }

    public String getHostname() {
        return hostname;
    }

    public void setHostname(String hostname) {
        this.hostname = hostname;
    }

    public String getAutoDetectedIp() {
        return autoDetectedIp;
    }

    public void setAutoDetectedIp(String autoDetectedIp) {
        this.autoDetectedIp = autoDetectedIp;
    }

    public String getManualIpOverride() {
        return manualIpOverride;
    }

    public void setManualIpOverride(String manualIpOverride) {
        this.manualIpOverride = manualIpOverride;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        PeerDto peerDto = (PeerDto) o;
        return Objects.equals(id, peerDto.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
