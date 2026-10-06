package com.yourname.messenger.controller;

import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.dto.SendMessageRequestDto;
import com.yourname.messenger.facade.MessengerFacade;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;

/**
 * Primary REST Controller exposing LAN Messenger APIs:
 * - Peer discovery queries (/api/peers/all, /api/peers/online)
 * - Manual peer configuration (/api/peers/manual)
 * - Profile and network settings (/api/profile)
 * - Peer-to-peer messaging (/api/messages)
 * - Read receipts (/api/messages/{peerId}/read)
 */
@RestController
@RequestMapping("/api")
public class MessengerApiController {

    private final MessengerFacade messengerFacade;
    private final ExecutorService taskExecutor;

    public MessengerApiController(
            MessengerFacade messengerFacade,
            @Qualifier("messagingTaskExecutor") ExecutorService taskExecutor) {
        this.messengerFacade = messengerFacade;
        this.taskExecutor = taskExecutor;
    }

    /**
     * GET /api/peers and /api/peers/all: Retrieves all known peers (online & offline).
     */
    @GetMapping({"/peers", "/peers/all"})
    public ResponseEntity<List<PeerDto>> getAllPeers() {
        return ResponseEntity.ok(messengerFacade.getAllKnownPeers());
    }

    /**
     * GET /api/peers/online: Retrieves only peers currently active.
     */
    @GetMapping("/peers/online")
    public ResponseEntity<List<PeerDto>> getOnlinePeers() {
        return ResponseEntity.ok(messengerFacade.getOnlinePeers());
    }

    /**
     * POST /api/peers/manual: Manually registers a peer IP and port.
     */
    @PostMapping("/peers/manual")
    public ResponseEntity<PeerDto> addManualPeer(@RequestBody Map<String, Object> body) {
        String displayName = (String) body.get("displayName");
        String ipAddress = (String) body.get("ipAddress");
        int tcpPort = 8889;
        if (body.get("tcpPort") instanceof Number) {
            tcpPort = ((Number) body.get("tcpPort")).intValue();
        }
        try {
            PeerDto peer = messengerFacade.addManualPeer(displayName, ipAddress, tcpPort);
            return ResponseEntity.ok(peer);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(null);
        }
    }

    /**
     * GET /api/profile: Retrieves this node's identity profile.
     */
    @GetMapping("/profile")
    public ResponseEntity<PeerDto> getProfile() {
        PeerDto self = messengerFacade.getSelfProfile();
        String dName = self.getDisplayName();
        if (dName == null || dName.trim().isEmpty() || dName.startsWith("User-") || "My Station".equalsIgnoreCase(dName.trim())) {
            self.setDisplayName((self.getHostname() != null && !self.getHostname().trim().isEmpty()) ? self.getHostname() : "DESKTOP-LAN");
        }
        return ResponseEntity.ok(self);
    }

    /**
     * POST /api/profile/refresh: Forces an immediate network interface re-scan and returns fresh profile.
     */
    @PostMapping("/profile/refresh")
    public ResponseEntity<PeerDto> refreshProfile() {
        messengerFacade.rescanNetwork();
        PeerDto self = messengerFacade.getSelfProfile();
        String dName = self.getDisplayName();
        if (dName == null || dName.trim().isEmpty() || dName.startsWith("User-") || "My Station".equalsIgnoreCase(dName.trim())) {
            self.setDisplayName((self.getHostname() != null && !self.getHostname().trim().isEmpty()) ? self.getHostname() : "DESKTOP-LAN");
        }
        return ResponseEntity.ok(self);
    }

    /**
     * GET/POST /api/network/refresh:
     * - POST: Performs an explicit forced network interface re-scan and subnet sweep.
     * - GET: Returns current in-memory profile and adapter status without tearing down sockets or flooding the network.
     */
    @RequestMapping(value = "/network/refresh", method = {RequestMethod.GET, RequestMethod.POST})
    public ResponseEntity<Map<String, Object>> refreshNetwork(
            @RequestParam(required = false, defaultValue = "false") boolean force,
            jakarta.servlet.http.HttpServletRequest request) {
        // Only trigger heavy socket teardown/sweep on explicit POST or force=true
        // Prevents routine polling from dropping sockets or causing CPU/thread exhaustion
        if (force || (request != null && "POST".equalsIgnoreCase(request.getMethod()))) {
            messengerFacade.rescanNetwork();
        }
        PeerDto self = messengerFacade.getSelfProfile();
        Map<String, Object> map = new HashMap<>();
        String ip = self.getIpAddress();

        List<Map<String, Object>> adapters = com.yourname.messenger.util.NetworkUtils.getAllPhysicalAdapters();
        if ((ip == null || ip.trim().isEmpty() || "127.0.0.1".equals(ip.trim())) && !adapters.isEmpty()) {
            ip = (String) adapters.get(0).get("ip");
        }

        boolean isSocketActive = ip != null && !ip.trim().isEmpty() && !"127.0.0.1".equals(ip.trim());

        String dName = self.getDisplayName();
        if (dName == null || dName.trim().isEmpty() || dName.startsWith("User-") || "My Station".equalsIgnoreCase(dName.trim())) {
            dName = (self.getHostname() != null && !self.getHostname().trim().isEmpty()) ? self.getHostname() : "DESKTOP-LAN";
        }

        map.put("status", isSocketActive ? "ACTIVE" : "SEARCHING");
        map.put("lanEngineActive", isSocketActive);
        map.put("ipAddress", ip != null ? ip : "");
        map.put("displayName", dName);
        map.put("hostname", self.getHostname() != null ? self.getHostname() : "");
        map.put("tcpPort", self.getTcpPort());
        map.put("autoDetectedIp", self.getAutoDetectedIp());
        map.put("manualIpOverride", self.getManualIpOverride());
        map.put("adapters", adapters);
        map.put("timestamp", System.currentTimeMillis());
        return ResponseEntity.ok(map);
    }

    /**
     * GET /api/network/adapters: Returns all detected physical network interfaces.
     */
    @GetMapping("/network/adapters")
    public ResponseEntity<List<Map<String, Object>>> getNetworkAdapters() {
        return ResponseEntity.ok(com.yourname.messenger.util.NetworkUtils.getAllPhysicalAdapters());
    }

    /**
     * POST /api/peers/rescan: Triggers network presence broadcast and subnet sweep.
     */
    @PostMapping("/peers/rescan")
    public ResponseEntity<PeerDto> rescanNetwork() {
        messengerFacade.rescanNetwork();
        return ResponseEntity.ok(messengerFacade.getSelfProfile());
    }

    /**
     * GET /api/status: Real-time network and socket binding status.
     * Distinguishes between 'LAN Engine Active' and 'Searching for Network'.
     */
    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> getStatus() {
        PeerDto self = messengerFacade.getSelfProfile();
        Map<String, Object> statusMap = new HashMap<>();
        String ip = self.getIpAddress();
        boolean isSocketActive = ip != null && !ip.trim().isEmpty() && !"127.0.0.1".equals(ip.trim());

        String dName = self.getDisplayName();
        if (dName == null || dName.trim().isEmpty() || dName.startsWith("User-") || "My Station".equalsIgnoreCase(dName.trim())) {
            dName = (self.getHostname() != null && !self.getHostname().trim().isEmpty()) ? self.getHostname() : "DESKTOP-LAN";
        }

        statusMap.put("status", isSocketActive ? "ACTIVE" : "SEARCHING");
        statusMap.put("lanEngineActive", isSocketActive);
        statusMap.put("message", isSocketActive ? "LAN Engine Active" : "Searching for Network");
        statusMap.put("displayName", dName);
        statusMap.put("ipAddress", ip != null ? ip : "");
        statusMap.put("hostname", self.getHostname() != null ? self.getHostname() : "");
        statusMap.put("tcpPort", self.getTcpPort());
        return ResponseEntity.ok(statusMap);
    }

    /**
     * PUT /api/profile: Updates the local display name and/or manual IP override.
     */
    @PutMapping("/profile")
    public ResponseEntity<Map<String, Object>> updateProfile(@RequestBody Map<String, String> body) {
        String newName = body.get("displayName");
        String overrideIp = body.containsKey("manualIpOverride")
                ? body.get("manualIpOverride")
                : body.get("overrideIp");

        messengerFacade.updateProfile(newName, overrideIp);
        PeerDto updated = messengerFacade.getSelfProfile();

        return ResponseEntity.ok(Map.of(
                "status", "updated",
                "displayName", updated.getDisplayName(),
                "ipAddress", updated.getIpAddress(),
                "hostname", updated.getHostname() != null ? updated.getHostname() : "",
                "autoDetectedIp", updated.getAutoDetectedIp() != null ? updated.getAutoDetectedIp() : "",
                "manualIpOverride", updated.getManualIpOverride() != null ? updated.getManualIpOverride() : ""
        ));
    }

    /**
     * POST /api/messages: Sends a message to a peer over TCP asynchronously.
     * Releases Tomcat worker thread immediately so slow/unreachable connections
     * never block backend HTTP request handling or cause UI lockups.
     */
    @PostMapping("/messages")
    public CompletableFuture<ResponseEntity<MessagePayloadDto>> sendMessage(@RequestBody SendMessageRequestDto request) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                MessagePayloadDto sentMessage = messengerFacade.sendMessage(request);
                if ("FAILED".equalsIgnoreCase(sentMessage.getStatus())) {
                    return ResponseEntity.status(HttpStatus.GATEWAY_TIMEOUT).body(sentMessage);
                }
                return ResponseEntity.ok(sentMessage);
            } catch (Exception e) {
                MessagePayloadDto fallback = new MessagePayloadDto();
                fallback.setStatus("FAILED");
                fallback.setBody(request.getBody());
                fallback.setTo(request.getTargetPeerId());
                fallback.setType(request.getType());
                fallback.setTimestamp(System.currentTimeMillis());
                return ResponseEntity.status(HttpStatus.GATEWAY_TIMEOUT).body(fallback);
            }
        }, taskExecutor);
    }

    /**
     * GET /api/messages/{peerId}: Retrieves conversation history with a peer.
     */
    @GetMapping("/messages/{peerId}")
    public ResponseEntity<List<MessagePayloadDto>> getConversation(@PathVariable String peerId) {
        return ResponseEntity.ok(messengerFacade.getConversation(peerId));
    }

    /**
     * POST /api/messages/{peerId}/read: Marks all incoming messages from this peer as read.
     */
    @PostMapping("/messages/{peerId}/read")
    public ResponseEntity<Map<String, String>> markAsRead(
            @PathVariable String peerId,
            @RequestBody(required = false) Map<String, String> body) {
        messengerFacade.markConversationAsRead(peerId);
        if (body != null && body.containsKey("messageId")) {
            messengerFacade.sendReadReceipt(peerId, body.get("messageId"));
        }
        return ResponseEntity.ok(Map.of("status", "marked_read", "peerId", peerId));
    }
}
