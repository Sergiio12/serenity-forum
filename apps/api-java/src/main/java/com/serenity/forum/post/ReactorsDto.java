package com.serenity.forum.post;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Who reacted to a message, XenForo's «members who reacted» overlay: the
 * total, one group per reaction kind in the fixed order of the kinds, and
 * inside each group the members, latest first.
 *
 * @param total  reactions the message received
 * @param groups one entry per kind with at least one reaction
 */
public record ReactorsDto(long total, List<Group> groups) {

    /** The members who chose one reaction kind. */
    public record Group(String type, String label, long count, List<Reactor> members) {
    }

    /** One member and the moment she reacted. */
    public record Reactor(MemberCardDto member, Instant reactedAt) {
    }
}
