package com.yourname.messenger.repository.impl;

import com.yourname.messenger.dto.PeerDto;
import com.yourname.messenger.repository.PeerRepository;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Thread-safe In-Memory implementation of PeerRepository for Phase 1.
 * Will be backed by Spring Data JPA in Phase 2 without altering service logic.
 */
@Repository
public class InMemoryPeerRepositoryImpl implements PeerRepository {

    private final Map<String, PeerDto> peerStorage = new ConcurrentHashMap<>();

    @Override
    public PeerDto save(PeerDto peer) {
        if (peer == null || peer.getId() == null) {
            throw new IllegalArgumentException("Peer and Peer ID cannot be null");
        }
        peerStorage.put(peer.getId(), peer);
        return peer;
    }

    @Override
    public Optional<PeerDto> findById(String id) {
        if (id == null) return Optional.empty();
        return Optional.ofNullable(peerStorage.get(id));
    }

    @Override
    public List<PeerDto> findAll() {
        return new ArrayList<>(peerStorage.values());
    }

    @Override
    public List<PeerDto> findOnlinePeers() {
        return peerStorage.values().stream()
                .filter(p -> "ONLINE".equalsIgnoreCase(p.getStatus()))
                .collect(Collectors.toList());
    }

    @Override
    public void deleteById(String id) {
        if (id != null) {
            peerStorage.remove(id);
        }
    }

    @Override
    public void deleteMatching(java.util.function.Predicate<PeerDto> predicate) {
        if (predicate != null) {
            peerStorage.entrySet().removeIf(entry -> predicate.test(entry.getValue()));
        }
    }

    @Override
    public void pruneInactivePeers(long expirationThresholdMs) {
        long now = System.currentTimeMillis();
        peerStorage.values().forEach(peer -> {
            if ("ONLINE".equalsIgnoreCase(peer.getStatus())) {
                if (now - peer.getLastSeenEpochMs() > expirationThresholdMs) {
                    peer.setStatus("OFFLINE");
                }
            }
        });
    }
}
