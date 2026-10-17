package com.serenity.forum.ignore;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The team is an authority: nobody ignores the staff and the staff ignores
 * nobody. The profile exposes who may ignore whom so clients cannot render
 * buttons the API would reject.
 */
class IgnoreAuthorityFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void membersCannotIgnoreTheTeamAndTheTeamCannotIgnoreMembers() throws Exception {
        String member = registerNamed("civil");
        String memberToken = login(member, "Serenidad123");
        String staffToken = login("EquipoSerenidad", DEMO_PASSWORD);

        // Ignoring a staff member is rejected with a clear message.
        putAs("/api/members/EquipoSerenidad/ignore", memberToken, "{}")
                .andExpect(status().isBadRequest());

        // The staff cannot ignore anyone either.
        putAs("/api/members/" + member + "/ignore", staffToken, "{}")
                .andExpect(status().isBadRequest());

        // Members ignoring members still works and unignores too.
        String other = registerNamed("vecino");
        putAs("/api/members/" + other + "/ignore", memberToken, "{}")
                .andExpect(status().isNoContent());
        getAs("/api/members/" + other, memberToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.viewerIgnores").value(true))
                .andExpect(jsonPath("$.viewerCanIgnore").value(true))
                .andExpect(jsonPath("$.viewerCanReport").value(true));
        deleteAs("/api/members/" + other + "/ignore", memberToken)
                .andExpect(status().isNoContent());
    }

    @Test
    void profilesMarkStaffAsAboveIgnoreAndReports() throws Exception {
        String member = registerNamed("curioso");
        String memberToken = login(member, "Serenidad123");
        String other = registerNamed("vecina");

        var staffProfile = jsonOf(getAs("/api/members/EquipoSerenidad", memberToken));
        assertThat(staffProfile.path("viewerCanIgnore").asBoolean()).isFalse();
        assertThat(staffProfile.path("viewerCanReport").asBoolean()).isFalse();

        var adminProfile = jsonOf(getAs("/api/members/admin", memberToken));
        assertThat(adminProfile.path("viewerCanIgnore").asBoolean()).isFalse();
        assertThat(adminProfile.path("viewerCanReport").asBoolean()).isFalse();

        var memberProfile = jsonOf(getAs("/api/members/" + other, memberToken));
        assertThat(memberProfile.path("viewerCanIgnore").asBoolean()).isTrue();
        assertThat(memberProfile.path("viewerCanReport").asBoolean()).isTrue();
    }
}
