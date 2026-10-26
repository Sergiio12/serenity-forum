package com.serenity.forum.common;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Component;

/**
 * Row locks for the writes that move a denormalised counter ({@code like_count},
 * {@code likes_received}, {@code reply_count}, {@code post_count}) on entities
 * that were loaded before the decision to write was taken (S-71).
 *
 * <p>Each entity is re-read {@code FOR UPDATE} and its in-memory state replaced
 * by the row just locked, so the increment that follows starts from the value
 * no other transaction can change until this one commits. An uninitialised
 * proxy is simply loaded under the lock. Pending changes on the entity are
 * discarded by the re-read: lock before modifying.
 *
 * <p>Every counter write takes its rows in the same order —message, thread,
 * member— so two of them cannot wait for each other.
 */
@Component
public class RowLocks {

    @PersistenceContext
    private EntityManager entityManager;

    /** Locks the rows of the given managed entities, in the order given. */
    public void lock(Object... entities) {
        for (Object entity : entities) {
            entityManager.refresh(entity, LockModeType.PESSIMISTIC_WRITE);
        }
    }
}
