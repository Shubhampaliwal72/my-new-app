package com.yourname.messenger.dto;

import java.io.Serializable;
import java.util.UUID;

/**
 * MessagePayloadDto: Strict, structured contract for LAN messenger messages.
 * Contains: type, from, to, body, timestamp, and unique id.
 */
public class MessagePayloadDto implements Serializable {

    private String id;
    private String type; // "text" (Stage 1), forward-compatible for "file", "image", etc.
    private String from; // Sender display name or identifier
    private String to;   // Target peer ID or recipient identifier ("*" for broadcast)
    private String body; // Message content
    private long timestamp;
    private boolean outgoing;

    public MessagePayloadDto() {
        this.id = UUID.randomUUID().toString();
        this.type = "text";
        this.timestamp = System.currentTimeMillis();
    }

    public MessagePayloadDto(String id, String type, String from, String to, String body, long timestamp, boolean outgoing) {
        this.id = id != null ? id : UUID.randomUUID().toString();
        this.type = type != null ? type : "text";
        this.from = from;
        this.to = to;
        this.body = body;
        this.timestamp = timestamp;
        this.outgoing = outgoing;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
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

    public String getTo() {
        return to;
    }

    public void setTo(String to) {
        this.to = to;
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
}
