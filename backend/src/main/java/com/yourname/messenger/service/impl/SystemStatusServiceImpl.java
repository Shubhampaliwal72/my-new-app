package com.yourname.messenger.service.impl;

import com.yourname.messenger.dto.HealthResponseDto;
import com.yourname.messenger.service.PeerDiscoveryService;
import com.yourname.messenger.service.SystemStatusService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.lang.management.ManagementFactory;
import java.util.HashMap;
import java.util.Map;

/**
 * Implementation of SystemStatusService.
 * Gathers JVM metrics, port configuration, system hostname,
 * and active network interface information.
 */
@Service
public class SystemStatusServiceImpl implements SystemStatusService {

    @Value("${server.port:8080}")
    private int port;

    @Value("${spring.application.name:messenger-backend}")
    private String appName;

    private static final String APP_VERSION = "0.0.1-SNAPSHOT";

    private final PeerDiscoveryService discoveryService;

    public SystemStatusServiceImpl(PeerDiscoveryService discoveryService) {
        this.discoveryService = discoveryService;
    }

    @Override
    public HealthResponseDto getSystemHealth() {
        long uptimeMs = ManagementFactory.getRuntimeMXBean().getUptime();
        long uptimeSeconds = uptimeMs / 1000;
        String javaVersion = System.getProperty("java.version");

        Map<String, Object> details = new HashMap<>();
        details.put("osName", System.getProperty("os.name"));
        details.put("osArch", System.getProperty("os.arch"));
        details.put("availableProcessors", Runtime.getRuntime().availableProcessors());
        details.put("maxMemoryMb", Runtime.getRuntime().maxMemory() / (1024 * 1024));
        details.put("totalMemoryMb", Runtime.getRuntime().totalMemory() / (1024 * 1024));
        details.put("freeMemoryMb", Runtime.getRuntime().freeMemory() / (1024 * 1024));

        details.put("localIp", discoveryService.getActiveIp());
        details.put("autoDetectedIp", discoveryService.getAutoDetectedIp());
        details.put("manualIpOverride", discoveryService.getManualIpOverride());
        details.put("hostname", discoveryService.getHostname());

        details.put("database", "H2 Embedded (file:./data/messengerdb)");
        details.put("transports", Map.of("rest", "enabled", "websocket", "enabled"));

        return new HealthResponseDto(
                "UP",
                appName,
                APP_VERSION,
                uptimeSeconds,
                port,
                javaVersion,
                details
        );
    }
}
