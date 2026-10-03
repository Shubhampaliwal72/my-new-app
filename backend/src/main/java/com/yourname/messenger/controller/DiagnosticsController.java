package com.yourname.messenger.controller;

import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.facade.MessengerFacade;
import com.yourname.messenger.util.NetworkUtils;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.HashMap;
import java.util.Map;

/**
 * DiagnosticsController: Exposes comprehensive network interface and IP resolution
 * diagnostics at /api/diagnostics.
 * Allows frontend, Electron shell, and developer debugging to inspect all detected
 * adapters (Wi-Fi, Ethernet, Mobile Hotspot) and verify active route resolution.
 */
@RestController
@RequestMapping("/api/diagnostics")
public class DiagnosticsController {

    private final MessengerFacade messengerFacade;

    public DiagnosticsController(MessengerFacade messengerFacade) {
        this.messengerFacade = messengerFacade;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getDiagnostics() {
        PeerDto self = messengerFacade.getSelfProfile();

        Map<String, Object> response = new HashMap<>();
        response.put("status", "UP");
        response.put("activeIp", self.getIpAddress());
        response.put("autoDetectedIp", self.getAutoDetectedIp());
        response.put("manualIpOverride", self.getManualIpOverride());
        response.put("hostname", self.getHostname());
        response.put("resolvedViaNetworkUtils", NetworkUtils.resolveLocalIpv4());
        response.put("osName", System.getProperty("os.name"));
        response.put("osVersion", System.getProperty("os.version"));
        response.put("osArch", System.getProperty("os.arch"));
        response.put("interfaces", NetworkUtils.getNetworkInterfacesDetails());

        return ResponseEntity.ok(response);
    }
}
