package com.yourname.messenger.repository;

import com.yourname.messenger.dto.MessagePayloadDto;

import java.util.List;
import java.util.Optional;

/**
 * Repository interface for message storage and conversation retrieval.
 * Supports persistent SQLite / H2 JPA operations and delivery/read receipts.
 */
public interface MessageRepository {

    MessagePayloadDto save(MessagePayloadDto message);

    Optional<MessagePayloadDto> findById(String id);

    List<MessagePayloadDto> findAll();

    List<MessagePayloadDto> findByPeerId(String peerId);

    void updateStatus(String messageId, String status);

    void markIncomingAsRead(String peerId);

    void clearAll();

    void clearConversation(String peerId);
}
