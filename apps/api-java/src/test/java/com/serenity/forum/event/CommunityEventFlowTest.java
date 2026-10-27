package com.serenity.forum.event;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** HTTP contract and permission tests for the community calendar. */
class CommunityEventFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void publishesEventsForGuestsAndReturnsThemInsideTheSelectedMonth() throws Exception {
        String staff = demoToken("EquipoSerenidad");
        String body = """
                {"title":"Charla de bienvenida","description":"Un espacio tranquilo para conocernos.",
                 "startsAt":"2030-05-14T18:00:00Z","endsAt":"2030-05-14T19:30:00Z",
                 "location":"Sala común","meetingUrl":"https://meet.example.org/serenity"}
                """;

        MvcResult created = postAs("/api/events", staff, body)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("Charla de bienvenida"))
                .andExpect(jsonPath("$.organizer.username").value("EquipoSerenidad"))
                .andExpect(jsonPath("$.cancelled").value(false))
                .andReturn();
        String key = objectMapper.readTree(created.getResponse().getContentAsString()).path("publicKey").asText();

        JsonNode may = jsonOf(getAs("/api/events?year=2030&month=5", null));
        assertThat(may.path("items")).hasSize(1);
        assertThat(may.path("items").get(0).path("publicKey").asText()).isEqualTo(key);
        assertThat(jsonOf(getAs("/api/events/" + key, null)).path("description").asText())
                .contains("espacio tranquilo");

        JsonNode anotherMonth = jsonOf(getAs("/api/events?year=2030&month=6", null));
        assertThat(anotherMonth.path("items")).isEmpty();
    }

    @Test
    void onlyStaffCanManageAndTheEditorCanCancelAnEvent() throws Exception {
        String member = registerNamed("eventmember");
        String memberToken = login(member, "Serenidad123");
        postAs("/api/events", memberToken,
                "{\"title\":\"No autorizado\",\"description\":\"no\","
                        + "\"startsAt\":\"2030-06-01T10:00:00Z\"}")
                .andExpect(status().isForbidden());

        String staff = demoToken("EquipoSerenidad");
        MvcResult created = postAs("/api/events", staff,
                "{\"title\":\"Paseo sereno\",\"description\":\"Aire y compañía.\","
                        + "\"startsAt\":\"2030-06-02T10:00:00Z\"}")
                .andExpect(status().isCreated()).andReturn();
        String key = objectMapper.readTree(created.getResponse().getContentAsString()).path("publicKey").asText();

        putAs("/api/events/" + key, staff,
                "{\"title\":\"Paseo sereno\",\"description\":\"Se aplaza por lluvia.\","
                        + "\"startsAt\":\"2030-06-09T10:00:00Z\",\"cancelled\":true}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cancelled").value(true));
        assertThat(jsonOf(getAs("/api/events?year=2030&month=6", null)).path("items").get(0)
                .path("cancelled").asBoolean()).isTrue();
    }

    @Test
    void rejectsInvalidTimesAndMeetingLinksAndSoftDeletesEntries() throws Exception {
        String staff = demoToken("EquipoSerenidad");
        postAs("/api/events", staff,
                "{\"title\":\"Hora imposible\",\"description\":\"no\","
                        + "\"startsAt\":\"2030-07-01T10:00:00Z\",\"endsAt\":\"2030-07-01T09:00:00Z\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/events", staff,
                "{\"title\":\"Enlace inseguro\",\"description\":\"no\","
                        + "\"startsAt\":\"2030-07-01T10:00:00Z\",\"meetingUrl\":\"javascript:alert(1)\"}")
                .andExpect(status().isBadRequest());

        MvcResult created = postAs("/api/events", staff,
                "{\"title\":\"Se retira\",\"description\":\"Entrada temporal.\","
                        + "\"startsAt\":\"2030-07-03T10:00:00Z\"}")
                .andExpect(status().isCreated()).andReturn();
        String key = objectMapper.readTree(created.getResponse().getContentAsString()).path("publicKey").asText();

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .delete("/api/events/" + key)
                        .header("Authorization", "Bearer " + staff))
                .andExpect(status().isNoContent());
        getAs("/api/events/" + key, null).andExpect(status().isNotFound());
        assertThat(jsonOf(getAs("/api/events?year=2030&month=7", null)).path("items")).isEmpty();

        // Publishing and withdrawing a calendar entry leave a trace naming who and which (S-108),
        // without the description.
        assertThat(auditTrail.findAll().stream()
                .filter(entry -> "EquipoSerenidad".equals(entry.getActor()) && entry.getDetail().contains(key))
                .map(entry -> entry.getAction()))
                .contains("event_published", "event_deleted");
        assertThat(auditTrail.findAll().stream().map(entry -> entry.getDetail()).noneMatch(
                detail -> detail.contains("Entrada temporal"))).isTrue();
    }

    @Test
    void publishesAnIcalendarSubscriptionWithEscapedText() throws Exception {
        String staff = demoToken("EquipoSerenidad");
        Instant start = Instant.now().plus(30, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
        Instant end = start.plus(90, ChronoUnit.MINUTES);
        String body = """
                {"title":"Encuentro, calma; edición","description":"Un espacio tranquilo.",
                 "startsAt":"%s","endsAt":"%s","location":"Sala, norte",
                 "meetingUrl":"https://meet.example.org/serenity"}
                """.formatted(start, end);
        postAs("/api/events", staff, body).andExpect(status().isCreated());
        postAs("/api/events", staff, body.replace("Encuentro, calma; edición", "Evento cancelado")
                .replace("\"meetingUrl\"", "\"cancelled\":true,\"meetingUrl\""))
                .andExpect(status().isCreated());

        MvcResult feed = getAs("/api/events/calendar.ics", null)
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers
                        .content().contentTypeCompatibleWith("text/calendar"))
                .andReturn();
        // RFC 5545 §3.1 folds content lines at 75 octets; a client unfolds them
        // (CRLF + one whitespace) before reading, and so does this assertion.
        String ical = feed.getResponse().getContentAsString().replace("\r\n ", "").replace("\r\n\t", "");
        assertThat(ical).contains("BEGIN:VCALENDAR", "VERSION:2.0", "END:VCALENDAR")
                .contains("SUMMARY:Encuentro\\, calma\\; edición")
                .contains("LOCATION:Sala\\, norte")
                .contains("Enlace de reunión: https://meet.example.org/serenity")
                .contains("STATUS:CONFIRMED", "STATUS:CANCELLED");
    }

    private String demoToken(String username) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + username + "\",\"password\":\""
                        + DEMO_PASSWORD + "\"}"))
                .andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }
}
