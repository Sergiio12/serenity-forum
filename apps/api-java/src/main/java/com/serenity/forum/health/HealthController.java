package com.serenity.forum.health;

import java.sql.Connection;
import java.sql.SQLException;
import javax.sql.DataSource;

import org.springframework.boot.info.BuildProperties;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Minimal liveness endpoint for load balancers and smoke tests.
 */
@RestController
@RequestMapping("/api/health")
public class HealthController {

    private static final String DEVELOPMENT_VERSION = "dev";
    private static final int READINESS_TIMEOUT_SECONDS = 2;

    private final String version;
    private final DataSource dataSource;

    /**
     * Build metadata is optional while running from an IDE or an exploded test
     * classpath. Packaged jars receive it from the Spring Boot build-info goal.
     */
    public HealthController(ObjectProvider<BuildProperties> buildProperties, DataSource dataSource) {
        BuildProperties build = buildProperties.getIfAvailable();
        String packagedVersion = build == null ? null : build.getVersion();
        if (packagedVersion == null || packagedVersion.isBlank()) {
            packagedVersion = HealthController.class.getPackage().getImplementationVersion();
        }
        version = packagedVersion == null || packagedVersion.isBlank()
                ? DEVELOPMENT_VERSION : packagedVersion;
        this.dataSource = dataSource;
    }

    /**
     * Returns the liveness status and the version that is actually running.
     */
    @GetMapping
    public HealthResponse health() {
        return new HealthResponse("UP", version);
    }

    /**
     * Checks that the application can obtain a database connection. The probe
     * is intentionally separate from liveness: a process can be alive while
     * waiting for its database, and a load balancer must not send it traffic in
     * that state.
     */
    @GetMapping("/ready")
    public ResponseEntity<HealthResponse> readiness() {
        try (Connection connection = dataSource.getConnection()) {
            if (connection.isValid(READINESS_TIMEOUT_SECONDS)) {
                return ResponseEntity.ok(new HealthResponse("READY", version));
            }
        } catch (SQLException ignored) {
            // Keep driver details and connection URLs out of the public probe.
        }
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(new HealthResponse("DOWN", version));
    }
}
