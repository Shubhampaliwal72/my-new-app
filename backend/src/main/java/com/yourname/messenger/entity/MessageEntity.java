package com.yourname.messenger.entity;

import jakarta.persistence.*;

/**
 * JPA Entity for Message records stored in local H2 file database.
 */
@Entity
@Table(name = "messages", indexes = {
        @Index(name = "idx_messages_peer_timestamp", columnList = "peerId, timestamp"),
        @Index(name = "idx_messages_status", columnList = "status")
})
public class MessageEntity {

    @Id
    @Column(name = "id", length = 64, nullable = false)
    private String id;

    @Column(name = "peer_id", length = 128, nullable = false)
    private String peerId;

    @Column(name = "msg_type", length = 32, nullable = false)
    private String type;

    @Column(name = "sender", length = 128, nullable = false)
    private String from;

    @Column(name = "recipient", length = 128, nullable = false)
    private String to;

    @Lob
    @Column(name = "body", nullable = false)
    private String body;

    @Column(name = "timestamp", nullable = false)
    private long timestamp;

    @Column(name = "is_outgoing", nullable = false)
    private boolean outgoing;

    @Column(name = "status", length = 32, nullable = false)
    private String status; // "SENT", "DELIVERED", "READ", "FAILED"

    public MessageEntity() {
    }

    public MessageEntity(String id, String peerId, String type, String from, String to, String body, long timestamp, boolean outgoing, String status) {
        this.id = id;
        this.peerId = peerId;
        this.type = type;
        this.from = from;
        this.to = to;
        this.body = body;
        this.timestamp = timestamp;
        this.outgoing = outgoing;
        this.status = status != null ? status : "SENT";
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getPeerId() {
        return peerId;
    }

    public void setPeerId(String peerId) {
        this.peerId = peerId;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public String getFrom() {
        return from;
    }

    public void setFrom(String from) {
        this.from = from;
    }

    public String getSender() {
        return from;
    }

    public void setSender(String sender) {
        this.from = sender;
    }

    public String getTo() {
        return to;
    }

    public void setTo(String to) {
        this.to = to;
    }

    public String getRecipient() {
        return to;
    }

    public void setRecipient(String recipient) {
        this.to = recipient;
    }

    public String getBody() {
        return body;
    }

    public void setBody(String body) {
        this.body = body;
    }

    public long getTimestamp() {
        return timestamp;
    }

    public void setTimestamp(long timestamp) {
        this.timestamp = timestamp;
    }

    public boolean isOutgoing() {
        return outgoing;
    }

    public void setOutgoing(boolean outgoing) {
        this.outgoing = outgoing;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }
}
