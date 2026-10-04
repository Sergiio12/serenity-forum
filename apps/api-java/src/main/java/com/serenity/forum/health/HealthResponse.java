package com.serenity.forum.health;

/**
 * Liveness response used by load balancers and external monitors.
 *
 * @param status current liveness state
 * @param version application version from the packaged build metadata, or
 *                {@code dev} when the API is running from an exploded classpath
 */
public record HealthResponse(String status, String version) {
}
