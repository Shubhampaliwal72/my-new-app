package com.yourname.messenger.repository;

import com.yourname.messenger.dto.PeerDto;

import java.util.List;
import java.util.Optional;

/**
 * Repository interface for peer contacts and discovery records.
 * Follows the Repository Pattern from the architecture spec.
 * In Phase 2, this will be implemented via Spring Data JPA with zero changes to callers.
 */
public interface PeerRepository {

    PeerDto save(PeerDto peer);

    Optional<PeerDto> findById(String id);

    List<PeerDto> findAll();

    List<PeerDto> findOnlinePeers();

    void deleteById(String id);

    void deleteMatching(java.util.function.Predicate<PeerDto> predicate);

    void pruneInactivePeers(long expirationThresholdMs);
}
