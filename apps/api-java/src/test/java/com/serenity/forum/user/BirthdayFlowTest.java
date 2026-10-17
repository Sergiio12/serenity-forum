package com.serenity.forum.user;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the birthdays feature: setting a public birth date,
 * the today flag on the profile and the upcoming-birthdays widget list.
 */
class BirthdayFlowTest extends BaseIntegrationTest {

    @Test
    void membersSetTheirBirthdayAndTheWidgetListsUpcomingOnes() throws Exception {
        String member = registerNamed("cumper");
        String token = login(member, "Serenidad123");

        // A birthday celebrated today flags the profile and leads the widget.
        LocalDate birthday = LocalDate.now().minusYears(24);
        putAs("/api/members/me", token, profileBody(birthday))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.birthDate").value(birthday.toString()));

        getAs("/api/members/" + member, token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.birthDate").value(birthday.toString()))
                .andExpect(jsonPath("$.birthdayToday").value(true));

        var widget = getAs("/api/members/birthdays", token)
                .andExpect(status().isOk());
        var items = jsonOf(widget);
        org.assertj.core.api.Assertions.assertThat(items.isArray()).isTrue();
        // Today-first ordering and the member's own entry with the right age.
        org.assertj.core.api.Assertions.assertThat(items.get(0).path("daysUntilBirthday").asLong()).isZero();
        var mine = findMember(items, member);
        org.assertj.core.api.Assertions.assertThat(mine).isNotNull();
        org.assertj.core.api.Assertions.assertThat(mine.path("birthdayToday").asBoolean()).isTrue();
        org.assertj.core.api.Assertions.assertThat(mine.path("turningAge").asInt()).isEqualTo(24);

        // Another member celebrating within the window appears with the
        // right countdown; nube_tinta (demo) also celebrates today.
        LocalDate soon = LocalDate.now().plusDays(3).minusYears(30);
        String soonMember = registerNamed("sooncumper");
        putAs("/api/members/me", login(soonMember, "Serenidad123"), profileBody(soon))
                .andExpect(status().isOk());

        var listing = jsonOf(getAs("/api/members/birthdays?windowDays=7", token));
        org.assertj.core.api.Assertions.assertThat(
                listing.toString().contains(soonMember)).isTrue();

        // Members without a birth date never appear and show no flag.
        String plain = registerNamed("plainface");
        getAs("/api/members/" + plain, token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.birthDate").doesNotExist())
                .andExpect(jsonPath("$.birthdayToday").value(false));
    }

    @Test
    void invalidBirthDatesAreRejected() throws Exception {
        String member = registerNamed("dodger");
        String token = login(member, "Serenidad123");

        putAs("/api/members/me", token,
                "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\"2099-01-01\"}")
                .andExpect(status().isBadRequest());

        putAs("/api/members/me", token,
                "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\"12/03/1990\"}")
                .andExpect(status().isBadRequest());

        putAs("/api/members/me", token,
                "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\"1899-12-31\"}")
                .andExpect(status().isBadRequest());

        // A blank value clears the birthday.
        putAs("/api/members/me", token,
                "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\"\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.birthDate").doesNotExist());
    }

    /** Finds the widget entry of a member inside the birthdays list. */
    private com.fasterxml.jackson.databind.JsonNode findMember(
            com.fasterxml.jackson.databind.JsonNode items, String username) {
        for (var entry : items) {
            if (entry.path("card").path("username").asText().equals(username)) {
                return entry;
            }
        }
        return null;
    }

    private String profileBody(LocalDate birthDate) {
        return "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\""
                + birthDate.format(DateTimeFormatter.ISO_LOCAL_DATE) + "\"}";
    }
}
