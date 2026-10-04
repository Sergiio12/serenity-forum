package com.serenity.forum.health;

import org.springframework.boot.info.BuildProperties;
import org.springframework.beans.factory.ObjectProvider;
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

    private final String version;

    /**
     * Build metadata is optional while running from an IDE or an exploded test
     * classpath. Packaged jars receive it from the Spring Boot build-info goal.
     */
    public HealthController(ObjectProvider<BuildProperties> buildProperties) {
        BuildProperties build = buildProperties.getIfAvailable();
        String packagedVersion = build == null ? null : build.getVersion();
        if (packagedVersion == null || packagedVersion.isBlank()) {
            packagedVersion = HealthController.class.getPackage().getImplementationVersion();
        }
        version = packagedVersion == null || packagedVersion.isBlank()
                ? DEVELOPMENT_VERSION : packagedVersion;
    }

    /**
     * Returns the liveness status and the version that is actually running.
     */
    @GetMapping
    public HealthResponse health() {
        return new HealthResponse("UP", version);
    }
}
