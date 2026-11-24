package com.serenity.forum.conversation;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

/**
 * Persistence access for {@link ConversationMessage} rows.
 */
public interface ConversationMessageRepository extends JpaRepository<ConversationMessage, Long> {

    /**
     * Size of the whole history, so a capped window can say how much it hides.
     */
    long countByConversationId(Long conversationId);

    /**
     * Newest messages first with their authors loaded: the window a long
     * conversation opens on, rendered without one read per author.
     */
    @Query("select m from ConversationMessage m join fetch m.author where m.conversation.id = :conversationId "
            + "order by m.id desc")
    List<ConversationMessage> findWindowNewestFirst(@Param("conversationId") Long conversationId, Pageable pageable);

    /**
     * The same window cut at an instant: what a participant who left can
     * still read (S-93), the history as it was when they walked out.
     */
    @Query("select m from ConversationMessage m join fetch m.author where m.conversation.id = :conversationId "
            + "and m.createdAt <= :until order by m.id desc")
    List<ConversationMessage> findWindowNewestFirstUntil(@Param("conversationId") Long conversationId,
            @Param("until") Instant until, Pageable pageable);

    /** Older messages before a stable cursor, even while new messages arrive. */
    @Query("select m from ConversationMessage m join fetch m.author where m.conversation.id = :conversationId "
            + "and m.id < :before order by m.id desc")
    List<ConversationMessage> findOlder(@Param("conversationId") Long conversationId,
            @Param("before") Long before, Pageable pageable);

    /** An ex-participant can page only through the history visible when they left. */
    @Query("select m from ConversationMessage m join fetch m.author where m.conversation.id = :conversationId "
            + "and m.id < :before and m.createdAt <= :until order by m.id desc")
    List<ConversationMessage> findOlderUntil(@Param("conversationId") Long conversationId,
            @Param("before") Long before, @Param("until") Instant until, Pageable pageable);

    long countByConversationIdAndCreatedAtLessThanEqual(Long conversationId, Instant until);

    /**
     * The newest message of each of the given conversations, author loaded:
     * the previews of a whole inbox page in one read.
     */
    @Query("select m from ConversationMessage m join fetch m.author where m.id in "
            + "(select max(o.id) from ConversationMessage o where o.conversation.id in :conversationIds "
            + "group by o.conversation.id)")
    List<ConversationMessage> findLatestByConversationIdIn(@Param("conversationIds") Collection<Long> conversationIds);

    /**
     * Unread messages of a member per conversation —written by somebody else
     * after their last read— for a whole inbox page; conversations with
     * nothing unread are simply absent.
     */
    @Query("""
            select m.conversation.id, count(m) from ConversationParticipant p
            join ConversationMessage m on m.conversation = p.conversation
            where p.user.id = :userId and p.conversation.id in :conversationIds
              and m.author.id <> :userId
              and m.createdAt > coalesce(p.lastReadAt, :epoch)
            group by m.conversation.id
            """)
    List<Object[]> countUnreadByConversation(@Param("userId") Long userId,
            @Param("conversationIds") Collection<Long> conversationIds, @Param("epoch") Instant epoch);

    /**
     * The private messages a member sent —only theirs: what the other party
     * wrote is the other party's data—, oldest first, for the data export.
     */
    @Query("select m from ConversationMessage m join fetch m.conversation where m.author.id = :authorId "
            + "order by m.id asc")
    List<ConversationMessage> findAllByAuthorForExport(@Param("authorId") Long authorId, Pageable pageable);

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
