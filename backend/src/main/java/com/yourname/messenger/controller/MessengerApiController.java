package com.yourname.messenger.controller;

import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.dto.SendMessageRequestDto;
import com.yourname.messenger.facade.MessengerFacade;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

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

    public MessengerApiController(MessengerFacade messengerFacade) {
        this.messengerFacade = messengerFacade;
    }

    /**
     * GET /api/peers/all: Retrieves all known peers (online & offline).
     */
    @GetMapping("/peers/all")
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
     * POST /api/peers/rescan: Forces an active network re-check and UDP broadcast packet dispatch.
     */
    @PostMapping("/peers/rescan")
    public ResponseEntity<Map<String, String>> rescanPeers() {
        messengerFacade.rescanNetwork();
        return ResponseEntity.ok(Map.of("status", "rescan_initiated"));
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
        return ResponseEntity.ok(messengerFacade.getSelfProfile());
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
     * POST /api/messages: Sends a message to a peer over TCP.
     */
    @PostMapping("/messages")
    public ResponseEntity<MessagePayloadDto> sendMessage(@RequestBody SendMessageRequestDto request) {
        MessagePayloadDto sentMessage = messengerFacade.sendMessage(request);
        return ResponseEntity.ok(sentMessage);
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
