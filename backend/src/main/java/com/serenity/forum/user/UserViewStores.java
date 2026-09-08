package com.serenity.forum.user;

import com.serenity.forum.post.PostRepository;
import com.serenity.forum.profilepost.ProfilePostRepository;
import com.serenity.forum.thread.ForumThreadRepository;
import org.springframework.stereotype.Component;

/**
 * Groups the content repositories the profile view reads from so the service
 * constructor stays lean.
 *
 * @param threads threads authored by members
 * @param posts messages authored by members
 * @param wall wall posts (used for the member's current status line)
 */
@Component
public record UserViewStores(ForumThreadRepository threads, PostRepository posts,
        ProfilePostRepository wall) {
}
