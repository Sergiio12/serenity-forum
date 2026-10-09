package com.serenity.forum.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Bounded local storage for user-uploaded media. The directory is outside the
 * application classpath so a deployment can mount it independently, and the
 * limits are explicit rather than hidden in a controller.
 */
@ConfigurationProperties(prefix = "serenity.storage")
public record StorageProperties(String avatarDirectory, long maxAvatarBytes, int maxAvatarPixels,
        int maxAvatarDimension) {

    public StorageProperties {
        if (avatarDirectory == null || avatarDirectory.isBlank()) {
            throw new IllegalArgumentException("serenity.storage.avatar-directory no puede estar vacío");
        }
        if (maxAvatarBytes <= 0 || maxAvatarPixels <= 0 || maxAvatarDimension <= 0) {
            throw new IllegalArgumentException("Los límites de avatar deben ser positivos");
        }
    }
}
