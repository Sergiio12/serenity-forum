package com.serenity.forum.profilepost;

import org.springframework.stereotype.Component;

/**
 * Groups the wall repositories so the service constructor stays lean.
 *
 * @param posts wall posts
 * @param likes wall post likes
 */
@Component
public record WallStores(ProfilePostRepository posts, ProfilePostLikeRepository likes) {
}
