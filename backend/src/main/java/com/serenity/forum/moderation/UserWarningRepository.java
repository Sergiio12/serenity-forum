package com.serenity.forum.moderation;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Repository of staff warnings.
 */
public interface UserWarningRepository extends JpaRepository<UserWarning, Long> {

    List<UserWarning> findByUserUsernameOrderByCreatedAtDesc(String username);

    List<UserWarning> findAllByOrderByCreatedAtDesc();

    long countByUserUsername(String username);
}
