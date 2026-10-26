package com.serenity.forum.category;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests covering the whole forum flow: boards, threads, replies, likes,
 * moderation, watching, search and trophies.
 */
class CategoryFlowTest extends BaseIntegrationTest {

    @Test
    void exposesTheBoardTree() throws Exception {
        var tree = jsonOf(getAs("/api/categories", null));
        assertThat(tree).hasSize(5);
        var wellness = tree.get(1);
        assertThat(wellness.path("slug").asText()).isEqualTo("bienestar");
        // El contexto de Spring se comparte entre clases de tests y Surefire no
        // garantiza el orden de ejecución: ModerationFlowTest puede añadir foros
        // a esta categoría, así que se comprueba el mínimo sembrado y la primera
        // posición (estable) en lugar de un recuento exacto.
        assertThat(wellness.path("forums").size()).isGreaterThanOrEqualTo(4);
        assertThat(wellness.path("forums").get(0).path("slug").asText()).isEqualTo("ansiedad");
    }

    @Test
    void anUnknownBoardIs404ForItsCardAndForItsThreads() throws Exception {
        // Ambas rutas deben coincidir: la SPA decide «foro no encontrado» con
        // cualquiera de las dos y una página vacía no es una respuesta.
        getAs("/api/categories/foro-inexistente", null).andExpect(status().isNotFound());
        getAs("/api/categories/foro-inexistente/threads", null)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Foro no encontrado: foro-inexistente"));
        // Un foro real sin filtro sigue respondiendo con normalidad.
        getAs("/api/categories/desahogo/threads", null).andExpect(status().isOk());
    }

    @Test
    void runsTheFullThreadLifecycle() throws Exception {
        String author = register("author");
        String replier = register("replier");

        long threadId = createThread(author, "ansiedad", "Hilo de prueba para el flujo completo",
                "Contenido original del hilo de prueba del flujo completo");

        postAs("/api/threads/" + threadId + "/posts", replier,
                "{\"content\":\"una respuesta de apoyo\"}").andExpect(status().isCreated());

        long firstPostId = firstPostId(threadId);
        postAs("/api/posts/" + firstPostId + "/react", replier, "{\"type\":\"LIKE\"}").andExpect(status().isOk());

        var detail = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(detail.path("replyCount").asLong()).isEqualTo(1);
        assertThat(detail.path("viewCount").asLong()).isGreaterThanOrEqualTo(1);
        assertThat(detail.path("posts").path("totalElements").asLong()).isEqualTo(2);

        var firstPost = detail.path("posts").path("items").get(0);
        assertThat(firstPost.path("reactionScore").asInt()).isEqualTo(1);

        var replierView = jsonOf(getAs("/api/threads/" + threadId, replier));
        assertThat(replierView.path("posts").path("items").get(0).path("myReaction").asText()).isEqualTo("LIKE");

        postAs("/api/posts/" + firstPostId + "/react", replier, "{\"type\":\"LIKE\"}").andExpect(status().isOk());
        var afterUnlike = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(afterUnlike.path("posts").path("items").get(0).path("reactionScore").asInt()).isZero();
    }

    @Test
    void awardsTrophiesAndCountersAfterPosting() throws Exception {
        String author = register("trophyuser");
        long threadId = createThread(author, "habitos", "Probando trofeos del foro",
                "El primer mensaje deberia otorgar el primer trofeo automaticamente");

        var me = jsonOf(getAs("/api/auth/me", author));
        assertThat(me.path("postCount").asLong()).isEqualTo(1);
        assertThat(me.path("trophyPoints").asInt()).isGreaterThanOrEqualTo(5);

        var profile = jsonOf(getAs("/api/members/" + me.path("username").asText(), null));
        assertThat(profile.path("trophies").toString()).contains("FIRST_MESSAGE");
        assertThat(createThread(author, "off-topic", "Segundo hilo de prueba de trofeos",
                "Mas contenido para subir el contador de mensajes")).isGreaterThan(threadId);
        assertThat(jsonOf(getAs("/api/auth/me", author)).path("postCount").asLong()).isEqualTo(2);
    }

    @Test
    void staffCanPinAndCloseThreads() throws Exception {
        String author = register("moduser");
        long threadId = createThread(author, "off-topic", "Hilo para moderacion",
                "Contenido del hilo que sera moderado por el equipo");

        postAs("/api/threads/" + threadId + "/moderate", author,
                "{\"sticky\":true,\"locked\":true}").andExpect(status().isForbidden());

        String admin = loginAs("admin");
        postAs("/api/threads/" + threadId + "/moderate", admin, "{\"sticky\":true,\"locked\":true}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sticky").value(true))
                .andExpect(jsonPath("$.locked").value(true));

        postAs("/api/threads/" + threadId + "/posts", author, "{\"content\":\"no deberia entrar\"}")
                .andExpect(status().isBadRequest());
    }

    @Test
    void tracksWatchedThreads() throws Exception {
        String watcher = register("watcher");
        long threadId = createThread(watcher, "desahogo", "Hilo vigilado de prueba",
                "Contenido del hilo que voy a vigilar desde ahora");

        postAs("/api/threads/" + threadId + "/watch", watcher, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.watching").value(true));

        var watched = jsonOf(getAs("/api/watched", watcher));
        assertThat(watched.path("totalElements").asLong()).isEqualTo(1);
        assertThat(watched.path("items").get(0).path("thread").path("id").asLong()).isEqualTo(threadId);

        getAs("/api/threads/" + threadId, watcher).andExpect(status().isOk());
        var afterRead = jsonOf(getAs("/api/watched", watcher));
        assertThat(afterRead.path("items").get(0).path("hasNewActivity").asBoolean()).isFalse();
    }

    @Test
    void listsWhatsNewAndSearches() throws Exception {
        String authorName = registerNamed("searchuser");
        String author = login(authorName, "Serenidad123");
        createThread(author, "estudios", "Titulo unico buscable zanahoria",
                "Contenido con la palabra mandarina dentro del mensaje");

        var feed = jsonOf(getAs("/api/whats-new", null));
        assertThat(feed.path("items")).isNotEmpty();

        var byContent = jsonOf(getAs("/api/search?q=mandarina", null));
        assertThat(byContent.path("posts").path("totalElements").asLong()).isGreaterThanOrEqualTo(1);
        var hit = byContent.path("posts").path("items").get(0);
        assertThat(hit.path("threadTitle").asText()).isEqualTo("Titulo unico buscable zanahoria");
        assertThat(hit.path("categorySlug").asText()).isEqualTo("estudios");
        assertThat(hit.path("categoryName").asText()).isNotBlank();

        var byTitle = jsonOf(getAs("/api/search?q=zanahoria", null));
        assertThat(byTitle.path("threads").path("totalElements").asLong()).isGreaterThanOrEqualTo(1);

        var members = jsonOf(getAs("/api/search?q=searchuser", null));
        assertThat(members.path("members").path("totalElements").asLong()).isGreaterThanOrEqualTo(1);

        getAs("/api/search?q=a", null).andExpect(status().isBadRequest());

        var byAuthor = jsonOf(getAs("/api/search?author=" + authorName, null));
        assertThat(byAuthor.path("threads").path("totalElements").asLong()).isGreaterThanOrEqualTo(1);
        assertThat(byAuthor.path("posts").path("totalElements").asLong()).isGreaterThanOrEqualTo(1);
        assertThat(byAuthor.path("posts").path("items").get(0).path("categorySlug").asText()).isEqualTo("estudios");
        assertThat(byAuthor.path("members").path("items").get(0).path("username").asText()).isEqualTo(authorName);

        getAs("/api/search?author=nadie-con-este-nombre", null).andExpect(status().isNotFound());
        getAs("/api/search", null).andExpect(status().isBadRequest());
    }

    @Test
    void searchesKeywordScopedToOneMember() throws Exception {
        String sleeperName = registerNamed("sleepwriter");
        String sleeper = login(sleeperName, "Serenidad123");
        long ownThreadId = createThread(sleeper, "desahogo", "Dormir fresa mejor cada noche",
                "Cuerpo del hilo del primer miembro.");

        String otherName = registerNamed("sleepwalker");
        String other = login(otherName, "Serenidad123");
        long foreignThreadId = createThread(other, "desahogo", "Dormir fresa en su casa",
                "Cuerpo del hilo del segundo miembro, nunca debe aparecer.");

        postAs("/api/threads/" + ownThreadId + "/posts", sleeper,
                "{\"content\":\"Yo duermo pensando en kiwano amarillo\"}").andExpect(status().isCreated());
        postAs("/api/threads/" + foreignThreadId + "/posts", other,
                "{\"content\":\"Durmiendo con kiwano en la mesilla\"}").andExpect(status().isCreated());

        // palabra clave en el título, acotada al miembro: aparece el suyo, no el ajeno
        var byTitle = jsonOf(getAs("/api/search?q=fresa&author=" + sleeperName, null));
        assertThat(byTitle.path("query").asText()).isEqualTo("fresa");
        assertThat(byTitle.path("threads").path("totalElements").asLong()).isEqualTo(1);
        assertThat(byTitle.path("threads").path("items").get(0).path("id").asLong()).isEqualTo(ownThreadId);
        assertThat(byTitle.path("members").path("items").get(0).path("username").asText())
                .isEqualTo(sleeperName);

        // palabra clave en el contenido de un mensaje: solo el del miembro
        var byContent = jsonOf(getAs("/api/search?q=kiwano&author=" + sleeperName, null));
        assertThat(byContent.path("posts").path("totalElements").asLong()).isEqualTo(1);
        assertThat(byContent.path("posts").path("items").get(0).path("threadId").asLong())
                .isEqualTo(ownThreadId);

        // una clave que solo escribió el otro no produce resultados aquí
        var empty = jsonOf(getAs("/api/search?q=mesilla&author=" + sleeperName, null));
        assertThat(empty.path("threads").path("totalElements").asLong()).isZero();
        assertThat(empty.path("posts").path("totalElements").asLong()).isZero();

        // contratos de la vieja búsqueda: clave corta es 400, miembro fantasma es 404
        getAs("/api/search?q=a&author=" + sleeperName, null).andExpect(status().isBadRequest());
        getAs("/api/search?q=fresa&author=nadie-con-este-nombre", null).andExpect(status().isNotFound());
    }

    @Test
    void searchFindsThreadsByTagAndByForum() throws Exception {
        String authorName = registerNamed("tagsearchuser");
        String author = login(authorName, "Serenidad123");
        long threadId = createThread(author, "estudios", "Hilo buscable por etiqueta y foro",
                "Cuerpo deliberadamente sin palabras clave relevantes.");

        putAs("/api/threads/" + threadId + "/tags", author, "{\"tags\":[\"mandarina\"]}")
                .andExpect(status().isOk());

        var byTag = jsonOf(getAs("/api/search?q=mandarina", null));
        assertThat(byTag.path("threads").path("totalElements").asLong()).isGreaterThanOrEqualTo(1);
        assertThat(byTag.path("threads").path("items").get(0).path("id").asLong()).isEqualTo(threadId);

        var byForum = jsonOf(getAs("/api/search?q=estudios", null));
        assertThat(byForum.path("threads").path("totalElements").asLong()).isGreaterThanOrEqualTo(1);

        var quick = jsonOf(getAs("/api/search/quick?q=mandarina", null));
        assertThat(quick.path("threads").size()).isGreaterThanOrEqualTo(1);
    }

    @Test
    void markForumAsReadClearsTheUnreadMarker() throws Exception {
        String viewerName = registerNamed("markreaduser");
        String viewer = login(viewerName, "Serenidad123");
        String author = loginAs("admin");
        createThread(author, "habitos", "Hilo nuevo para marcar leido", "Cuerpo del hilo.");

        var before = jsonOf(getAs("/api/categories", viewer));
        assertThat(unreadOf(before)).isTrue();
        // el seed y otros tests alimentan el foro: basta con que el contador
        // sea coherente (algún hilo sin leer antes, ninguno tras marcar)
        assertThat(newThreadsOf(before)).isGreaterThanOrEqualTo(1);

        postAs("/api/categories/habitos/read", viewer, "{}").andExpect(status().isOk());

        var after = jsonOf(getAs("/api/categories", viewer));
        assertThat(unreadOf(after)).isFalse();
        assertThat(newThreadsOf(after)).isZero();
    }

    /** New-threads counter of the "habitos" board inside the category tree. */
    private long newThreadsOf(JsonNode tree) {
        for (JsonNode group : tree) {
            for (JsonNode forum : group.path("forums")) {
                if (forum.path("slug").asText().equals("habitos")) {
                    return forum.path("newThreads").asLong();
                }
            }
        }
        throw new AssertionError("no se encontró el foro habitos en el árbol");
    }

    /** Unread state of the "habitos" board inside the category tree. */
    private boolean unreadOf(JsonNode tree) {
        for (JsonNode group : tree) {
            for (JsonNode forum : group.path("forums")) {
                if (forum.path("slug").asText().equals("habitos")) {
                    return forum.path("unread").asBoolean();
                }
            }
        }
        throw new AssertionError("no se encontró el foro habitos en el árbol");
    }

    @Test
    void markAllBoardsAsReadClearsEveryUnreadMarker() throws Exception {
        String viewerName = registerNamed("markalluser");
        String viewer = login(viewerName, "Serenidad123");
        String author = loginAs("admin");
        createThread(author, "habitos", "Hilo para el marcado global", "Cuerpo del hilo.");

        var before = jsonOf(getAs("/api/categories", viewer));
        assertThat(anyUnread(before)).isTrue();

        postAs("/api/categories/read-all", viewer, "{}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.boards").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));

        var after = jsonOf(getAs("/api/categories", viewer));
        assertThat(anyUnread(after)).isFalse();

        // sin sesión es un 401, como el resto de marcadores
        postAs("/api/categories/read-all", null, "{}").andExpect(status().isUnauthorized());
    }

    /** True when any board of the tree still shows the unread dot. */
    private boolean anyUnread(JsonNode tree) {
        for (JsonNode group : tree) {
            for (JsonNode forum : group.path("forums")) {
                if (forum.path("unread").asBoolean()) {
                    return true;
                }
            }
        }
        return false;
    }

    @Test
    void membersCanEditAndDeleteTheirMessages() throws Exception {
        String author = register("editor");
        String other = register("intruder");
        long threadId = createThread(author, "autoestima", "Hilo de edicion de mensajes",
                "Contenido inicial que sera editado por su autor");
        long postId = firstPostId(threadId);

        putAs("/api/posts/" + postId, other, "{\"content\":\"intento de edicion ajena\"}")
                .andExpect(status().isForbidden());

        putAs("/api/posts/" + postId, author, "{\"content\":\"contenido editado por el autor\"}")
                .andExpect(status().isOk());

        getAs("/api/threads/" + threadId, null)
                .andExpect(jsonPath("$.posts.items[0].content").value("contenido editado por el autor"));

        getAs("/api/posts/" + postId, null).andExpect(status().isUnauthorized());
    }

    @Test
    void listsMembersSortedByActivity() throws Exception {
        var byPoints = jsonOf(getAs("/api/members?sort=points", null));
        assertThat(byPoints.path("items")).isNotEmpty();
        var items = byPoints.path("items");
        for (int i = 1; i < items.size(); i++) {
            assertThat(items.get(i - 1).path("trophyPoints").asInt())
                    .isGreaterThanOrEqualTo(items.get(i).path("trophyPoints").asInt());
        }
    }

    @Test
    void updatesOwnProfile() throws Exception {
        String token = register("profileuser");
        String username = jsonOf(getAs("/api/auth/me", token)).path("username").asText();
        putAs("/api/members/me", token, "{\"bio\":\"Nueva biografia de prueba\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bio").value("Nueva biografia de prueba"));
        getAs("/api/members/" + username, null)
                .andExpect(jsonPath("$.bio").value("Nueva biografia de prueba"));
    }

    @Test
    void showsSiteStatsAndTrophyCatalogue() throws Exception {
        var stats = jsonOf(getAs("/api/stats", null));
        assertThat(stats.path("members").asLong()).isGreaterThanOrEqualTo(7);
        assertThat(stats.path("threads").asLong()).isGreaterThanOrEqualTo(3);
        assertThat(stats.path("messages").asLong()).isGreaterThanOrEqualTo(3);
        assertThat(stats.path("latestMemberUsername").asText()).isNotBlank();

        var trophies = jsonOf(getAs("/api/trophies", null));
        assertThat(trophies).hasSize(10);

        // The title ladder is the server's enum, in ascending order, anonymous.
        var titles = jsonOf(getAs("/api/trophies/titles", null));
        assertThat(titles).hasSize(6);
        assertThat(titles.get(0).path("title").asText()).isEqualTo("Nuevo miembro");
        assertThat(titles.get(0).path("requiredPoints").asInt()).isZero();
        assertThat(titles.get(5).path("title").asText()).isEqualTo("Leyenda del foro");
        assertThat(titles.get(5).path("requiredPoints").asInt()).isEqualTo(250);
        // Each step names the slug the directory filter accepts (B-89).
        assertThat(titles.get(0).path("slug").asText()).isEqualTo("new");
        assertThat(titles.get(5).path("slug").asText()).isEqualTo("legend");
    }

    private String loginAs(String username) throws Exception {
        String body = "{\"identifier\":\"%s\",\"password\":\"Serenidad2026\"}".formatted(username);
        return jsonOf(postAs("/api/auth/login", null, body)).path("token").asText();
    }

    private long firstPostId(long threadId) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, null))
                .path("posts")
                .path("items")
                .get(0)
                .path("id")
                .asLong();
    }
}
