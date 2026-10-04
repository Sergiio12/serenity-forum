package com.serenity.forum.resource;

import com.serenity.forum.common.PublicRef;
import org.springframework.stereotype.Component;

/** Resolves a resource public key (or a numeric staff reference) to its id. */
@Component
public class ForumResourceRefs {

    private final ForumResourceRepository resources;

    public ForumResourceRefs(ForumResourceRepository resources) {
        this.resources = resources;
    }

    /** Internal id of the resource named by a route variable, or a 404. */
    public Long idOf(String ref) {
        return PublicRef.idOf(ref, resources::findByPublicKey, ForumResource::getId,
                "El recurso no existe.");
    }
}
