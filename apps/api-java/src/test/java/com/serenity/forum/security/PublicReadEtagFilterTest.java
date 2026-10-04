package com.serenity.forum.security;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The scope of {@link PublicReadEtagFilter}: which requests get a tag at all.
 *
 * <p>The behaviour of the tag itself belongs to Spring's
 * {@code ShallowEtagHeaderFilter} and is exercised end to end in
 * {@code ConditionalReadsTest}. What is decided here is the allow-list, and an
 * allow-list is only as good as the cases that fence it.
 */
class PublicReadEtagFilterTest {

    private final PublicReadEtagFilter filter = new PublicReadEtagFilter();

    @Test
    @DisplayName("the anonymous reads are tagged")
    void tagsThePublicReads() {
        assertThat(List.of("/api/categories", "/api/categories/general/threads", "/api/threads/8",
                "/api/threads/trending", "/api/whats-new", "/api/tags", "/api/trophies", "/api/stats",
                "/api/site", "/api/events", "/api/events/abc", "/api/prefixes", "/api/presence/online",
                "/api/feed/rss.xml", "/api/health", "/api/members", "/api/members/alice", "/api/search"))
                .allSatisfy(path -> assertThat(PublicReadEtagFilter.isPublicRead("GET", path))
                        .as(path).isTrue());
    }

    @Test
    @DisplayName("the permalink lookup is a public read; the rest of the posts prefix is not")
    void tagsThePermalinkLookupOnly() {
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/posts/42/location")).isTrue();
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/posts/42")).isFalse();
        assertThat(PublicReadEtagFilter.isPublicRead("POST", "/api/posts/42/location")).isFalse();
    }

    @Test
    @DisplayName("the routes about the signed-in member share the prefix and stay out")
    void leavesOutTheRoutesAboutMe() {
        // /api/members is public; /api/members/me is not, and it is the one
        // place where the prefix rule alone would tag a private body.
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/members/me")).isFalse();
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/members/me/settings")).isFalse();
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/members/me/ignored")).isFalse();
        // Same for the tag watch list and state: the tags prefix is public, the
        // answer is about the caller.
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/tags/watched")).isFalse();
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/tags/ansiedad/watch")).isFalse();
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/tags/ansiedad")).isTrue();
    }

    @Test
    @DisplayName("a prefix is a path segment, not a string prefix")
    void matchesWholeSegmentsOnly() {
        // "/api/site" must not drag "/api/sites-of-interest" along should it
        // ever exist; the check is on the segment boundary.
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/sitemap")).isFalse();
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/statsx")).isFalse();
        assertThat(PublicReadEtagFilter.isPublicRead("GET", "/api/threadsafe")).isFalse();
    }

    @Test
    @DisplayName("private reads, writes and the auth prefix are never tagged")
    void leavesOutEverythingElse() {
        assertThat(List.of("/api/notifications", "/api/conversations", "/api/auth/me", "/api/me/sanction",
                "/api/admin/audit", "/api/moderation/overview", "/api/bookmarks", "/api/mood/me"))
                .allSatisfy(path -> assertThat(PublicReadEtagFilter.isPublicRead("GET", path))
                        .as(path).isFalse());
        assertThat(PublicReadEtagFilter.isPublicRead("POST", "/api/categories")).isFalse();
        assertThat(PublicReadEtagFilter.isPublicRead("PUT", "/api/threads/8")).isFalse();
        assertThat(PublicReadEtagFilter.isPublicRead("DELETE", "/api/threads/8")).isFalse();
    }

    @Test
    @DisplayName("HEAD is a read like GET")
    void treatsHeadAsARead() {
        assertThat(PublicReadEtagFilter.isPublicRead("HEAD", "/api/categories")).isTrue();
    }

    @Test
    @DisplayName("the filter itself skips what the predicate rejects")
    void theFilterHonoursThePredicate() {
        assertThat(filter.shouldNotFilter(new MockHttpServletRequest("GET", "/api/categories"))).isFalse();
        assertThat(filter.shouldNotFilter(new MockHttpServletRequest("GET", "/api/notifications"))).isTrue();
        assertThat(filter.shouldNotFilter(new MockHttpServletRequest("POST", "/api/categories"))).isTrue();
    }

    @Test
    @DisplayName("the allow-list mirrors the anonymous GET rules of the security configuration")
    void mirrorsTheSecurityRules() {
        // A change to one list without the other is the likely regression: a
        // route made private that keeps its tag, or one made public that never
        // gets it. This pins the current agreement so that such a change has to
        // touch this file and say why.
        assertThat(PublicReadEtagFilter.PUBLIC_READ_PREFIXES).containsExactlyInAnyOrder(
                "/api/categories", "/api/threads", "/api/members", "/api/search", "/api/whats-new",
                "/api/trophies", "/api/stats", "/api/health", "/api/prefixes", "/api/tags", "/api/presence",
                "/api/feed", "/api/events", "/api/site");
    }
}
