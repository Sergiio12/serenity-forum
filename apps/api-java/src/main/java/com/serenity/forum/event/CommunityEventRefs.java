package com.serenity.forum.event;

import com.serenity.forum.common.PublicRef;
import org.springframework.stereotype.Component;

/** Resolves a calendar public key (or a staff-only numeric reference) to its id. */
@Component
public class CommunityEventRefs {

    private final CommunityEventRepository events;

    public CommunityEventRefs(CommunityEventRepository events) {
        this.events = events;
    }

    /** Internal id of the event named by a route variable, or a 404. */
    public Long idOf(String ref) {
        return PublicRef.idOf(ref, events::findByPublicKey, CommunityEvent::getId,
                "El evento no existe.");
    }
}
