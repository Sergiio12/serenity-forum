package com.serenity.forum.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.serenity.forum.support.BaseIntegrationTest;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/**
 * Minimum age of the community (ADR 0019): the register declaration is
 * mandatory, the profile refuses birth dates below the limit and the public
 * configuration tells the SPA which number to show.
 */
class AgePolicyFlowTest extends BaseIntegrationTest {

    @Test
    void registrationRequiresTheAgeDeclaration() throws Exception {
        String name = "joven" + System.nanoTime();
        String withoutDeclaration = """
                {"username":"%s","email":"%s@test.local","password":"Serenidad123"}
                """.formatted(name, name);
        postAs("/api/auth/register", null, withoutDeclaration)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0]").value("ageConfirmed: " + AgePolicy.DECLARATION_MESSAGE));

        String denied = withoutDeclaration.replace("{\"username\"", "{\"ageConfirmed\":false,\"username\"");
        assertThat(registerRaw(denied).getResponse().getStatus()).isEqualTo(400);

        String declared = withoutDeclaration.replace("{\"username\"", "{\"ageConfirmed\":true,\"username\"");
        assertThat(registerRaw(declared).getResponse().getStatus()).isEqualTo(201);
    }

    @Test
    void profileRefusesBirthDatesBelowTheMinimumAge() throws Exception {
        String member = registerNamed("cumple");
        String token = login(member, "Serenidad123");
        LocalDate today = LocalDate.now();

        putAs("/api/members/me", token, profileBody(today.minusYears(AgePolicy.MINIMUM_AGE).plusDays(1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(AgePolicy.UNDERAGE_MESSAGE));

        LocalDate justOld = today.minusYears(AgePolicy.MINIMUM_AGE);
        putAs("/api/members/me", token, profileBody(justOld))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.birthDate").value(justOld.toString()));

        // Clearing the field keeps working: the date is optional.
        putAs("/api/members/me", token, "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\"\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.birthDate").doesNotExist());
    }

    @Test
    void publicConfigurationAnnouncesTheMinimumAge() throws Exception {
        getAs("/api/site", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.minimumAge").value(AgePolicy.MINIMUM_AGE));
        assertThat(AgePolicy.isAllowed(null, LocalDate.now())).isTrue();
        assertThat(AgePolicy.latestAllowedBirthDate(LocalDate.of(2026, 10, 10))).isEqualTo(LocalDate.of(2010, 10, 10));
        assertThat(AgePolicy.isAllowed(LocalDate.of(2010, 10, 10), LocalDate.of(2026, 10, 10))).isTrue();
        assertThat(AgePolicy.isAllowed(LocalDate.of(2010, 10, 11), LocalDate.of(2026, 10, 10))).isFalse();
    }

    private String profileBody(LocalDate birthDate) {
        return "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\"" + birthDate + "\"}";
    }
}
