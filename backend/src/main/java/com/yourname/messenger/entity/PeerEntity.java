package com.yourname.messenger.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * JPA Entity for Peer / Contact records stored in local H2 file database.
 */
@Entity
@Table(name = "peers")
public class PeerEntity {

    @Id
    @Column(name = "id", length = 128, nullable = false)
    private String id;

    @Column(name = "display_name", length = 128, nullable = false)
    private String displayName;

    @Column(name = "ip_address", length = 64, nullable = false)
    private String ipAddress;

    @Column(name = "tcp_port", nullable = false)
    private int tcpPort;

    @Column(name = "status", length = 32, nullable = false)
    private String status;

    @Column(name = "last_seen_epoch_ms", nullable = false)
    private long lastSeenEpochMs;

    @Column(name = "hostname", length = 128)
    private String hostname;

    @Column(name = "is_manual", nullable = false)
    private boolean manual;

    public PeerEntity() {
    }

    public PeerEntity(String id, String displayName, String ipAddress, int tcpPort, String status, long lastSeenEpochMs, String hostname, boolean manual) {
        this.id = id;
        this.displayName = displayName;
        this.ipAddress = ipAddress;
        this.tcpPort = tcpPort;
        this.status = status;
        this.lastSeenEpochMs = lastSeenEpochMs;
        this.hostname = hostname;
        this.manual = manual;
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

    public String getHostname() {
        return hostname;
    }

    public void setHostname(String hostname) {
        this.hostname = hostname;
    }

    public boolean isManual() {
        return manual;
    }

    public void setManual(boolean manual) {
        this.manual = manual;
    }
}
