package com.serenity.forum.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.MonthDay;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Minimisation of the birth date (security audit S-06, ADR 0033): the full
 * date is the member's; everybody else gets the day, the month and the age,
 * and only while the member keeps them visible.
 */
class BirthdayPrivacyFlowTest extends BaseIntegrationTest {

    @Test
    void othersSeeTheDayMonthAndAgeButNeverTheFullDate() throws Exception {
        String member = registerNamed("fechaminima");
        String token = login(member, "Serenidad123");
        LocalDate birth = LocalDate.now().minusYears(31).minusDays(10);
        putAs("/api/members/me", token, profileBody(birth)).andExpect(status().isOk());

        // The owner keeps the full date (the settings form edits it).
        getAs("/api/members/" + member, token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.birthDate").value(birth.toString()))
                .andExpect(jsonPath("$.birthday").value(MonthDay.from(birth).toString()))
                .andExpect(jsonPath("$.age").value(31));

        // Another member and an anonymous reader: month-day and age only.
        String other = login(registerNamed("fechamirona"), "Serenidad123");
        for (String viewer : new String[] {other, null}) {
            JsonNode profile = jsonOf(getAs("/api/members/" + member, viewer).andExpect(status().isOk()));
            assertThat(profile.path("birthDate").isMissingNode() || profile.path("birthDate").isNull())
                    .as("la fecha completa no sale del servidor para terceros")
                    .isTrue();
            assertThat(profile.path("birthday").asText()).isEqualTo(MonthDay.from(birth).toString());
            assertThat(profile.path("age").asInt()).isEqualTo(31);
            assertThat(profile.toString()).doesNotContain(birth.toString());
        }
    }

    @Test
    void switchingTheBirthdayOffHidesItFromOthersAndFromTheWidget() throws Exception {
        String member = registerNamed("fechaoculta");
        String token = login(member, "Serenidad123");
        LocalDate today = LocalDate.now().minusYears(40);
        putAs("/api/members/me", token, profileBody(today)).andExpect(status().isOk());
        String other = login(registerNamed("fechavecina"), "Serenidad123");

        // Visible by default: today's birthday is celebrated and listed.
        getAs("/api/members/" + member, other)
                .andExpect(jsonPath("$.birthdayToday").value(true))
                .andExpect(jsonPath("$.age").value(40));
        assertThat(jsonOf(getAs("/api/members/birthdays", other)).toString()).contains(member);
        getAs("/api/members/me/settings", token).andExpect(jsonPath("$.showBirthday").value(true));

        putAs("/api/members/me/settings", token, "{\"showBirthday\":false}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.showBirthday").value(false));

        JsonNode hidden = jsonOf(getAs("/api/members/" + member, other).andExpect(status().isOk()));
        assertThat(hidden.path("birthday").isNull() || hidden.path("birthday").isMissingNode()).isTrue();
        assertThat(hidden.path("age").isNull() || hidden.path("age").isMissingNode()).isTrue();
        assertThat(hidden.path("birthdayToday").asBoolean()).isFalse();
        assertThat(jsonOf(getAs("/api/members/birthdays", other)).toString()).doesNotContain(member);

        // The member still sees everything of their own, and the widget never
        // carried the full date for anybody.
        getAs("/api/members/" + member, token)
                .andExpect(jsonPath("$.birthDate").value(today.toString()))
                .andExpect(jsonPath("$.birthdayToday").value(true));
        JsonNode widget = jsonOf(getAs("/api/members/birthdays", token));
        for (JsonNode entry : widget) {
            assertThat(entry.has("birthDate")).isFalse();
            assertThat(entry.path("birthday").asText()).startsWith("--");
        }
    }

    private static String profileBody(LocalDate birthDate) {
        return "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\"" + birthDate + "\"}";
    }
}
