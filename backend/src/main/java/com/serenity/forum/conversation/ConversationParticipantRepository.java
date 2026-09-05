package com.serenity.forum.conversation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link ConversationParticipant} memberships.
 */
public interface ConversationParticipantRepository extends JpaRepository<ConversationParticipant, Long> {

    /**
     * Inbox query: the active memberships of a member, newest activity first.
     */
    @Query("""
            select p from ConversationParticipant p
            where p.user.id = :userId and p.leftAt is null
            order by p.conversation.lastMessageAt desc, p.id desc
            """)
    Page<ConversationParticipant> findActiveInbox(@Param("userId") Long userId, Pageable pageable);

    /**
     * Finds the membership of a member inside one conversation.
     */
    Optional<ConversationParticipant> findByConversationIdAndUserId(Long conversationId, Long userId);

    /**
     * Lists the current recipients of a conversation, oldest first.
     */
    List<ConversationParticipant> findByConversationIdAndLeftAtIsNullOrderByJoinedAtAscIdAsc(Long conversationId);
}
