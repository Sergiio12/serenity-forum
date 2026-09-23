package com.serenity.forum.thread;

import com.serenity.forum.bookmark.BookmarkRepository;
import com.serenity.forum.category.CategoryRepository;
import com.serenity.forum.tag.ThreadTagRepository;
import org.springframework.stereotype.Component;

/**
 * Groups the thread-side repositories so service constructors stay lean.
 *
 * @param threads    repository of threads
 * @param categories repository of boards
 * @param threadTags repository of the thread-to-tag links
 */
@Component
public record ThreadStores(ForumThreadRepository threads, CategoryRepository categories,
        ThreadTagRepository threadTags, BookmarkRepository bookmarks) {
}
