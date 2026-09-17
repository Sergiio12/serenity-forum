package com.serenity.forum.conversation;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Persistence access for {@link Conversation} aggregates. Listings always go
 * through the participant memberships, so no custom queries are needed here.
 */
public interface ConversationRepository extends JpaRepository<Conversation, Long> {

    /** Lookup by the public identifier shown in URLs. */
    Optional<Conversation> findByPublicKey(String publicKey);
}
