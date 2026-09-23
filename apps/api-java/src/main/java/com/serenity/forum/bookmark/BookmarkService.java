package com.serenity.forum.bookmark;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.thread.ThreadService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserService;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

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
     * Lists the saved threads of a member, newest bookmark first.
     */
    @Transactional(readOnly = true)
    public PageResponse<BookmarkDto> list(String username, int page, int size) {
        ForumUser user = userService.requireUser(username);
        Page<Bookmark> rows = bookmarkRepository.findVisibleByUserId(user.getId(), Pagination.limited(page, size));
        // The threads are rendered as one listing —tags, latest message and
        // author cards batched— rather than one by one: a page of saved
        // threads used to cost four statements per row.
        List<ThreadListItemDto> threads = threadService.toListItems(rows.getContent().stream()
                .map(Bookmark::getThread).toList());
        List<BookmarkDto> items = new ArrayList<>(threads.size());
        for (int i = 0; i < threads.size(); i++) {
            items.add(new BookmarkDto(rows.getContent().get(i).getCreatedAt(), threads.get(i)));
        }
        return new PageResponse<>(items, rows.getNumber(), rows.getSize(),
                rows.getTotalElements(), rows.getTotalPages());
    }
}
