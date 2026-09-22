package com.serenity.forum.user;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Repository of member settings.
 */
public interface UserSettingsRepository extends JpaRepository<UserSettings, Long> {

    Optional<UserSettings> findByUserId(Long userId);

    /** The settings of many members at once, for the listings that render their cards. */
    List<UserSettings> findByUserIdIn(Collection<Long> userIds);
}
