package com.yourname.messenger.repository.jpa;

import com.yourname.messenger.entity.PeerEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface JpaPeerRepository extends JpaRepository<PeerEntity, String> {

    List<PeerEntity> findByStatus(String status);
}
