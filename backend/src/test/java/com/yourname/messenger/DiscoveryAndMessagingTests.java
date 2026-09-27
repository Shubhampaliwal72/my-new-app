package com.yourname.messenger;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.repository.MessageRepository;
import com.yourname.messenger.repository.PeerRepository;
import com.yourname.messenger.service.PeerDiscoveryService;
import com.yourname.messenger.util.NetworkUtils;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class DiscoveryAndMessagingTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PeerRepository peerRepository;

    @Autowired
    private MessageRepository messageRepository;

    @Autowired
    private PeerDiscoveryService discoveryService;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void testPeerRepositorySaveAndQuery() {
        PeerDto peer = new PeerDto(
                "192.168.1.100:8889",
                "Alice",
                "192.168.1.100",
                8889,
                "ONLINE",
                System.currentTimeMillis()
        );
        peerRepository.save(peer);

        List<PeerDto> onlinePeers = peerRepository.findOnlinePeers();
        assertFalse(onlinePeers.isEmpty());
        assertTrue(onlinePeers.stream().anyMatch(p -> "Alice".equals(p.getDisplayName())));
    }

    @Test
    void testPeerRepositoryPruneInactive() throws InterruptedException {
        PeerDto stalePeer = new PeerDto(
                "192.168.1.101:8889",
                "Ghost",
                "192.168.1.101",
                8889,
                "ONLINE",
                System.currentTimeMillis() - 10000
        );
        peerRepository.save(stalePeer);

        peerRepository.pruneInactivePeers(5000);

        PeerDto pruned = peerRepository.findById("192.168.1.101:8889").orElse(null);
        assertNotNull(pruned);
        assertEquals("OFFLINE", pruned.getStatus());
    }

    @Test
    void testMessageRepositorySaveAndQuery() {
        MessagePayloadDto msg = new MessagePayloadDto(
                "msg-1",
                "text",
                "Bob",
                "192.168.1.50:8889",
                "Hello Alice!",
                System.currentTimeMillis(),
                true
        );
        messageRepository.save(msg);

        assertEquals(1, messageRepository.findByPeerId("192.168.1.50:8889").size());
        assertEquals("Hello Alice!", messageRepository.findByPeerId("192.168.1.50:8889").get(0).getBody());
    }

    @Test
    void testGetPeersRestEndpoint() throws Exception {
        mockMvc.perform(get("/api/peers").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk());
    }

    @Test
    void testCorsHeadersForNullOrigin() throws Exception {
        mockMvc.perform(get("/api/health")
                        .header("Origin", "null")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", "null"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Credentials", "false"));

        // Startup endpoint: /api/profile
        mockMvc.perform(get("/api/profile")
                        .header("Origin", "null")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", "null"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Credentials", "false"));

        // Startup endpoint: /api/peers/all
        mockMvc.perform(get("/api/peers/all")
                        .header("Origin", "null")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", "null"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Credentials", "false"));

        // Startup endpoint: /api/peers
        mockMvc.perform(get("/api/peers")
                        .header("Origin", "null")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", "null"));

        // Preflight OPTIONS on startup endpoints
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options("/api/profile")
                        .header("Origin", "null")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", "null"));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options("/api/peers/all")
                        .header("Origin", "null")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", "null"));

        // Dev origin: http://localhost:3000
        mockMvc.perform(get("/api/peers/all")
                        .header("Origin", "http://localhost:3000")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Access-Control-Allow-Origin", "http://localhost:3000"));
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
        assertTrue(ip.matches("^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$"), "Must be a valid IPv4 address");
    }

    @Test
    void testNetworkUtilsResolveHostname() {
        String hostname = NetworkUtils.resolveHostname();
        assertNotNull(hostname);
        assertFalse(hostname.isEmpty());
    }

    @Test
    void testManualIpOverridePrecedence() {
        String autoIp = discoveryService.getAutoDetectedIp();
        assertNotNull(autoIp);

        // Apply manual override
        discoveryService.setManualIpOverride("172.20.10.99");
        assertEquals("172.20.10.99", discoveryService.getManualIpOverride());
        assertEquals("172.20.10.99", discoveryService.getActiveIp());
        assertEquals("172.20.10.99", discoveryService.getSelfPeer().getIpAddress());

        // Clear manual override -> reverts to auto-detection
        discoveryService.setManualIpOverride(null);
        assertNull(discoveryService.getManualIpOverride());
        assertEquals(autoIp, discoveryService.getActiveIp());
        assertEquals(autoIp, discoveryService.getSelfPeer().getIpAddress());
    }

    @Test
    void testUpdateProfileApiWithOverrideAndHostname() throws Exception {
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
}
