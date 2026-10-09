package com.serenity.forum.user;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Hard deletion of the rows that belong to one member and to nobody else's
 * conversation: the mood journal, the push subscriptions, the bookmarks, the
 * watched threads and tags and the follow graph (ADR 0018).
 *
 * <p>Native SQL on purpose: these tables carry {@code deleted} flags or
 * Envers history that a JPQL delete would respect or leave behind, and a
 * tombstone must not keep a diary that nobody can read any more. The
 * revision tables of the audited ones ({@code mood_entries_aud},
 * {@code push_subscriptions_aud}) go with the live rows. Posts, replies,
 * wall and private messages are not touched: they are part of other
 * people's threads and stay under the reserved username (V15).</p>
 */
@Component
public class PersonalDataEraser {

    /** How many rows each statement removed, for the audit trail. */
    public record Erased(int moodEntries, int pushSubscriptions, int bookmarks, int watches, int follows) {

        /** Total rows removed across every table. */
        public int total() {
            return moodEntries + pushSubscriptions + bookmarks + watches + follows;
        }

        /** One-line summary for the audit record. */
        public String summary() {
            return "ánimo " + moodEntries + ", push " + pushSubscriptions + ", marcadores " + bookmarks
                    + ", seguimientos de hilos y etiquetas " + watches + ", seguidos y seguidores " + follows;
        }
    }

    @PersistenceContext
    private EntityManager entityManager;

    /** Removes every personal row of the member and returns the counts. */
    @Transactional
    public Erased eraseAllOf(Long userId) {
        entityManager.flush();
        // History first, live rows after: the counts reported are the live ones.
        delete("delete from mood_entries_aud where user_id = ?1", userId);
        int moods = delete("delete from mood_entries where user_id = ?1", userId);
        delete("delete from push_subscriptions_aud where user_id = ?1", userId);
        int push = delete("delete from push_subscriptions where user_id = ?1", userId);
        int bookmarks = delete("delete from bookmarks where user_id = ?1", userId);
        int threadWatches = delete("delete from thread_watches where user_id = ?1", userId);
        int tagWatches = delete("delete from tag_watches where user_id = ?1", userId);
        int follows = delete("delete from user_follows where follower_id = ?1 or followed_id = ?1", userId);
        entityManager.clear();
        return new Erased(moods, push, bookmarks, threadWatches + tagWatches, follows);
    }

    private int delete(String sql, Long userId) {
        return entityManager.createNativeQuery(sql).setParameter(1, userId).executeUpdate();
    }
}
