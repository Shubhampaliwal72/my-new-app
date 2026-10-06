package com.yourname.messenger.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yourname.messenger.config.MessengerProperties;
import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.repository.MessageRepository;
import com.yourname.messenger.repository.PeerRepository;
import com.yourname.messenger.service.MessagingService;
import com.yourname.messenger.service.PeerDiscoveryService;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.io.*;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Robust TCP implementation of MessagingService.
 * Listens on a dedicated TCP port for direct peer-to-peer messages,
 * handles delivery acknowledgements and read receipts,
 * persists incoming/outgoing messages via MessageRepository,
 * and pushes live events to the frontend over STOMP WebSocket topic /topic/messages.
 */
@Service
public class TcpMessagingServiceImpl implements MessagingService {

    private static final Logger log = LoggerFactory.getLogger(TcpMessagingServiceImpl.class);

    private final MessengerProperties properties;
    private final MessageRepository messageRepository;
    private final PeerRepository peerRepository;
    private final PeerDiscoveryService discoveryService;
    private final SimpMessagingTemplate messagingTemplate;
    private final ExecutorService listenerExecutor;
    private final ExecutorService taskExecutor;
    private final ObjectMapper objectMapper;

    private final AtomicBoolean running = new AtomicBoolean(false);
    private ServerSocket serverSocket;

    public TcpMessagingServiceImpl(
            MessengerProperties properties,
            MessageRepository messageRepository,
            PeerRepository peerRepository,
            PeerDiscoveryService discoveryService,
            SimpMessagingTemplate messagingTemplate,
            @Qualifier("networkListenerExecutor") ExecutorService listenerExecutor,
            @Qualifier("messagingTaskExecutor") ExecutorService taskExecutor,
            ObjectMapper objectMapper) {
            this.properties = properties;
        this.messageRepository = messageRepository;
        this.peerRepository = peerRepository;
        this.discoveryService = discoveryService;
        this.messagingTemplate = messagingTemplate;
        this.listenerExecutor = listenerExecutor;
        this.taskExecutor = taskExecutor;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    @Override
    public void startServer() {
        if (running.compareAndSet(false, true)) {
            int port = properties.getNetwork().getTcpPort();
            try {
                serverSocket = new ServerSocket(port, 50, InetAddress.getByName("0.0.0.0"));
                serverSocket.setReuseAddress(true);
                log.info("[MessagingService] TCP ServerSocket bound and listening on 0.0.0.0:{}", port);

                // Start accept loop in managed ExecutorService
                listenerExecutor.submit(this::acceptLoop);
            } catch (IOException e) {
                log.error("[MessagingService] Failed to bind TCP server on port {}: {}", port, e.getMessage());
            }
        }
    }

    private void acceptLoop() {
        log.info("[MessagingService] TCP server accept loop running.");
        while (running.get() && serverSocket != null && !serverSocket.isClosed()) {
            try {
                Socket clientSocket = serverSocket.accept();
                // Hand off client socket to managed task executor
                taskExecutor.submit(() -> handleIncomingConnection(clientSocket));
            } catch (SocketException e) {
                if (running.get()) {
                    log.warn("[MessagingService] TCP SocketException in accept loop: {}", e.getMessage());
                }
            } catch (IOException e) {
                if (running.get()) {
                    log.error("[MessagingService] IOException in TCP accept loop: {}", e.getMessage());
                }
            }
        }
        log.info("[MessagingService] TCP server accept loop terminated.");
    }

    private void handleIncomingConnection(Socket socket) {
        try (socket;
             BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
             BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8))) {

            socket.setSoTimeout(5000); // 5 second timeout prevents worker threads from blocking indefinitely

            String rawLine = reader.readLine();
            if (rawLine != null && !rawLine.trim().isEmpty()) {
                MessagePayloadDto incomingMessage = objectMapper.readValue(rawLine, MessagePayloadDto.class);

                // Check if this is a control packet (e.g. read receipt)
                if ("READ_RECEIPT".equalsIgnoreCase(incomingMessage.getType())) {
                    handleIncomingReadReceipt(incomingMessage);
                    writer.write("{\"status\":\"OK\",\"id\":\"" + incomingMessage.getId() + "\"}\n");
                    writer.flush();
                    return;
                }

                // Regular incoming text message
                incomingMessage.setOutgoing(false);
                incomingMessage.setStatus("DELIVERED");
                if (incomingMessage.getId() == null) {
                    incomingMessage.setId(UUID.randomUUID().toString());
                }
                if (incomingMessage.getTimestamp() == 0) {
                    incomingMessage.setTimestamp(System.currentTimeMillis());
                }

                log.info("[MessagingService] Received TCP message: from='{}', body='{}'",
                        incomingMessage.getFrom(), incomingMessage.getBody());

                // Persist via repository
                messageRepository.save(incomingMessage);

                // Push immediately over STOMP WebSocket broker to frontend
                messagingTemplate.convertAndSend("/topic/messages", incomingMessage);

                // Send 200 OK ACK with status DELIVERED line back to sender socket
                writer.write("{\"status\":\"DELIVERED\",\"id\":\"" + incomingMessage.getId() + "\"}\n");
                writer.flush();
            }
        } catch (Exception e) {
            log.error("[MessagingService] Failed to process incoming TCP message: {}", e.getMessage());
        }
    }

    private void handleIncomingReadReceipt(MessagePayloadDto receipt) {
        String messageId = receipt.getBody(); // Message ID that was read
        if (messageId != null && !messageId.trim().isEmpty()) {
            log.info("[MessagingService] Received read receipt for message ID: {}", messageId);
            messageRepository.updateStatus(messageId, "READ");

            // Broadcast receipt update to frontend over WebSocket
            receipt.setStatus("READ");
            messagingTemplate.convertAndSend("/topic/receipts", Map.of(
                    "type", "READ_RECEIPT",
                    "messageId", messageId,
                    "peerId", receipt.getFrom(),
                    "status", "READ"
            ));
        }
    }

    @Override
    public MessagePayloadDto sendMessage(String targetPeerId, String body, String type) {
        if (targetPeerId == null || targetPeerId.trim().isEmpty()) {
            throw new IllegalArgumentException("Target peer ID cannot be empty");
        }
        if (body == null || body.trim().isEmpty()) {
            throw new IllegalArgumentException("Message body cannot be empty");
        }

        PeerDto targetPeer = peerRepository.findById(targetPeerId)
                .orElseThrow(() -> new IllegalArgumentException("Peer not found with ID: " + targetPeerId));

        PeerDto self = discoveryService.getSelfPeer();

        MessagePayloadDto message = new MessagePayloadDto(
                UUID.randomUUID().toString(),
                type != null ? type : "text",
                self.getDisplayName(),
                targetPeerId,
                body,
                System.currentTimeMillis(),
                true,
                "SENT"
        );

        // Send over TCP to target peer IP and TCP port with strict connect timeout (fail-fast)
        Socket socket = new Socket();
        try (socket) {
            // Fail fast with 3000ms connect timeout instead of blocking for OS TCP SYN timeout (20-120s)
            socket.connect(new InetSocketAddress(targetPeer.getIpAddress(), targetPeer.getTcpPort()), 3000);
            socket.setSoTimeout(4000); // 4 second timeout for delivery ACK

            BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8));
            BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));

            String jsonPayload = objectMapper.writeValueAsString(message);
            writer.write(jsonPayload);
            writer.newLine();
            writer.flush();

            String ack = reader.readLine();
            log.info("[MessagingService] Sent message to peer '{}' at {}:{}, ack: {}",
                    targetPeer.getDisplayName(), targetPeer.getIpAddress(), targetPeer.getTcpPort(), ack);

            // Successfully acknowledged at peer TCP socket: mark as DELIVERED
            message.setStatus("DELIVERED");

        } catch (IOException e) {
            log.warn("[MessagingService] Failed to deliver message to peer '{}' ({}:{}): {}",
                    targetPeer.getDisplayName(), targetPeer.getIpAddress(), targetPeer.getTcpPort(), e.getMessage());
            message.setStatus("FAILED");
            // Persist as failed before returning
            messageRepository.save(message);
            messagingTemplate.convertAndSend("/topic/messages", message);
            return message;
        }

        // Persist outgoing message
        messageRepository.save(message);

        // Push confirmation to frontend over STOMP WebSocket broker
        messagingTemplate.convertAndSend("/topic/messages", message);

        return message;
    }

    @Override
    public void sendReadReceipt(String targetPeerId, String messageId) {
        if (targetPeerId == null || messageId == null) return;

        peerRepository.findById(targetPeerId).ifPresent(targetPeer -> {
            taskExecutor.submit(() -> {
                Socket socket = new Socket();
                try (socket) {
                    socket.connect(new InetSocketAddress(targetPeer.getIpAddress(), targetPeer.getTcpPort()), 2000);
                    socket.setSoTimeout(3000);

                    BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8));
                    BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));

                    PeerDto self = discoveryService.getSelfPeer();
                    MessagePayloadDto receipt = new MessagePayloadDto(
                            UUID.randomUUID().toString(),
                            "READ_RECEIPT",
                            self.getDisplayName(),
                            targetPeerId,
                            messageId,
                            System.currentTimeMillis(),
                            true,
                            "READ"
                    );

                    writer.write(objectMapper.writeValueAsString(receipt));
                    writer.newLine();
                    writer.flush();

                    reader.readLine(); // Wait for ACK
                    log.info("[MessagingService] Sent read receipt for message {} to peer {}", messageId, targetPeerId);
                } catch (Exception e) {
                    log.debug("[MessagingService] Could not send read receipt to {}: {}", targetPeerId, e.getMessage());
                }
            });
        });
    }

    @Override
    public void markConversationAsRead(String peerId) {
        if (peerId == null) return;
        messageRepository.markIncomingAsRead(peerId);
    }

    @Override
    public List<MessagePayloadDto> getConversation(String peerId) {
        return messageRepository.findByPeerId(peerId);
    }

    @PreDestroy
    @Override
    public void stopServer() {
        if (running.compareAndSet(true, false)) {
            log.info("[MessagingService] Stopping TCP server...");
            if (serverSocket != null && !serverSocket.isClosed()) {
                try {
                    serverSocket.close();
                } catch (IOException ignored) {}
            }
        }
    }
}
