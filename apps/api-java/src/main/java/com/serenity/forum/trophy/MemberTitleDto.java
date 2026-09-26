package com.serenity.forum.trophy;

/**
 * One step of the member-title ladder: the title and the trophy points that
 * unlock it. Published so the help page shows the same ladder the server
 * resolves, instead of a copy typed by hand.
 */
public record MemberTitleDto(String title, int requiredPoints) {

    static MemberTitleDto from(MemberTitle title) {
        return new MemberTitleDto(title.getDisplayName(), title.getRequiredPoints());
    }
}
