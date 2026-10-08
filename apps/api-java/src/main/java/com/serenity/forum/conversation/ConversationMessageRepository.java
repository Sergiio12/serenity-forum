package com.serenity.forum.conversation;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link ConversationMessage} rows.
 */
public interface ConversationMessageRepository extends JpaRepository<ConversationMessage, Long> {

    /**
     * Loads the messages of a conversation in order.
     */
    List<ConversationMessage> findByConversationIdOrderByIdAsc(Long conversationId, Pageable pageable);

    /**
     * Newest messages first: the window a long conversation opens on.
     */
    List<ConversationMessage> findByConversationIdOrderByIdDesc(Long conversationId, Pageable pageable);

    /**
     * Size of the whole history, so a capped window can say how much it hides.
     */
    long countByConversationId(Long conversationId);

    /**
     * Returns the newest message of a conversation, for inbox previews.
     */
    Optional<ConversationMessage> findFirstByConversationIdOrderByIdDesc(Long conversationId);

    /**
     * The private messages a member sent —only theirs: what the other party
     * wrote is the other party's data—, oldest first, for the data export.
     */
    @Query("select m from ConversationMessage m join fetch m.conversation where m.author.id = :authorId "
            + "order by m.id asc")
    List<ConversationMessage> findAllByAuthorForExport(@Param("authorId") Long authorId, Pageable pageable);

    /**
     * Counts the messages of a conversation written after the given instant by somebody else.
     */
    long countByConversationIdAndAuthorIdNotAndCreatedAtAfter(Long conversationId, Long authorId, Instant after);

    /**
     * Counts every unread message of a member across their active conversations.
     */
    @Query("""
            select count(m) from ConversationParticipant p
            join ConversationMessage m on m.conversation = p.conversation
            where p.user.id = :userId and p.leftAt is null
              and m.author.id <> :userId
              and m.createdAt > coalesce(p.lastReadAt, :epoch)
            """)
    long countUnreadForUser(@Param("userId") Long userId, @Param("epoch") Instant epoch);
}
