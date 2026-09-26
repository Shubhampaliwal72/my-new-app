package com.yourname.messenger;

import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.dto.SendMessageRequestDto;
import com.yourname.messenger.facade.MessengerFacade;
import com.yourname.messenger.repository.MessageRepository;
import com.yourname.messenger.repository.PeerRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class DiscoveryAndMessagingTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private MessengerFacade messengerFacade;

    @Autowired
    private PeerRepository peerRepository;

    @Autowired
    private MessageRepository messageRepository;

    @BeforeEach
    void setUp() {
        messageRepository.clearAll();
    }

    @Test
    void testSelfProfileResolution() {
        PeerDto self = messengerFacade.getSelfProfile();
        assertNotNull(self);
        assertNotNull(self.getId());
        assertEquals("ONLINE", self.getStatus());
        assertTrue(self.getTcpPort() > 0);
    }

    @Test
    void testPeerRepositoryLifecycle() {
        PeerDto peer = new PeerDto("192.168.1.50:8889", "Alice", "192.168.1.50", 8889, "ONLINE", System.currentTimeMillis());
        peerRepository.save(peer);

        assertTrue(peerRepository.findById("192.168.1.50:8889").isPresent());
        assertEquals("Alice", peerRepository.findById("192.168.1.50:8889").get().getDisplayName());

        // Test pruning
        peer.setLastSeenEpochMs(System.currentTimeMillis() - 20000);
        peerRepository.save(peer);
        peerRepository.pruneInactivePeers(15000);

        assertEquals("OFFLINE", peerRepository.findById("192.168.1.50:8889").get().getStatus());
    }

    @Test
    void testMessageRepositoryLifecycle() {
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
    }

    @Test
    void testNetworkUtilsResolveLocalIpv4() {
        String ip = com.yourname.messenger.util.NetworkUtils.resolveLocalIpv4();
        assertNotNull(ip);
        assertFalse(ip.isEmpty());
        assertTrue(ip.matches("^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$"), "Must be a valid IPv4 address");
    }
}
