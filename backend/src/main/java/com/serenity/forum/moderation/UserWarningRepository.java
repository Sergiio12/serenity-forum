package com.serenity.forum.moderation;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Repository of staff warnings.
 */
public interface UserWarningRepository extends JpaRepository<UserWarning, Long> {

    List<UserWarning> findByUserUsernameOrderByCreatedAtDesc(String username);

    List<UserWarning> findAllByOrderByCreatedAtDesc();

    @org.springframework.data.jpa.repository.Query(
            "SELECT COALESCE(SUM(w.points), 0) FROM UserWarning w WHERE w.user.username = :username")
    long sumPointsByUsername(String username);

    long countByUserUsername(String username);
}
