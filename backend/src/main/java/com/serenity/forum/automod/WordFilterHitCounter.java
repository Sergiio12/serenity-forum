package com.serenity.forum.automod;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Counts the messages caught by a rule, in a transaction of its own.
 *
 * <p>It has to be separate and cannot reuse the caller's transaction: when a
 * rule blocks a message the publication is refused with an exception, which
 * rolls the caller's transaction back. Counting inside it would silently drop
 * exactly the hits an administrator most needs to see.
 */
@Component
public class WordFilterHitCounter {

    private final WordFilterRepository repository;

    public WordFilterHitCounter(WordFilterRepository repository) {
        this.repository = repository;
    }

    /**
     * Registers one more message caught by the rule, surviving a rollback of
     * the publication that tripped it.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void register(long filterId) {
        repository.findById(filterId).ifPresent(filter -> {
            filter.registerHit();
            repository.save(filter);
        });
    }
}
