package com.yourname.messenger.facade.impl;

import com.yourname.messenger.dto.HealthResponseDto;
import com.yourname.messenger.facade.MessengerFacade;
import com.yourname.messenger.service.SystemStatusService;
import org.springframework.stereotype.Component;

/**
 * Concrete implementation of MessengerFacade.
 * Uses constructor-based dependency injection (Dependency Inversion principle).
 */
@Component
public class MessengerFacadeImpl implements MessengerFacade {

    private final SystemStatusService systemStatusService;

    public MessengerFacadeImpl(SystemStatusService systemStatusService) {
        this.systemStatusService = systemStatusService;
    }

    @Override
    public HealthResponseDto checkHealth() {
        return systemStatusService.getSystemHealth();
    }
}
