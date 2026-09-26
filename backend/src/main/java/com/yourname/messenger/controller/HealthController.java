package com.yourname.messenger.controller;

import com.yourname.messenger.dto.HealthResponseDto;
import com.yourname.messenger.facade.MessengerFacade;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * HealthController: REST endpoint exposed at /api/health.
 * Consumed by the Electron main process for startup readiness verification
 * and by the frontend UI to display backend connectivity.
 *
 * Adheres to Layered Architecture: delegates directly to MessengerFacade.
 */
@RestController
@RequestMapping("/api/health")
public class HealthController {

    private final MessengerFacade messengerFacade;

    public HealthController(MessengerFacade messengerFacade) {
        this.messengerFacade = messengerFacade;
    }

    @GetMapping
    public ResponseEntity<HealthResponseDto> getHealth() {
        HealthResponseDto health = messengerFacade.checkHealth();
        return ResponseEntity.ok(health);
    }
}
