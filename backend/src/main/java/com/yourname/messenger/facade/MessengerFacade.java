package com.yourname.messenger.facade;

import com.yourname.messenger.dto.HealthResponseDto;

/**
 * MessengerFacade: Primary facade mediating between REST/WebSocket controller
 * endpoints and the underlying domain services (Discovery, Messaging, Storage).
 *
 * Implements the Facade Pattern specified in the architectural guidelines.
 * Insulates the frontend from socket internals, thread synchronization,
 * and persistence details.
 */
public interface MessengerFacade {

    /**
     * Obtains the overall backend health and subsystem statuses.
     *
     * @return HealthResponseDto containing readiness data.
     */
    HealthResponseDto checkHealth();
}
