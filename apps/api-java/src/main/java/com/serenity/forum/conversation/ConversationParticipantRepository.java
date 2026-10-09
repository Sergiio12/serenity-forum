package com.serenity.forum.conversation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link ConversationParticipant} memberships.
 */
public interface ConversationParticipantRepository extends JpaRepository<ConversationParticipant, Long> {

    /**
     * Inbox query: the active memberships of a member, newest activity first.
     */
    @Query(value = """
            select p from ConversationParticipant p
            join fetch p.conversation c join fetch c.creator
            where p.user.id = :userId and p.leftAt is null
            order by c.lastMessageAt desc, p.id desc
            """, countQuery = """
            select count(p) from ConversationParticipant p
            where p.user.id = :userId and p.leftAt is null
            """)
    Page<ConversationParticipant> findActiveInbox(@Param("userId") Long userId, Pageable pageable);

    /**
     * The active recipients of a whole page of conversations, with their
     * member rows loaded: the inbox renders every card from one read instead
     * of one per conversation. Ordered like the single-conversation listing.
     */
    @Query("""
            select p from ConversationParticipant p join fetch p.user
            where p.conversation.id in :conversationIds and p.leftAt is null
            order by p.joinedAt asc, p.id asc
            """)
    List<ConversationParticipant> findActiveByConversationIdIn(
            @Param("conversationIds") Collection<Long> conversationIds);

    /**
     * Finds the membership of a member inside one conversation.
     */
    Optional<ConversationParticipant> findByConversationIdAndUserId(Long conversationId, Long userId);

    /**
     * Lists the current recipients of a conversation, oldest first.
     */
    List<ConversationParticipant> findByConversationIdAndLeftAtIsNullOrderByJoinedAtAscIdAsc(Long conversationId);
}
