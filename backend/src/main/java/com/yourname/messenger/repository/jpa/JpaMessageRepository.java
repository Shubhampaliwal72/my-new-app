package com.yourname.messenger.repository.jpa;

import com.yourname.messenger.entity.MessageEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface JpaMessageRepository extends JpaRepository<MessageEntity, String> {

    List<MessageEntity> findByPeerIdOrderByTimestampAsc(String peerId);

    @Modifying
    @Query("UPDATE MessageEntity m SET m.status = :status WHERE m.id = :id")
    int updateStatus(@Param("id") String id, @Param("status") String status);

    @Modifying
    @Query("UPDATE MessageEntity m SET m.status = 'READ' WHERE m.peerId = :peerId AND m.outgoing = false AND m.status != 'READ'")
    int markIncomingAsRead(@Param("peerId") String peerId);

    void deleteByPeerId(String peerId);
}
