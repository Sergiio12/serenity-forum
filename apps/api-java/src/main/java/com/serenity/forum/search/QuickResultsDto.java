package com.serenity.forum.search;

import java.util.List;

/**
 * Lightweight live results for the header search dropdown: a few threads and
 * members, enough to jump straight to them.
 */
public record QuickResultsDto(List<QuickThread> threads, List<QuickMember> members) {

    /** One thread hit of the live dropdown. */
    public record QuickThread(long id, String title, String categorySlug, long replyCount) {
    }

    /** One member hit of the live dropdown. */
    public record QuickMember(String username, String role, int trophyPoints) {
    }
}
