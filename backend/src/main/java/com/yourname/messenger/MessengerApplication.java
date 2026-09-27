package com.yourname.messenger;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Main entry point for the LAN Messenger embedded local backend.
 * Responsible for bootstrapping Spring Boot, local embedded H2 DB,
 * WebSocket broker, and scheduling for UDP discovery/heartbeats.
 */
@SpringBootApplication
@EnableScheduling
@EnableJpaRepositories(basePackages = "com.yourname.messenger.repository.jpa")
public class MessengerApplication {

    public static void main(String[] args) {
        SpringApplication.run(MessengerApplication.class, args);
    }
}
