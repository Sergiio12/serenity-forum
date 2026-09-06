package com.serenity.forum.user;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The XenForo identity line: gender choice next to the birth date, exposed
 * with the computed age on the public profile.
 */
class GenderProfileFlowTest extends BaseIntegrationTest {

    @Test
    void membersPublishTheirGenderAndTheProfileShowsTheAge() throws Exception {
        String member = registerNamed("identidad");
        String token = login(member, "Password123");

        LocalDate birth = LocalDate.now().minusYears(19);
        putAs("/api/members/me", token, identity(birth, "FEMALE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.gender").value("FEMALE"))
                .andExpect(jsonPath("$.birthDate").value(birth.format(DateTimeFormatter.ISO_LOCAL_DATE)));

        var profile = jsonOf(getAs("/api/members/" + member, token));
        assertThat(profile.path("gender").asText()).isEqualTo("FEMALE");
        assertThat(profile.path("age").asInt()).isEqualTo(19);

        // Invalid genders are rejected; blank clears the field.
        putAs("/api/members/me", token, identity(birth, "ROBOT")).andExpect(status().isBadRequest());
        putAs("/api/members/me", token, identity(birth, "")).andExpect(status().isOk());
        var cleared = jsonOf(getAs("/api/members/" + member, token));
        assertThat(cleared.path("gender").isNull()).isTrue();
    }

    private String identity(LocalDate birth, String gender) {
        return "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\""
                + birth.format(DateTimeFormatter.ISO_LOCAL_DATE) + "\",\"gender\":\"" + gender + "\"}";
    }
}
