package com.serenity.forum.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MvcResult;

import com.serenity.forum.support.BaseIntegrationTest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Conditional requests end to end, through the real security chain.
 *
 * <p>The unit test fences the allow-list; this drives the whole thing: a public
 * read gets a tag, presenting it back yields an empty 304, a change to the
 * underlying data yields a fresh 200 with a new tag, and the private reads get
 * nothing. The last two are the ones that matter most, and for opposite
 * reasons: a tag that survives a change would serve stale content forever, and
 * a tag on a private read would be a saving nobody asked for on a surface that
 * was deliberately kept out.
 *
 * <p>There is also a case for the subtle one: a public URL whose body depends on
 * the viewer ({@code /api/threads/{id}} carries {@code bookmarked}). A shallow
 * tag is computed after the body is rendered for <em>this</em> request, so a
 * tag from another account only matches when the bodies are identical — and
 * then the 304 is correct. The case proves it by making the bodies differ.
 */
class ConditionalReadsTest extends BaseIntegrationTest {

    @Test
    @DisplayName("a public listing is tagged and revalidates to an empty 304")
    void publicListingRevalidates() throws Exception {
        MvcResult first = mockMvc.perform(get("/api/categories")).andReturn();
        assertThat(first.getResponse().getStatus()).isEqualTo(200);
        String tag = first.getResponse().getHeader(HttpHeaders.ETAG);
        assertThat(tag).as("weak tag, so gzip and plain are the same entity").startsWith("W/\"");
        assertThat(first.getResponse().getContentLength()).isPositive();

        MvcResult second = mockMvc.perform(get("/api/categories")
                .header(HttpHeaders.IF_NONE_MATCH, tag)).andReturn();
        assertThat(second.getResponse().getStatus()).isEqualTo(304);
        assertThat(second.getResponse().getContentAsByteArray()).isEmpty();
        assertThat(second.getResponse().getHeader(HttpHeaders.ETAG)).isEqualTo(tag);
    }

    @Test
    @DisplayName("a change to the data invalidates the tag")
    void aChangeInvalidatesTheTag() throws Exception {
        String token = register("etagwriter");
        String tag = mockMvc.perform(get("/api/categories/desahogo/threads")).andReturn()
                .getResponse().getHeader(HttpHeaders.ETAG);
        assertThat(tag).isNotNull();

        createThread(token, "desahogo", "Un hilo que cambia el listado", "Cuerpo suficiente para el hilo.");

        MvcResult after = mockMvc.perform(get("/api/categories/desahogo/threads")
                .header(HttpHeaders.IF_NONE_MATCH, tag)).andReturn();
        assertThat(after.getResponse().getStatus()).as("stale tag must not be honoured").isEqualTo(200);
        assertThat(after.getResponse().getHeader(HttpHeaders.ETAG)).isNotEqualTo(tag);
    }

    @Test
    @DisplayName("a signed-in read is never tagged nor stored: the body depends on the account")
    void aSignedInReadIsNeverTagged() throws Exception {
        String author = register("etagauthor");
        long threadId = createThread(author, "desahogo", "Hilo para probar el marcador", "Cuerpo del hilo de prueba.");
        // A member who has bookmarked the thread sees `bookmarked: true`; a
        // guest sees false. Same URL, different bodies. The member's answer
        // travels with `Cache-Control: no-store` (SecurityHeadersFilter stamps
        // every bearer request), so no tag is minted for it and nothing a
        // browser or an intermediary keeps could later be served to a guest.
        mockMvc.perform(post("/api/threads/" + threadId + "/bookmark")
                .header("Authorization", "Bearer " + author)).andReturn();

        MvcResult mine = getAs("/api/threads/" + threadId, author).andReturn();
        assertThat(mine.getResponse().getContentAsString()).contains("\"bookmarked\":true");
        assertThat(mine.getResponse().getHeader(HttpHeaders.CACHE_CONTROL)).isEqualTo("no-store");
        assertThat(mine.getResponse().getHeader(HttpHeaders.ETAG)).as("a per-account body is not tagged").isNull();

        // The guest's read is public and tagged; presenting a tag that was
        // never issued for that body is simply a miss.
        MvcResult guest = mockMvc.perform(get("/api/threads/" + threadId)
                .header(HttpHeaders.IF_NONE_MATCH, "W/\"not-a-tag-of-this-body\"")).andReturn();
        assertThat(guest.getResponse().getStatus()).isEqualTo(200);
        assertThat(guest.getResponse().getContentAsString()).contains("\"bookmarked\":false");
        assertThat(guest.getResponse().getHeader(HttpHeaders.ETAG)).isNotNull();
    }

    @Test
    @DisplayName("private reads carry no tag")
    void privateReadsAreNotTagged() throws Exception {
        String token = register("etagprivate");
        for (String path : new String[] {"/api/notifications", "/api/auth/me", "/api/bookmarks",
            "/api/conversations/unread-count"}) {
            MvcResult result = getAs(path, token).andReturn();
            assertThat(result.getResponse().getStatus()).as(path).isEqualTo(200);
            assertThat(result.getResponse().getHeader(HttpHeaders.ETAG)).as(path).isNull();
        }
    }

    @Test
    @DisplayName("an error response is not tagged")
    void errorsAreNotTagged() throws Exception {
        MvcResult missing = mockMvc.perform(get("/api/threads/999999")).andReturn();
        assertThat(missing.getResponse().getStatus()).isEqualTo(404);
        assertThat(missing.getResponse().getHeader(HttpHeaders.ETAG)).isNull();
    }

    @Test
    @DisplayName("the authentication endpoints keep their no-store and get no tag")
    void authEndpointsKeepNoStore() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/auth/username-available").param("username", "alguien"))
                .andReturn();
        assertThat(result.getResponse().getHeader(HttpHeaders.CACHE_CONTROL)).isEqualTo("no-store");
        assertThat(result.getResponse().getHeader(HttpHeaders.ETAG)).isNull();
    }
}
