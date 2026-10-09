package com.serenity.forum.event;

import com.serenity.forum.user.MemberCardDto;
import java.time.Instant;

/** Public representation of one calendar entry. */
public record CommunityEventDto(
        String publicKey,
        String title,
        String description,
        Instant startsAt,
        Instant endsAt,
        String location,
        String meetingUrl,
        boolean cancelled,
        MemberCardDto organizer) {
}
