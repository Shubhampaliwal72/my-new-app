package com.yourname.messenger.service;

import com.yourname.messenger.dto.MessagePayloadDto;

import java.util.List;

/**
 * Service interface for point-to-point TCP messaging.
 * Adheres to Interface Segregation and Single Responsibility principles.
 */
public interface MessagingService {

    /**
     * Starts the TCP ServerSocket listener for incoming peer messages.
     */
    void startServer();

    /**
     * Stops the TCP ServerSocket listener and cleanly closes active connections.
     */
    void stopServer();

    /**
     * Sends a direct 1-to-1 message to a discovered peer over TCP.
     *
     * @param targetPeerId Target peer ID (${ip}:${port})
     * @param body Message body content
     * @param type Message type (e.g. "text")
     * @return Saved MessagePayloadDto
     */
    MessagePayloadDto sendMessage(String targetPeerId, String body, String type);

    /**
     * Sends a read receipt acknowledgement to the sender of a message.
     */
    void sendReadReceipt(String targetPeerId, String messageId);

    /**
     * Marks all incoming messages from the specified peer as read.
     */
    void markConversationAsRead(String peerId);

    /**
     * Retrieves all messages exchanged with a specific peer.
     */
    List<MessagePayloadDto> getConversation(String peerId);

    /**
     * Alias for getConversation.
     */
    default List<MessagePayloadDto> getConversationHistory(String peerId) {
        return getConversation(peerId);
    }
}
