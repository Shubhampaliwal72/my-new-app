package com.yourname.messenger.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

/**
 * WebSocket Configuration: Configures STOMP over WebSocket broker.
 * Provides the communication bridge between the Spring Boot backend
 * and the Next.js frontend UI for incoming messages and presence events.
 */
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    @Override
    public void configureMessageBroker(MessageBrokerRegistry config) {
        // In-memory broker for topics (e.g. /topic/messages, /topic/presence)
        config.enableSimpleBroker("/topic");
        // Prefix for messages destined for @MessageMapping methods
        config.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        // Register WebSocket handshake endpoint with SockJS fallback
        registry.addEndpoint("/ws-messenger")
                .setAllowedOriginPatterns("http://localhost:*", "http://127.0.0.1:*", "app://*", "file://*")
                .withSockJS();
    }
}
