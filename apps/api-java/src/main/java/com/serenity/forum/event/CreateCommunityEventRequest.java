package com.serenity.forum.event;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;

/** Fields accepted when a staff member publishes a calendar entry. */
public record CreateCommunityEventRequest(
        @NotBlank @Size(max = 150) String title,
        @NotBlank @Size(max = 4000) String description,
        @NotNull Instant startsAt,
        Instant endsAt,
        @Size(max = 200) String location,
        @Size(max = 500) String meetingUrl,
        Boolean cancelled) {
}
