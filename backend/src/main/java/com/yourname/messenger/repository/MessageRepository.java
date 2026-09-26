package com.yourname.messenger.repository;

import com.yourname.messenger.dto.MessagePayloadDto;

import java.util.List;
import java.util.Optional;

/**
 * Repository interface for message storage and conversation retrieval.
 * Enables Phase 2 JPA persistence to plug in seamlessly.
 */
public interface MessageRepository {

    MessagePayloadDto save(MessagePayloadDto message);

    Optional<MessagePayloadDto> findById(String id);

    List<MessagePayloadDto> findAll();

    List<MessagePayloadDto> findByPeerId(String peerId);

    void clearAll();

    void clearConversation(String peerId);
}
