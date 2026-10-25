package com.serenity.forum.auth;

import com.serenity.forum.user.ForumUser;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/** The passkeys of the members; one row per key, removed for real when retired. */
public interface PasskeyCredentialRepository extends JpaRepository<PasskeyCredential, Long> {

    List<PasskeyCredential> findByUserOrderByCreatedAtAsc(ForumUser user);

    long countByUser(ForumUser user);

    Optional<PasskeyCredential> findByCredentialId(String credentialId);

    Optional<PasskeyCredential> findByIdAndUser(Long id, ForumUser user);
}
