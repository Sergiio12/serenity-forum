package com.serenity.forum.thread;

import com.serenity.forum.forum.CategoryRepository;
import org.springframework.stereotype.Component;

/**
 * Groups the thread-side repositories so service constructors stay lean.
 *
 * @param threads    repository of threads
 * @param categories repository of boards
 */
@Component
public record ThreadStores(ForumThreadRepository threads, CategoryRepository categories) {
}
