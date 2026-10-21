package com.serenity.forum.common;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.stereotype.Component;

/**
 * The version that is actually running, read once. Packaged jars carry it in
 * the Spring Boot build metadata; an IDE or an exploded test classpath has
 * none and reports {@value #DEVELOPMENT}. Shared by the health probe, the
 * metrics and the OpenAPI document so the three never disagree.
 */
@Component
public class ApplicationVersion {

    public static final String DEVELOPMENT = "dev";

    private final String value;

    public ApplicationVersion(ObjectProvider<BuildProperties> buildProperties) {
        BuildProperties build = buildProperties.getIfAvailable();
        String packaged = build == null ? null : build.getVersion();
        if (packaged == null || packaged.isBlank()) {
            packaged = ApplicationVersion.class.getPackage().getImplementationVersion();
        }
        value = packaged == null || packaged.isBlank() ? DEVELOPMENT : packaged;
    }

    public String value() {
        return value;
    }
}
