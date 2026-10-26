package com.serenity.forum.trophy;

/**
 * One step of the member-title ladder: the title, the trophy points that
 * unlock it and the slug {@code GET /api/members?rank=} accepts. Published so
 * the help page shows the same ladder the server resolves, instead of a copy
 * typed by hand, and can send the reader to the members on each step.
 */
public record MemberTitleDto(String title, int requiredPoints, String slug) {

    static MemberTitleDto from(MemberTitle title) {
        return new MemberTitleDto(title.getDisplayName(), title.getRequiredPoints(), title.getSlug());
    }
}
