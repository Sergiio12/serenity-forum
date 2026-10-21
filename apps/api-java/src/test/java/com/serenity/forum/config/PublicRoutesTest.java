package com.serenity.forum.config;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The one list SecurityConfig applies and the OpenAPI document reads.
 */
class PublicRoutesTest {

    @Test
    void readsArePublicOnlyWhereTheConfigurationSaysSo() {
        assertThat(PublicRoutes.isPublic("GET", "/api/threads/{id}")).isTrue();
        assertThat(PublicRoutes.isPublic("GET", "/api/categories/{slug}/threads")).isTrue();
        assertThat(PublicRoutes.isPublic("GET", "/api/health")).isTrue();
        assertThat(PublicRoutes.isPublic("GET", "/api/posts/{id}/location")).isTrue();
        assertThat(PublicRoutes.isPublic("POST", "/api/threads/{id}/posts")).isFalse();
        assertThat(PublicRoutes.isPublic("DELETE", "/api/threads/{id}")).isFalse();
        assertThat(PublicRoutes.isPublic("GET", "/api/bookmarks")).isFalse();
        assertThat(PublicRoutes.isPublic("GET", "/api/admin/audit")).isFalse();
    }

    @Test
    void theAccountRoutesUnderPublicPrefixesStayAuthenticated() {
        assertThat(PublicRoutes.isPublic("GET", "/api/members/{username}")).isTrue();
        assertThat(PublicRoutes.isPublic("GET", "/api/members/me")).isFalse();
        assertThat(PublicRoutes.isPublic("GET", "/api/members/me/export")).isFalse();
        assertThat(PublicRoutes.isPublic("GET", "/api/tags/popular")).isTrue();
        assertThat(PublicRoutes.isPublic("GET", "/api/tags/watched")).isFalse();
    }

    @Test
    void signInAndTheStreamAreOpenOnEveryMethod() {
        assertThat(PublicRoutes.isPublic("POST", "/api/auth/login")).isTrue();
        assertThat(PublicRoutes.isPublic("POST", "/api/auth/register")).isTrue();
        assertThat(PublicRoutes.isPublic("GET", "/api/notifications/stream")).isTrue();
        assertThat(PublicRoutes.isPublic("GET", "/api/notifications")).isFalse();
        assertThat(PublicRoutes.isPublic("GET", "/api/metrics")).isTrue();
        assertThat(PublicRoutes.isPublic("GET", "/api/openapi.json")).isTrue();
    }
}
