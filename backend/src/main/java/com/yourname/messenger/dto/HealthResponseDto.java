package com.yourname.messenger.dto;

import java.io.Serializable;
import java.util.Map;

/**
 * Data Transfer Object for system health & readiness responses.
 * Adheres to DRY by defining the exact JSON contract consumed by
 * the Electron shell and frontend UI.
 */
public class HealthResponseDto implements Serializable {

    private String status;
    private String appName;
    private String version;
    private long uptimeSeconds;
    private int port;
    private String javaVersion;
    private Map<String, Object> details;

    public HealthResponseDto() {
    }

    public HealthResponseDto(String status, String appName, String version, 
                             long uptimeSeconds, int port, String javaVersion, 
                             Map<String, Object> details) {
        this.status = status;
        this.appName = appName;
        this.version = version;
        this.uptimeSeconds = uptimeSeconds;
        this.port = port;
        this.javaVersion = javaVersion;
        this.details = details;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getAppName() {
        return appName;
    }

    public void setAppName(String appName) {
        this.appName = appName;
    }

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public long getUptimeSeconds() {
        return uptimeSeconds;
    }

    public void setUptimeSeconds(long uptimeSeconds) {
        this.uptimeSeconds = uptimeSeconds;
    }

    public int getPort() {
        return port;
    }

    public void setPort(int port) {
        this.port = port;
    }

    public String getJavaVersion() {
        return javaVersion;
    }

    public void setJavaVersion(String javaVersion) {
        this.javaVersion = javaVersion;
    }

    public Map<String, Object> getDetails() {
        return details;
    }

    public void setDetails(Map<String, Object> details) {
        this.details = details;
    }
}
