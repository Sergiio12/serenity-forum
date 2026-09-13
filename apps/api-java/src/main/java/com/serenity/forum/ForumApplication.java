package com.serenity.forum;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * Entry point of the Serenity forum REST API.
 *
 * <p>Serenity is a mental-health community forum styled after classic XenForo boards such as the
 * Hypixel forums: categorized boards, threads with replies and likes, member profiles, and a
 * trophy/title progression system.</p>
 */
@SpringBootApplication
@EnableScheduling
@ConfigurationPropertiesScan
public final class ForumApplication {

    private ForumApplication() {
        // Spring entry point, not meant to be instantiated manually.
    }

    public static void main(String[] args) {
        SpringApplication.run(ForumApplication.class, args);
    }
}
