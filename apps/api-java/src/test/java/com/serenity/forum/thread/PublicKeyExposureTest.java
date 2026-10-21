package com.serenity.forum.thread;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The public key work: every thread and conversation is born with a random
 * UUID that answers the URL surface, unknown keys are plain 404s and the
 * created payloads carry the key so the client can navigate with it.
 */
class PublicKeyExposureTest extends BaseIntegrationTest {

    private static final String UUID_SHAPE =
            "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

    @Test
    void aNewThreadAnswersByItsPublicKey() throws Exception {
        String token = register("llavero");
        var created = jsonOf(postAs("/api/categories/juegos/threads", token,
                "{\"title\":\"Las llaves del hilo\",\"content\":\"Probando el identificador público.\"}"));

        String key = created.path("publicKey").asText();
        assertThat(key).matches(UUID_SHAPE);

        var detail = jsonOf(getAs("/api/threads/" + key, token));
        assertThat(detail.path("title").asText()).isEqualTo("Las llaves del hilo");
        assertThat(detail.path("publicKey").asText()).isEqualTo(key);

        var listing = jsonOf(getAs("/api/categories/juegos/threads", token));
        assertThat(listing.path("items").get(0).path("publicKey").asText()).isEqualTo(key);
    }

    @Test
    void unknownKeysAndGarbageArePlainNotFounds() throws Exception {
        String token = register("observador");
        getAs("/api/threads/12345678-1234-1234-1234-1234567890ab", token)
                .andExpect(status().isNotFound());
        getAs("/api/threads/not-a-key", token).andExpect(status().isNotFound());
    }

    @Test
    void aNewConversationAnswersByItsPublicKey() throws Exception {
        String host = registerNamed("clavera");
        String hostToken = login(host, "Serenidad123");
        String friend = registerNamed("cercano");

        var created = jsonOf(postAs("/api/conversations", hostToken, """
                {"title":"Plan secreto","recipients":["%s"],
                 "message":"Nadie adivinará esta clave."}""".formatted(friend)));
        String key = created.path("publicKey").asText();
        assertThat(key).matches(UUID_SHAPE);

        var detail = jsonOf(getAs("/api/conversations/" + key, hostToken));
        assertThat(detail.path("title").asText()).isEqualTo("Plan secreto");

        var inbox = jsonOf(getAs("/api/conversations", hostToken));
        assertThat(inbox.path("items").get(0).path("publicKey").asText()).isEqualTo(key);
    }


    @Test
    void postActionsTravelWithThePostPublicKey() throws Exception {
        String author = register("llavero2");
        long threadId = createThread(author, "juegos", "Hilo con mensaje claveable",
                "El contenido inicial del hilo.");
        var detail = jsonOf(getAs("/api/threads/" + threadId, author));
        String postKey = detail.path("posts").path("items").get(0).path("publicKey").asText();
        String threadKey = detail.path("publicKey").asText();
        assertThat(postKey).matches(UUID_SHAPE);

        // Nadie reacciona a lo suyo: la reacción la pone otra cuenta.
        String reactor = register("llavero3");
        var reaction = jsonOf(postAs("/api/posts/" + postKey + "/react", reactor,
                "{\"type\":\"LIKE\"}"));
        assertThat(reaction.path("reactionScore").asLong()).isEqualTo(1);

        jsonOf(postAs("/api/threads/" + threadKey + "/best-answer/" + postKey, author, null));
        var reloaded = jsonOf(getAs("/api/threads/" + threadKey, author));
        assertThat(reloaded.path("bestAnswerPostId").isNull()).isFalse();
    }
}
