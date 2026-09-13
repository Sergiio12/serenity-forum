package com.serenity.forum.thread;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Integration tests for the "similar threads" block: shared tags first and
 * latest-in-the-same-board fallback.
 */
class SimilarThreadsFlowTest extends BaseIntegrationTest {

    @Test
    void listsThreadsSharingTagsAndFallsBackToTheBoard() throws Exception {
        String author = register("similauthor");
        long taggedA = createThread(author, "ansiedad", "Guia de respiracion para nerviosos",
                "Contenido de la primera guia de respiracion con etiqueta compartida.");
        long taggedB = createThread(author, "ansiedad", "Respiracion consciente en cinco pasos",
                "Contenido de la segunda guia de respiracion con etiqueta compartida.");
        long untagged = createThread(author, "juegos", "Hilo sin etiquetas en juegos",
                "Contenido del hilo sin etiquetas para comprobar el fallback vacio.");

        putAs("/api/threads/" + taggedA + "/tags", author, "{\"tags\":[\"respiracion\"]}");
        putAs("/api/threads/" + taggedB + "/tags", author, "{\"tags\":[\"respiracion\"]}");

        var similarToA = jsonOf(getAs("/api/threads/" + taggedA + "/similar", null));
        assertThat(similarToA.toString()).contains("Respiracion consciente en cinco pasos");

        var similarToUntagged = jsonOf(getAs("/api/threads/" + untagged + "/similar", null));
        assertThat(similarToUntagged.path("length").asInt()).isEqualTo(0);
    }

    @Test
    void similarBlockExcludesTheThreadItself() throws Exception {
        String author = register("similself");
        long thread = createThread(author, "off-topic", "Hilo unico para autocomprobacion",
                "Contenido del hilo que no debe aparecer en su propio bloque de similares.");

        var similar = jsonOf(getAs("/api/threads/" + thread + "/similar", null));
        assertThat(similar.toString()).doesNotContain("Hilo unico para autocomprobacion");
    }
}
