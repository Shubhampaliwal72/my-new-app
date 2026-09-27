package com.yourname.messenger.repository.impl;

import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.entity.MessageEntity;
import com.yourname.messenger.repository.MessageRepository;
import com.yourname.messenger.repository.jpa.MessageJpaRepository;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * Persistent Spring Data JPA implementation of MessageRepository.
 * Automatically saves messages to the local H2 file database (./data/messengerdb).
 */
@Primary
@Repository("databaseMessageRepository")
public class DatabaseMessageRepository implements MessageRepository {

    private final MessageJpaRepository jpaRepository;

    public DatabaseMessageRepository(MessageJpaRepository jpaRepository) {
        this.jpaRepository = jpaRepository;
    }

    @Override
    @Transactional
    public MessagePayloadDto save(MessagePayloadDto dto) {
        if (dto == null || dto.getId() == null) {
            throw new IllegalArgumentException("Message and Message ID cannot be null");
        }

        // Determine the conversation peer ID
        String peerId = dto.isOutgoing() ? dto.getTo() : dto.getFrom();
        if (peerId == null || peerId.trim().isEmpty()) {
            peerId = dto.getTo() != null ? dto.getTo() : "unknown";
        }

        MessageEntity entity = new MessageEntity(
                dto.getId(),
                peerId,
                dto.getType() != null ? dto.getType() : "text",
                dto.getFrom(),
                dto.getTo(),
                dto.getBody(),
                dto.getTimestamp(),
                dto.isOutgoing(),
                dto.getStatus() != null ? dto.getStatus() : (dto.isOutgoing() ? "SENT" : "DELIVERED")
        );

        jpaRepository.save(entity);
        return dto;
    }

    @Override
    public Optional<MessagePayloadDto> findById(String id) {
        if (id == null) return Optional.empty();
        return jpaRepository.findById(id).map(this::toDto);
    }

    @Override
    public List<MessagePayloadDto> findAll() {
        return jpaRepository.findAll().stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    @Override
    public List<MessagePayloadDto> findByPeerId(String peerId) {
        if (peerId == null) return List.of();
        return jpaRepository.findByPeerIdOrderByTimestampAsc(peerId).stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public void updateStatus(String messageId, String status) {
        if (messageId != null && status != null) {
            jpaRepository.updateStatus(messageId, status);
        }
    }

    @Override
    @Transactional
    public void markIncomingAsRead(String peerId) {
        if (peerId != null) {
            jpaRepository.markIncomingAsRead(peerId);
        }
    }

    @Override
    @Transactional
    public void clearAll() {
        jpaRepository.deleteAll();
    }

    @Override
    @Transactional
    public void deleteByPeerId(String peerId) {
        if (peerId != null) {
            jpaRepository.deleteByPeerId(peerId);
        }
    }

    private MessagePayloadDto toDto(MessageEntity entity) {
        if (entity == null) return null;
        return new MessagePayloadDto(
                entity.getId(),
                entity.getType(),
                entity.getSender(),
                entity.getRecipient(),
                entity.getBody(),
                entity.getTimestamp(),
                entity.isOutgoing(),
                entity.getStatus()
        );
    }
}
