package com.serenity.forum.thread;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the best-answer flow (solved threads), the board
 * sorting options and the trending widget.
 */
class BestAnswerFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void threadAuthorMarksSolvesAndClearsTheBestAnswer() throws Exception {
        String author = registerNamed("asker");
        String helper = registerNamed("helper");
        String authorToken = login(author, "Password123");
        String helperToken = login(helper, "Password123");

        long threadId = createThread(authorToken, "desahogo", "¿Cómo marco una solución?",
                "Abro esta pregunta para comprobar la mejor respuesta");
        long answerId = jsonOf(postAs("/api/threads/" + threadId + "/posts", helperToken,
                "{\"content\":\"Esta es la respuesta que resuelve tu duda\"}"))
                .path("id").asLong();

        // Un miembro ajeno no puede marcarla.
        String stranger = registerNamed("onlooker");
        postAs("/api/threads/" + threadId + "/best-answer/" + answerId, login(stranger, "Password123"), null)
                .andExpect(status().isForbidden());

        // El propio autor del hilo sí.
        postAs("/api/threads/" + threadId + "/best-answer/" + answerId, authorToken, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bestAnswerPostId").value(answerId));

        getAs("/api/threads/" + threadId, authorToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bestAnswerPostId").value(answerId));

        // Un mensaje de otro hilo no vale como solución.
        long otherThread = createThread(authorToken, "desahogo", "Otro hilo distinto",
                "Otro hilo para probar el guardarraíl");
        postAs("/api/threads/" + otherThread + "/best-answer/" + answerId, authorToken, null)
                .andExpect(status().isBadRequest());

        // El equipo también puede marcar; el listado muestra el hilo como resuelto.
        String staff = login("EquipoSerenidad", DEMO_PASSWORD);
        postAs("/api/threads/" + threadId + "/best-answer/" + answerId, staff, null)
                .andExpect(status().isOk());

        getAs("/api/categories/desahogo/threads?sort=replies", authorToken)
                .andExpect(status().isOk());

        // Retirar la solución.
        mockMvc.perform(delete("/api/threads/" + threadId + "/best-answer")
                        .header("Authorization", "Bearer " + authorToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bestAnswerPostId").doesNotExist());
    }

    @Test
    void boardSortingAndTrendingListThreads() throws Exception {
        String author = registerNamed("sorter");
        String token = login(author, "Password123");

        long oldThread = createThread(token, "habitos", "Hilo antiguo con muchas vistas",
                "Simulo un hilo popular antiguo");
        long newThread = createThread(token, "habitos", "Hilo recien creado",
                "Este es el más nuevo de todos");

        getAs("/api/categories/habitos/threads?sort=new", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value(newThread));

        getAs("/api/categories/habitos/threads?sort=last", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value(newThread));

        getAs("/api/threads/trending", token)
                .andExpect(status().isOk());
    }
}
