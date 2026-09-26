package com.yourname.messenger.dto;

import java.io.Serializable;

/**
 * Request payload when sending a message from the frontend to a peer.
 */
public class SendMessageRequestDto implements Serializable {

    private String targetPeerId;
    private String body;
    private String type = "text";

    public SendMessageRequestDto() {
    }

    public SendMessageRequestDto(String targetPeerId, String body) {
        this.targetPeerId = targetPeerId;
        this.body = body;
    }

    public String getTargetPeerId() {
        return targetPeerId;
    }

    public void setTargetPeerId(String targetPeerId) {
        this.targetPeerId = targetPeerId;
    }

    public String getBody() {
        return body;
    }

    public void setBody(String body) {
        this.body = body;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }
}
