package com.serenity.forum.feed;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.xpath;

/**
 * Integration tests for the public RSS feed of the latest forum activity.
 */
class RssFeedFlowTest extends BaseIntegrationTest {

    @Test
    void feedExposesTheLatestThreadsAsValidXml() throws Exception {
        String author = registerNamed("reportero");
        String token = login(author, "Serenidad123");
        String title = "Hilo para el RSS & con caracteres <raros>";
        createThread(token, "habitos", title, "Contenido del hilo sindicado por RSS");

        getAs("/api/feed/rss.xml", null)
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/rss+xml"))
                .andExpect(xpath("/rss/@version").string("2.0"))
                .andExpect(xpath("/rss/channel/title").string("Serenity — Foro de salud mental"))
                .andExpect(xpath("/rss/channel/item/title").nodeCount(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(xpath("/rss/channel/item[title/text()='" + title + "']").nodeCount(1));

        // A first message its author covered as sensitive is not quoted (S-113):
        // the feed keeps the cover the thread page shows first.
        String covered = "Hilo con aviso de contenido sensible";
        postAs("/api/categories/habitos/threads", token, """
                {"title":"%s","content":"Detalle crudo que el autor prefiere avisar antes de mostrar.",\
                "sensitiveContent":true}""".formatted(covered))
                .andExpect(status().isCreated());
        getAs("/api/feed/rss.xml", null)
                .andExpect(status().isOk())
                .andExpect(xpath("/rss/channel/item[title/text()='" + covered + "']").nodeCount(1))
                .andExpect(xpath("/rss/channel/item[title/text()='" + covered + "']/description")
                        .string(org.hamcrest.Matchers.allOf(
                                org.hamcrest.Matchers.containsString("contenido sensible"),
                                org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("Detalle crudo")))));

        // The feed is public: anonymous viewers receive the same document.
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .get("/api/feed/rss.xml"))
                .andExpect(status().isOk())
                .andExpect(xpath("/rss/channel/item/title").nodeCount(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));
    }
}
