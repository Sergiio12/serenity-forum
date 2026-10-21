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

        // The feed is public: anonymous viewers receive the same document.
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .get("/api/feed/rss.xml"))
                .andExpect(status().isOk())
                .andExpect(xpath("/rss/channel/item/title").nodeCount(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));
    }
}
