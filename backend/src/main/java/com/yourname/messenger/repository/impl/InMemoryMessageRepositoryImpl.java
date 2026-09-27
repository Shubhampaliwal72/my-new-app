package com.yourname.messenger.repository.impl;

import com.yourname.messenger.dto.MessagePayloadDto;
import com.yourname.messenger.repository.MessageRepository;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Thread-safe In-Memory fallback implementation of MessageRepository.
 */
@Component("inMemoryMessageRepository")
public class InMemoryMessageRepositoryImpl implements MessageRepository {

    private final Map<String, MessagePayloadDto> messageStorage = new ConcurrentHashMap<>();

    @Override
    public MessagePayloadDto save(MessagePayloadDto message) {
        if (message == null || message.getId() == null) {
            throw new IllegalArgumentException("Message and Message ID cannot be null");
        }
        messageStorage.put(message.getId(), message);
        return message;
    }

    @Override
    public Optional<MessagePayloadDto> findById(String id) {
        if (id == null) return Optional.empty();
        return Optional.ofNullable(messageStorage.get(id));
    }

    @Override
    public List<MessagePayloadDto> findAll() {
        return messageStorage.values().stream()
                .sorted(Comparator.comparingLong(MessagePayloadDto::getTimestamp))
                .collect(Collectors.toList());
    }

    @Override
    public List<MessagePayloadDto> findByPeerId(String peerId) {
        if (peerId == null) return List.of();
        return messageStorage.values().stream()
                .filter(m -> peerId.equals(m.getTo()) || peerId.equals(m.getFrom()))
                .sorted(Comparator.comparingLong(MessagePayloadDto::getTimestamp))
                .collect(Collectors.toList());
    }

    @Override
    public void updateStatus(String messageId, String status) {
        if (messageId != null && status != null) {
            MessagePayloadDto existing = messageStorage.get(messageId);
            if (existing != null) {
                existing.setStatus(status);
            }
        }
    }

    @Override
    public void markIncomingAsRead(String peerId) {
        if (peerId != null) {
            messageStorage.values().forEach(m -> {
                if ((peerId.equals(m.getTo()) || peerId.equals(m.getFrom())) && !m.isOutgoing()) {
                    m.setStatus("READ");
                }
            });
        }
    }

    @Override
    public void clearAll() {
        messageStorage.clear();
    }

    @Override
    public void clearConversation(String peerId) {
        if (peerId != null) {
            messageStorage.entrySet().removeIf(entry -> {
                MessagePayloadDto m = entry.getValue();
                return peerId.equals(m.getTo()) || peerId.equals(m.getFrom());
            });
        }
    }
}
