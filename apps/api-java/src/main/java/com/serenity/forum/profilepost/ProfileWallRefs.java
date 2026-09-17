package com.serenity.forum.profilepost;

import com.serenity.forum.common.PublicRef;
import org.springframework.stereotype.Component;

/**
 * Resolves the wall references that travel in the URL —the random public
 * keys posted by the profile page, the numeric ids of the staff consoles—
 * into the internal PKs every service keeps using.
 */
@Component
public class ProfileWallRefs {

    private final ProfilePostRepository posts;
    private final ProfilePostCommentRepository comments;

    public ProfileWallRefs(ProfilePostRepository posts, ProfilePostCommentRepository comments) {
        this.posts = posts;
        this.comments = comments;
    }

    /** Internal id of the wall post named by the path variable, or 404. */
    public Long postIdOf(String ref) {
        return PublicRef.idOf(ref, posts::findByPublicKey, ProfilePost::getId,
                "El mensaje del muro no existe.");
    }

    /** Internal id of the wall comment named by the path variable, or 404. */
    public Long commentIdOf(String ref) {
        return PublicRef.idOf(ref, comments::findByPublicKey, ProfilePostComment::getId,
                "El comentario del muro no existe.");
    }
}
