package com.serenity.forum.health;

import java.sql.Connection;
import java.sql.SQLException;
import javax.sql.DataSource;

import com.serenity.forum.common.ApplicationVersion;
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

    private static final int READINESS_TIMEOUT_SECONDS = 2;

    private final String version;
    private final DataSource dataSource;

    public HealthController(ApplicationVersion version, DataSource dataSource) {
        this.version = version.value();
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
