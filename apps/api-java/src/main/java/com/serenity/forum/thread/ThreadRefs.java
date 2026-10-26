package com.serenity.forum.thread;

import com.serenity.forum.common.PublicRef;
import org.springframework.stereotype.Component;

/**
 * Resolves the thread reference that travels in the URL —the random public
 * key on the public site, the numeric id from the staff consoles— into the
 * internal PK every service keeps using.
 */
@Component
public class ThreadRefs {

    private final ForumThreadRepository threads;

    public ThreadRefs(ForumThreadRepository threads) {
        this.threads = threads;
    }

    /** Internal id of the thread named by the path variable, or 404. */
    public Long idOf(String ref) {
        return PublicRef.idOf(ref, threads::findByPublicKeyIncludingHidden, ForumThread::getId,
                "El hilo no existe.");
    }
}
