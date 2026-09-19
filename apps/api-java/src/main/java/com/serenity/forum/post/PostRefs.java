package com.serenity.forum.post;

import com.serenity.forum.common.PublicRef;
import org.springframework.stereotype.Component;

/**
 * Resolves the post reference that travels in the URL —the random public
 * key on the thread page, the numeric id from the staff consoles— into
 * the internal PK every service keeps using.
 */
@Component
public class PostRefs {

    private final PostRepository posts;

    public PostRefs(PostRepository posts) {
        this.posts = posts;
    }

    /** Internal id of the post named by the path variable, or 404. */
    public Long idOf(String ref) {
        return PublicRef.idOf(ref, posts::findByPublicKey, Post::getId,
                "El mensaje no existe.");
    }
}
