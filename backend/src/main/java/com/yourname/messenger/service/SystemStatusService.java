package com.yourname.messenger.service;

import com.yourname.messenger.dto.HealthResponseDto;

/**
 * Service interface for gathering local system and backend status.
 * Decouples the presentation controller from runtime metrics logic.
 */
public interface SystemStatusService {

    /**
     * Retrieves current system health and runtime metadata.
     *
     * @return HealthResponseDto containing status and details.
     */
    HealthResponseDto getSystemHealth();
}
