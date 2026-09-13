package com.serenity.forum.bookmark;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.thread.ThreadService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Thread bookmarks: members star threads to find them quickly later. The list is
 * private to each member. A bookmark outlives its thread —hiding a thread no
 * longer removes the bookmarks pointing at it—, so the list only shows the ones
 * over visible threads: if the thread comes back, its bookmarks are still there.
 */
@Service
public class BookmarkService {

    private final BookmarkRepository bookmarkRepository;
    private final ThreadService threadService;
    private final UserService userService;

    public BookmarkService(BookmarkRepository bookmarkRepository, ThreadService threadService,
            UserService userService) {
        this.bookmarkRepository = bookmarkRepository;
        this.threadService = threadService;
        this.userService = userService;
    }

    /**
     * Toggles the bookmark of a member over a thread.
     */
    @Transactional
    public boolean toggle(long threadId, String username) {
        ForumThread thread = threadService.requireThread(threadId);
        ForumUser user = userService.requireUser(username);
        var existing = bookmarkRepository.findByThreadIdAndUserId(threadId, user.getId());
        if (existing.isPresent()) {
            bookmarkRepository.delete(existing.get());
            return false;
        }
        bookmarkRepository.save(new Bookmark(user, thread, Instant.now()));
        return true;
    }

    /**
     * Tells whether the viewer has bookmarked the thread (false when anonymous).
     */
    @Transactional(readOnly = true)
    public boolean isBookmarked(long threadId, String viewerUsername) {
        if (viewerUsername == null) {
            return false;
        }
        ForumUser user = userService.requireUser(viewerUsername);
        return bookmarkRepository.existsByThreadIdAndUserId(threadId, user.getId());
    }

    /**
     * Lists the saved threads of a member, newest bookmark first.
     */
    @Transactional(readOnly = true)
    public PageResponse<BookmarkDto> list(String username, int page, int size) {
        ForumUser user = userService.requireUser(username);
        Page<BookmarkDto> rows = bookmarkRepository
                .findVisibleByUserId(user.getId(), PageRequest.of(page, size))
                .map(this::toDto);
        return new PageResponse<>(rows.getContent(), rows.getNumber(), rows.getSize(),
                rows.getTotalElements(), rows.getTotalPages());
    }

    private BookmarkDto toDto(Bookmark bookmark) {
        ThreadListItemDto thread = threadService.toListItem(bookmark.getThread());
        return new BookmarkDto(bookmark.getCreatedAt(), thread);
    }
}
