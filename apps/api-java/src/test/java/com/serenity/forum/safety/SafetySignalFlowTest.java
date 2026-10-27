package com.serenity.forum.safety;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Safety signals end to end: a message that may mean a member is at risk is
 * published without friction, the author alone is offered support, the team
 * sees it in a queue nobody else can read, a person reviews it and every
 * step leaves a trail. Also the lexicon administration and the retention.
 */
class SafetySignalFlowTest extends BaseIntegrationTest {

    private static final String STAFF = "EquipoSerenidad";
    private static final String STAFF_PASSWORD = "Serenidad2026";

    @Autowired
    private SafetySignalRepository signals;

    @Test
    void aHighRiskMessageIsPublishedTheAuthorIsOfferedSupportAndTheTeamIsPaged() throws Exception {
        String memberToken = register("quien_escribe");
        String staffToken = login(STAFF, STAFF_PASSWORD);

        JsonNode thread = jsonOf(postAs("/api/categories/ansiedad/threads", memberToken, """
                {"title":"Un día difícil","content":"Últimamente pienso que quiero morirme y no sé qué hacer."}
                """).andExpect(status().isCreated()));
        long threadId = thread.path("id").asLong();
        JsonNode opening = thread.path("posts").path("items").get(0);
        assertThat(opening.path("supportOffered").asBoolean()).as("the author is offered support").isTrue();

        // The message is public and complete: nothing was blocked or edited.
        JsonNode read = jsonOf(getAs("/api/threads/" + threadId, memberToken).andExpect(status().isOk()));
        JsonNode readOpening = read.path("posts").path("items").get(0);
        assertThat(readOpening.path("content").asText()).contains("quiero morirme");
        assertThat(readOpening.path("supportOffered").asBoolean()).as("a read never carries the card").isFalse();

        // The team sees it, strongest first; the member does not.
        getAs("/api/moderation/safety", memberToken).andExpect(status().isForbidden());
        getAs("/api/moderation/safety/overview", memberToken).andExpect(status().isForbidden());
        JsonNode queue = jsonOf(getAs("/api/moderation/safety?status=open", staffToken).andExpect(status().isOk()));
        JsonNode signal = findByPost(queue, opening.path("id").asLong());
        assertThat(signal).as("the opening message is in the safety queue").isNotNull();
        assertThat(signal.path("severity").asText()).isEqualTo("HIGH");
        assertThat(signal.path("source").asText()).isEqualTo("LEXICON");
        assertThat(signal.path("status").asText()).isEqualTo("OPEN");
        assertThat(signal.path("contentType").asText()).isEqualTo("POST");
        assertThat(signal.path("threadKey").asText()).isEqualTo(thread.path("publicKey").asText());
        assertThat(signal.path("excerpt").asText()).contains("quiero morirme");
        assertThat(signal.path("matchedTerms")).extracting(JsonNode::asText).contains("quiero morirme");
        assertThat(signal.path("member").path("username").asText()).startsWith("quien_escribe");

        JsonNode overview = jsonOf(getAs("/api/moderation/safety/overview", staffToken));
        assertThat(overview.path("open").asLong()).isGreaterThanOrEqualTo(1);
        assertThat(overview.path("openHigh").asLong()).isGreaterThanOrEqualTo(1);

        // The team was paged through the bell.
        JsonNode bell = jsonOf(getAs("/api/notifications", staffToken));
        List<String> types = new ArrayList<>();
        bell.path("items").forEach(item -> types.add(item.path("type").asText()));
        assertThat(types).contains("SAFETY_SIGNAL");
    }

    @Test
    void aPersonReviewsTheSignalOnceAndEveryStepLeavesATrail() throws Exception {
        String memberToken = register("quien_revisa");
        String staffToken = login(STAFF, STAFF_PASSWORD);
        long threadId = createThread(memberToken, "ansiedad", "Revisión", "A veces pienso en quitarme la vida.");
        long postId = jsonOf(getAs("/api/threads/" + threadId, staffToken)).path("posts").path("items").get(0)
                .path("id").asLong();
        JsonNode signal = findByPost(jsonOf(getAs("/api/moderation/safety?status=open", staffToken)), postId);
        assertThat(signal).isNotNull();

        // A person decides; the signal is closed and cannot be closed twice.
        String key = signal.path("key").asText();
        JsonNode reviewed = jsonOf(postAs("/api/moderation/safety/" + key + "/review", staffToken, """
                {"outcome":"SUPPORT_OFFERED","note":"Mensaje privado enviado con los recursos de ayuda."}
                """).andExpect(status().isOk()));
        assertThat(reviewed.path("status").asText()).isEqualTo("REVIEWED");
        assertThat(reviewed.path("outcome").asText()).isEqualTo("SUPPORT_OFFERED");
        assertThat(reviewed.path("reviewedByUsername").asText()).isEqualTo(STAFF);
        postAs("/api/moderation/safety/" + key + "/review", staffToken, """
                {"outcome":"NO_ACTION"}
                """).andExpect(status().isBadRequest());
        postAs("/api/moderation/safety/" + key + "/review", memberToken, """
                {"outcome":"NO_ACTION"}
                """).andExpect(status().isForbidden());

        // The moderation log and the security trail kept the decision — never the reviewer's note,
        // which lives on the signal alone, inside the safety perimeter and its retention (S-100).
        JsonNode log = jsonOf(getAs("/api/moderation/log", staffToken));
        List<String> actions = new ArrayList<>();
        log.path("items").forEach(item -> actions.add(item.path("action").asText()));
        assertThat(actions).contains("SAFETY_REVIEWED");
        assertThat(log.toString()).doesNotContain("recursos de ayuda");
        assertThat(reviewed.path("reviewNote").asText()).contains("recursos de ayuda");
        assertThat(auditTrail.findAll()).extracting(entry -> entry.getAction())
                .contains("safety_signal_opened", "safety_signal_reviewed");

        // The member's history shows it to the team.
        JsonNode history = jsonOf(getAs("/api/moderation/safety/members/" + signal.path("member")
                .path("username").asText(), staffToken).andExpect(status().isOk()));
        assertThat(history).hasSizeGreaterThanOrEqualTo(1);
    }

    @Test
    void aMediumSignalGoesToTheQueueQuietlyAndAnEditIsScreenedToo() throws Exception {
        String memberToken = register("en_silencio");
        String staffToken = login(STAFF, STAFF_PASSWORD);
        long before = countBell(staffToken, "SAFETY_SIGNAL");

        long threadId = createThread(memberToken, "ansiedad", "Semana rara", "Hoy ha sido un día normal.");
        JsonNode reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Honestamente siento que no le importo a nadie."}
                """).andExpect(status().isCreated()));
        assertThat(reply.path("supportOffered").asBoolean()).isTrue();

        JsonNode queue = jsonOf(getAs("/api/moderation/safety?status=open", staffToken));
        JsonNode signal = findByPost(queue, reply.path("id").asLong());
        assertThat(signal).isNotNull();
        assertThat(signal.path("severity").asText()).isEqualTo("MEDIUM");
        assertThat(countBell(staffToken, "SAFETY_SIGNAL")).as("MEDIUM does not page the team").isEqualTo(before);

        // The same message edited into a HIGH phrase is screened again, but a
        // message with an open signal does not get a second one.
        JsonNode edited = jsonOf(putAs("/api/posts/" + reply.path("id").asLong(), memberToken, """
                {"content":"Honestamente no le importo a nadie, me quiero morir."}
                """).andExpect(status().isOk()));
        assertThat(edited.path("supportOffered").asBoolean()).isTrue();
        JsonNode again = jsonOf(getAs("/api/moderation/safety?status=open", staffToken));
        int forThisPost = 0;
        for (JsonNode item : again.path("items")) {
            if (item.path("postId").asLong() == reply.path("id").asLong()) {
                forThisPost++;
            }
        }
        assertThat(forThisPost).isEqualTo(1);

        // A plain message is not touched at all.
        JsonNode calm = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Gracias a todos por leer, hoy estoy mejor."}
                """).andExpect(status().isCreated()));
        assertThat(calm.path("supportOffered").asBoolean()).isFalse();
        assertThat(findByPost(jsonOf(getAs("/api/moderation/safety?status=open", staffToken)),
                calm.path("id").asLong())).isNull();
    }

    @Test
    void aNegatedOrJokingMatchIsLoweredToMediumButStillWaitsInTheQueue() throws Exception {
        String memberToken = register("con_matices");
        String staffToken = login(STAFF, STAFF_PASSWORD);
        long before = countBell(staffToken, "SAFETY_SIGNAL");

        long threadId = createThread(memberToken, "ansiedad", "Semana larga", "Hoy ha sido un día normal.");
        JsonNode reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Que conste que no quiero morirme, es broma, solo necesito dormir."}
                """).andExpect(status().isCreated()));
        assertThat(reply.path("supportOffered").asBoolean()).as("the author is still offered support").isTrue();

        JsonNode queue = jsonOf(getAs("/api/moderation/safety?status=open", staffToken));
        JsonNode signal = findByPost(queue, reply.path("id").asLong());
        assertThat(signal).as("the signal still opens for a person to read").isNotNull();
        assertThat(signal.path("severity").asText()).isEqualTo("MEDIUM");
        assertThat(signal.path("matchedTerms")).extracting(JsonNode::asText).contains("quiero morirme");
        assertThat(signal.path("assessedBy").asText()).isEqualTo("local-rules");
        assertThat(signal.path("assessmentNote").asText()).contains("negación").contains("rebajada de alta a media");
        assertThat(countBell(staffToken, "SAFETY_SIGNAL")).as("a lowered signal does not page the team")
                .isEqualTo(before);

        // The same phrase without the cues keeps its severity and carries no note.
        JsonNode serious = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Lo digo en serio: quiero morirme."}
                """).andExpect(status().isCreated()));
        JsonNode seriousSignal = findByPost(jsonOf(getAs("/api/moderation/safety?status=open", staffToken)),
                serious.path("id").asLong());
        assertThat(seriousSignal.path("severity").asText()).isEqualTo("HIGH");
        assertThat(seriousSignal.path("assessedBy").asText()).isEqualTo("local-rules");
        assertThat(seriousSignal.path("assessmentNote").isNull()).isTrue();
    }

    @Test
    void theWallIsScreenedAndTheTeamIsExempt() throws Exception {
        String owner = registerNamed("muro_dueno");
        String ownerToken = login(owner, "Serenidad123");
        String visitorToken = register("muro_visita");
        String staffToken = login(STAFF, STAFF_PASSWORD);

        JsonNode wallPost = jsonOf(postAs("/api/members/" + owner + "/wall", visitorToken, """
                {"body":"Paso a saludar. Esta semana me he cortado otra vez."}
                """).andExpect(status().isCreated()));
        assertThat(wallPost.path("supportOffered").asBoolean()).isTrue();

        JsonNode comment = jsonOf(postAs("/api/profile-posts/" + wallPost.path("id").asLong() + "/comments",
                ownerToken, """
                {"body":"Aquí estamos. Yo también pienso que estarían mejor sin mí a veces."}
                """).andExpect(status().isCreated()));
        assertThat(comment.path("supportOffered").asBoolean()).isTrue();

        JsonNode queue = jsonOf(getAs("/api/moderation/safety?status=open", staffToken));
        List<String> kinds = new ArrayList<>();
        for (JsonNode item : queue.path("items")) {
            if (item.path("profilePostId").asLong() == wallPost.path("id").asLong()) {
                kinds.add(item.path("contentType").asText());
            }
        }
        assertThat(kinds).contains("PROFILE_POST", "PROFILE_COMMENT");

        // An edit is read as the publication was (S-111): a calm post turned
        // into a cry for help raises its signal and offers the card.
        JsonNode calmPost = jsonOf(postAs("/api/members/" + owner + "/wall", visitorToken, """
                {"body":"Hoy ha sido un día tranquilo, gracias por preguntar."}
                """).andExpect(status().isCreated()));
        assertThat(calmPost.path("supportOffered").asBoolean()).isFalse();
        long calmPostId = calmPost.path("id").asLong();
        JsonNode edited = jsonOf(putAs("/api/profile-posts/" + calmPostId, visitorToken, """
                {"body":"Lo borro todo: no quiero seguir viviendo así."}
                """).andExpect(status().isOk()));
        assertThat(edited.path("supportOffered").asBoolean()).as("the edit offers support").isTrue();
        boolean editedSignal = false;
        for (JsonNode item : jsonOf(getAs("/api/moderation/safety?status=open", staffToken)).path("items")) {
            editedSignal |= item.path("profilePostId").asLong() == calmPostId;
        }
        assertThat(editedSignal).as("the edited wall post waits in the queue").isTrue();

        // Staff quoting the lexicon never raises a signal nor gets the card.
        long threadId = createThread(ownerToken, "ansiedad", "Normas", "Recordatorio de normas.");
        JsonNode staffReply = jsonOf(postAs("/api/threads/" + threadId + "/posts", staffToken, """
                {"content":"Si alguien escribe «quiero morirme» el equipo responde en privado."}
                """).andExpect(status().isCreated()));
        assertThat(staffReply.path("supportOffered").asBoolean()).isFalse();
        assertThat(findByPost(jsonOf(getAs("/api/moderation/safety?status=open", staffToken)),
                staffReply.path("id").asLong())).isNull();
    }

    @Test
    void aWorriedMemberCanRaiseAConcernThroughTheReport() throws Exception {
        String authorToken = register("quien_preocupa");
        String friendToken = register("quien_se_preocupa");
        String staffToken = login(STAFF, STAFF_PASSWORD);

        long threadId = createThread(authorToken, "ansiedad", "Adiós", "Gracias por todo, me voy un tiempo.");
        long postId = jsonOf(getAs("/api/threads/" + threadId, friendToken)).path("posts").path("items").get(0)
                .path("id").asLong();

        postAs("/api/reports", friendToken, """
                {"postId":%d,"reason":"Me preocupa cómo escribe últimamente.","category":"CONCERN"}
                """.formatted(postId)).andExpect(status().isCreated());

        JsonNode signal = findByPost(jsonOf(getAs("/api/moderation/safety?status=open", staffToken)), postId);
        assertThat(signal).isNotNull();
        assertThat(signal.path("source").asText()).isEqualTo("MEMBER_REPORT");
        assertThat(signal.path("severity").asText()).isEqualTo("HIGH");
        assertThat(signal.path("reporterUsername").asText()).startsWith("quien_se_preocupa");
        assertThat(signal.path("reporterNote").asText()).contains("Me preocupa");
        assertThat(signal.path("matchedTerms")).isEmpty();

        // The ordinary report queue got it as well, with its category.
        JsonNode reports = jsonOf(getAs("/api/reports?status=OPEN", staffToken));
        boolean seen = false;
        for (JsonNode report : reports.path("items")) {
            if (report.path("postId").asLong() == postId) {
                seen = true;
                assertThat(report.path("category").asText()).isEqualTo("CONCERN");
            }
        }
        assertThat(seen).isTrue();
    }

    @Test
    void theLexiconShowsHowEachTermHasBeenDoing() throws Exception {
        String adminToken = login("admin", STAFF_PASSWORD);
        String staffToken = login(STAFF, STAFF_PASSWORD);
        String memberToken = register("lexico_metricas");
        postAs("/api/admin/safety-terms", adminToken, """
                {"pattern":"expresion medida","severity":"MEDIUM"}
                """).andExpect(status().isCreated());

        long threadId = createThread(memberToken, "ansiedad", "Métricas", "Mensaje de apertura sin nada.");
        long first = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Primera expresion medida del día."}
                """)).path("id").asLong();
        long second = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Segunda expresion medida del día."}
                """)).path("id").asLong();
        JsonNode queue = jsonOf(getAs("/api/moderation/safety?status=open", staffToken));
        postAs("/api/moderation/safety/" + findByPost(queue, first).path("key").asText() + "/review", staffToken,
                "{\"outcome\":\"FALSE_POSITIVE\"}").andExpect(status().isOk());
        postAs("/api/moderation/safety/" + findByPost(queue, second).path("key").asText() + "/review", staffToken,
                "{\"outcome\":\"NO_ACTION\"}").andExpect(status().isOk());

        JsonNode term = termOf(jsonOf(getAs("/api/admin/safety-terms", adminToken)), "expresion medida");
        assertThat(term.path("signals").asLong()).isEqualTo(2);
        assertThat(term.path("falsePositives").asLong()).isEqualTo(1);
        // A term nobody tripped reads zero, not null.
        JsonNode quiet = termOf(jsonOf(getAs("/api/admin/safety-terms", adminToken)), "quiero morirme");
        assertThat(quiet.path("falsePositives").isNumber()).isTrue();
    }

    private static JsonNode termOf(JsonNode terms, String pattern) {
        for (JsonNode term : terms) {
            if (term.path("pattern").asText().equals(pattern)) {
                return term;
            }
        }
        throw new AssertionError("term not listed: " + pattern);
    }

    @Test
    void administratorsCurateTheLexiconAndTheQueueFollows() throws Exception {
        String adminToken = login("admin", STAFF_PASSWORD);
        String staffToken = login(STAFF, STAFF_PASSWORD);
        String memberToken = register("lexico_miembro");

        getAs("/api/admin/safety-terms", memberToken).andExpect(status().isForbidden());
        getAs("/api/admin/safety-terms", staffToken).andExpect(status().isForbidden());
        JsonNode seeded = jsonOf(getAs("/api/admin/safety-terms", adminToken).andExpect(status().isOk()));
        assertThat(seeded.size()).isGreaterThanOrEqualTo(20);

        // A new term, normalised; duplicates are refused.
        JsonNode created = jsonOf(postAs("/api/admin/safety-terms", adminToken, """
                {"pattern":"  Frase De PRUEBA ","severity":"MEDIUM"}
                """).andExpect(status().isCreated()));
        assertThat(created.path("pattern").asText()).isEqualTo("frase de prueba");
        postAs("/api/admin/safety-terms", adminToken, """
                {"pattern":"frase de prueba","severity":"HIGH"}
                """).andExpect(status().isConflict());
        postAs("/api/admin/safety-terms", adminToken, """
                {"pattern":"","severity":"HIGH"}
                """).andExpect(status().isBadRequest());

        long threadId = createThread(memberToken, "ansiedad", "Léxico", "Mensaje de apertura sin nada.");
        JsonNode hit = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Esto contiene la frase de prueba."}
                """));
        assertThat(hit.path("supportOffered").asBoolean()).isTrue();

        // Disabled: the queue stops following it.
        long termId = created.path("id").asLong();
        JsonNode toggled = jsonOf(putAs("/api/admin/safety-terms/" + termId + "/enabled", adminToken,
                "{\"enabled\":false}").andExpect(status().isOk()));
        assertThat(toggled.path("enabled").asBoolean()).isFalse();
        JsonNode miss = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Otra vez la frase de prueba."}
                """));
        assertThat(miss.path("supportOffered").asBoolean()).isFalse();

        // Removed and re-created: the row is revived rather than duplicated.
        deleteAs("/api/admin/safety-terms/" + termId, adminToken).andExpect(status().isNoContent());
        JsonNode afterDelete = jsonOf(getAs("/api/admin/safety-terms", adminToken));
        for (JsonNode term : afterDelete) {
            assertThat(term.path("pattern").asText()).isNotEqualTo("frase de prueba");
        }
        JsonNode revived = jsonOf(postAs("/api/admin/safety-terms", adminToken, """
                {"pattern":"frase de prueba","severity":"HIGH"}
                """).andExpect(status().isCreated()));
        assertThat(revived.path("id").asLong()).isEqualTo(termId);
        assertThat(revived.path("severity").asText()).isEqualTo("HIGH");
        assertThat(revived.path("enabled").asBoolean()).isTrue();
        deleteAs("/api/admin/safety-terms/" + termId, adminToken).andExpect(status().isNoContent());

        JsonNode log = jsonOf(getAs("/api/moderation/log", staffToken));
        List<String> actions = new ArrayList<>();
        log.path("items").forEach(item -> actions.add(item.path("action").asText()));
        assertThat(actions).contains("SAFETY_TERM_CREATED", "SAFETY_TERM_TOGGLED", "SAFETY_TERM_REMOVED");
    }

    @Test
    void reviewedSignalsLeaveWithTheRetentionWindowAndWithTheAccount() throws Exception {
        String username = registerNamed("retencion");
        String memberToken = login(username, "Serenidad123");
        String staffToken = login(STAFF, STAFF_PASSWORD);
        String adminToken = login("admin", STAFF_PASSWORD);
        long threadId = createThread(memberToken, "ansiedad", "Retención", "Nada que ver aquí.");
        JsonNode reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Tengo pensamientos suicidas a ratos."}
                """));
        JsonNode signal = findByPost(jsonOf(getAs("/api/moderation/safety?status=open", staffToken)),
                reply.path("id").asLong());
        String key = signal.path("key").asText();
        postAs("/api/moderation/safety/" + key + "/review", staffToken, "{\"outcome\":\"NO_ACTION\"}")
                .andExpect(status().isOk());

        long userId = signals.findByPublicKey(key).orElseThrow().getUser().getId();

        // Fresh reviewed rows survive the purge; old ones do not.
        int purgedNow = signals.purgeReviewedBefore(Instant.now().minus(SafetySignalService.RETENTION));
        assertThat(signals.findByPublicKey(key)).isPresent();
        SafetySignal row = signals.findByPublicKey(key).orElseThrow();
        row.setReviewedAt(Instant.now().minus(SafetySignalService.RETENTION).minus(1, ChronoUnit.DAYS));
        signals.save(row);
        assertThat(signals.purgeReviewedBefore(Instant.now().minus(SafetySignalService.RETENTION)))
                .isGreaterThanOrEqualTo(purgedNow + 1);
        assertThat(signals.findByPublicKey(key)).isEmpty();

        // Erasing the account takes every signal about the member with it.
        postAs("/api/threads/" + threadId + "/posts", memberToken, """
                {"content":"Otra vez con pensamientos suicidas."}
                """).andExpect(status().isCreated());
        assertThat(signals.findTop20ByUserIdOrderByCreatedAtDesc(userId)).isNotEmpty();
        deleteAs("/api/admin/users/" + username, adminToken).andExpect(status().isNoContent());
        assertThat(signals.findTop20ByUserIdOrderByCreatedAtDesc(userId)).isEmpty();
        assertThat(auditTrail.findAll()).extracting(entry -> entry.getAction()).contains("safety_signals_erased");
    }

    @Test
    void theSignalsHaveTheirOwnPermissionApartFromTheReports() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String staffToken = login(STAFF, STAFF_PASSWORD);
        String volunteer = registerNamed("voluntaria");
        String volunteerToken = login(volunteer, "Serenidad123");

        // The catalogue lists it, translated like the rest when the console asks in English.
        JsonNode catalogue = jsonOf(mockMvc.perform(get("/api/admin/permissions")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + admin)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "en")).andExpect(status().isOk()));
        List<String> keys = new ArrayList<>();
        catalogue.forEach(entry -> keys.add(entry.path("key").asText()));
        assertThat(keys).contains("moderation.safety", "moderation.reports");
        catalogue.forEach(entry -> {
            if (entry.path("key").asText().equals("moderation.safety")) {
                assertThat(entry.path("label").asText()).isEqualTo("Review the wellbeing signals");
            }
        });

        // Delegating the complaints to a member does not hand over the signals (S-34).
        putAs("/api/admin/users/" + volunteer + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.reports\",\"allowed\":true}]}")
                .andExpect(status().isOk());
        getAs("/api/reports", volunteerToken).andExpect(status().isOk());
        getAs("/api/moderation/safety", volunteerToken).andExpect(status().isForbidden());
        getAs("/api/moderation/safety/members/" + STAFF, volunteerToken).andExpect(status().isForbidden());
        putAs("/api/admin/users/" + volunteer + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.safety\",\"allowed\":true}]}")
                .andExpect(status().isOk());
        getAs("/api/moderation/safety", volunteerToken).andExpect(status().isOk());

        // And the staff can be kept out of the signals while they still handle the reports.
        putAs("/api/admin/users/" + STAFF + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.safety\",\"allowed\":false}]}")
                .andExpect(status().isOk());
        getAs("/api/moderation/safety", staffToken).andExpect(status().isForbidden());
        getAs("/api/reports", staffToken).andExpect(status().isOk());
        putAs("/api/admin/users/" + STAFF + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.safety\",\"allowed\":true}]}")
                .andExpect(status().isOk());
        getAs("/api/moderation/safety", staffToken).andExpect(status().isOk());
    }

    private static JsonNode findByPost(JsonNode queue, long postId) {
        for (JsonNode item : queue.path("items")) {
            if (item.path("postId").asLong() == postId) {
                return item;
            }
        }
        return null;
    }

    private long countBell(String token, String type) throws Exception {
        long count = 0;
        for (JsonNode item : jsonOf(getAs("/api/notifications?size=100", token)).path("items")) {
            if (type.equals(item.path("type").asText())) {
                count++;
            }
        }
        return count;
    }
}
