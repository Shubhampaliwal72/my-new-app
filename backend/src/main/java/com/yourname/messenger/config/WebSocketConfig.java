package com.yourname.messenger.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

/**
 * WebSocket Configuration: Configures STOMP over WebSocket broker.
 * Provides the communication bridge between the Spring Boot backend
 * and the frontend UI for incoming messages and presence events.
 *
 * Configured with consistent allowed origins matching WebConfig.
 */
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    @Override
    public void configureMessageBroker(MessageBrokerRegistry config) {
        config.enableSimpleBroker("/topic");
        config.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        // Native WebSocket endpoint for SimpleStompClient (new WebSocket(...))
        registry.addEndpoint("/ws-messenger")
                .setAllowedOrigins("*");

        // SockJS fallback endpoint
        registry.addEndpoint("/ws-messenger")
                .setAllowedOrigins("*")
                .withSockJS();
    }
}
