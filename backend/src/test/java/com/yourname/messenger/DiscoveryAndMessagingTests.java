package com.yourname.messenger;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.dto.PeerPresencePacketDto;
import com.yourname.messenger.repository.MessageRepository;
import com.yourname.messenger.repository.PeerRepository;
import com.yourname.messenger.service.MessagingService;
import com.yourname.messenger.service.PeerDiscoveryService;
import com.yourname.messenger.util.NetworkUtils;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
public class DiscoveryAndMessagingTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PeerRepository peerRepository;

    @Autowired
    private MessageRepository messageRepository;

    @Autowired
    private PeerDiscoveryService discoveryService;

    @Autowired
    private MessagingService messagingService;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void testPeerRepositoryLifecycle() {
        PeerDto peer = new PeerDto(
                "peer-1",
                "Alice",
                "192.168.1.50",
                8889,
                "ONLINE",
                System.currentTimeMillis()
        );

        peerRepository.save(peer);

        Optional<PeerDto> found = peerRepository.findById("peer-1");
        assertTrue(found.isPresent());
        assertEquals("Alice", found.get().getDisplayName());

        List<PeerDto> online = peerRepository.findOnlinePeers();
        assertFalse(online.isEmpty());

        peerRepository.deleteById("peer-1");
        assertTrue(peerRepository.findById("peer-1").isEmpty());
    }

    @Test
    void testMessageRepositoryLifecycleAndStatus() {
        MessagePayloadDto msg = new MessagePayloadDto(
                "msg-1",
                "text",
                "Alice",
                "Bob",
                "Hello LAN World",
                System.currentTimeMillis(),
                true,
                "SENT"
        );

        messageRepository.save(msg);

        Optional<MessagePayloadDto> retrieved = messageRepository.findById("msg-1");
        assertTrue(retrieved.isPresent());
        assertEquals("Hello LAN World", retrieved.get().getBody());
        assertEquals("SENT", retrieved.get().getStatus());

        // Update status to DELIVERED
        messageRepository.updateStatus("msg-1", "DELIVERED");
        assertEquals("DELIVERED", messageRepository.findById("msg-1").get().getStatus());

        // Update status to READ
        messageRepository.updateStatus("msg-1", "READ");
        assertEquals("READ", messageRepository.findById("msg-1").get().getStatus());

        List<MessagePayloadDto> conversation = messageRepository.findByPeerId("Bob");
        assertFalse(conversation.isEmpty());

        messageRepository.clearConversation("Bob");
        assertTrue(messageRepository.findByPeerId("Bob").isEmpty());
    }

    @Test
    void testCorsHeadersForLanIpOrigin() throws Exception {
        String lanOrigin = "http://172.20.10.2:3000";

        // /api/health
        mockMvc.perform(get("/api/health")
                        .header("Origin", lanOrigin)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", lanOrigin))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Credentials", "false"));

        // /api/profile
        mockMvc.perform(get("/api/profile")
                        .header("Origin", lanOrigin)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", lanOrigin));

        // /api/peers/all
        mockMvc.perform(get("/api/peers/all")
                        .header("Origin", lanOrigin)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", lanOrigin));

        // /api/peers/manual
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/peers/manual")
                        .header("Origin", lanOrigin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ipAddress\":\"172.20.10.5\",\"displayName\":\"LAN-Test\",\"tcpPort\":8889}"))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", lanOrigin));

        // Preflight OPTIONS /api/messages
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options("/api/messages")
                        .header("Origin", lanOrigin)
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", lanOrigin));

        // /api/messages/{peerId}
        mockMvc.perform(get("/api/messages/172.20.10.5:8889")
                        .header("Origin", lanOrigin)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", lanOrigin));
    }

    @Test
    void testNetworkUtilsResolveLocalIpv4() {
        String ip = NetworkUtils.resolveLocalIpv4();
        assertNotNull(ip);
        assertFalse(ip.isEmpty());
    }

    @Test
    void testNetworkUtilsResolveHostname() {
        String host = NetworkUtils.resolveHostname();
        assertNotNull(host);
        assertFalse(host.isEmpty());
    }

    @Test
    void testManualProfileUpdateAndOverride() throws Exception {
        Map<String, String> payload = Map.of(
                "displayName", "CustomStation",
                "manualIpOverride", "192.168.1.188"
        );

        mockMvc.perform(put("/api/profile")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(payload)))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.displayName").value("CustomStation"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.manualIpOverride").value("192.168.1.188"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.ipAddress").value("192.168.1.188"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.hostname").isNotEmpty());

        // Reset
        discoveryService.setManualIpOverride(null);
    }

    @Test
    void testSelfPeerExclusionAndRejection() throws Exception {
        String activeIp = discoveryService.getActiveIp();
        int tcpPort = 8889;

        // Verify isSelfPeer detection
        assertTrue(discoveryService.isSelfPeer("127.0.0.1", tcpPort));
        assertTrue(discoveryService.isSelfPeer("localhost", tcpPort));
        assertTrue(discoveryService.isSelfPeer(activeIp, tcpPort));
        assertFalse(discoveryService.isSelfPeer("192.168.1.200", 8889));

        // Attempting to manually add self as peer must fail with 400 Bad Request
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/peers/manual")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ipAddress\":\"" + activeIp + "\",\"displayName\":\"Myself\",\"tcpPort\":" + tcpPort + "}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/peers/manual")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ipAddress\":\"127.0.0.1\",\"displayName\":\"Loopback\",\"tcpPort\":" + tcpPort + "}"))
                .andExpect(status().isBadRequest());

        // Contacts list must never include this station's own IP/port
        List<PeerDto> allPeers = discoveryService.getAllKnownPeers();
        for (PeerDto p : allPeers) {
            assertFalse(discoveryService.isSelfPeer(p), "Peer list must not contain self station");
        }
    }

    @Test
    void testMarkAsReadEndpoint() throws Exception {
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/messages/192.168.1.99:8889/read")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"messageId\":\"test-msg-123\"}"))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.status").value("marked_read"));
    }
}
