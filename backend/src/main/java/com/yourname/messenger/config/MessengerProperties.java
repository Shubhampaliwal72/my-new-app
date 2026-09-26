package com.yourname.messenger.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/**
 * Type-safe configuration properties for LAN Messenger.
 * Binds properties prefixed with 'messenger'.
 */
@Configuration
@ConfigurationProperties(prefix = "messenger")
public class MessengerProperties {

    private User user = new User();
    private Network network = new Network();

    public static class User {
        private String displayName = "User";

        public String getDisplayName() {
            return displayName;
        }

        public void setDisplayName(String displayName) {
            this.displayName = displayName;
        }
    }

    public static class Network {
        private int discoveryPort = 8888;
        private int tcpPort = 8889;
        private long broadcastIntervalMs = 3000;
        private long peerTimeoutMs = 15000;

        public int getDiscoveryPort() {
            return discoveryPort;
        }

        public void setDiscoveryPort(int discoveryPort) {
            this.discoveryPort = discoveryPort;
        }

        public int getTcpPort() {
            return tcpPort;
        }

        public void setTcpPort(int tcpPort) {
            this.tcpPort = tcpPort;
        }

        public long getBroadcastIntervalMs() {
            return broadcastIntervalMs;
        }

        public void setBroadcastIntervalMs(long broadcastIntervalMs) {
            this.broadcastIntervalMs = broadcastIntervalMs;
        }

        public long getPeerTimeoutMs() {
            return peerTimeoutMs;
        }

        public void setPeerTimeoutMs(long peerTimeoutMs) {
            this.peerTimeoutMs = peerTimeoutMs;
        }
    }

    public User getUser() {
        return user;
    }

    public void setUser(User user) {
        this.user = user;
    }

    public Network getNetwork() {
        return network;
    }

    public void setNetwork(Network network) {
        this.network = network;
    }
}
