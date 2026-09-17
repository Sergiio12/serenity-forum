package com.serenity.forum.conversation;

import com.serenity.forum.common.PublicRef;
import org.springframework.stereotype.Component;

/**
 * Resolves the conversation reference that travels in the URL —the random
 * public key— into the internal PK every service keeps using.
 */
@Component
public class ConversationRefs {

    private final ConversationRepository conversations;

    public ConversationRefs(ConversationRepository conversations) {
        this.conversations = conversations;
    }

    /** Internal id of the conversation named by the path variable, or 404. */
    public Long idOf(String ref) {
        return PublicRef.idOf(ref, conversations::findByPublicKey, Conversation::getId,
                "La conversación no existe.");
    }
}
