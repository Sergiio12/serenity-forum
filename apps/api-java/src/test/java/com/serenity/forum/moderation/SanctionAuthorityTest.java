package com.serenity.forum.moderation;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Who may sanction whom.
 *
 * <p>The silence and its lift used to trust whoever called them: the hierarchy
 * gate only asked whether the *target* was staff, so the answer for a member
 * pointing at another member was always yes. Any signed-in account could mute any
 * other —and lift the silence afterwards, leaving no trace of who did it beyond
 * the moderation log— because no endpoint and no service asked whether the caller
 * held the sanctions permission. The suspension was guarded; its lighter sibling
 * was not.</p>
 */
class SanctionAuthorityTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void aMemberCannotSanctionAnotherMember() throws Exception {
        String victim = registerNamed("silenciada");
        String attacker = registerNamed("entrometida");
        String token = login(attacker, "Serenidad123");

        postAs("/api/moderation/users/" + victim + "/mute", token,
                "{\"hours\":24,\"reason\":\"porque puedo\"}")
                .andExpect(status().isForbidden());
        postAs("/api/moderation/users/" + victim + "/unmute", token, "{}")
                .andExpect(status().isForbidden());
        postAs("/api/moderation/users/" + victim + "/ban", token, "{\"reason\":\"porque puedo\"}")
                .andExpect(status().isForbidden());
        postAs("/api/moderation/users/" + victim + "/unban", token, "{}")
                .andExpect(status().isForbidden());

        // The member the attack pointed at keeps writing: nothing reached them.
        long threadId = createThread(login(victim, "Serenidad123"), "desahogo",
                "Sigo pudiendo escribir", "Nadie me ha silenciado, y nadie podía.");
        assertThat(threadId).isPositive();
    }

    @Test
    void staffSilencesAMemberAndLiftsTheSilence() throws Exception {
        String member = registerNamed("ruidosa");
        String memberToken = login(member, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + member + "/mute", staff,
                "{\"hours\":6,\"reason\":\"tono en la conversación\"}")
                .andExpect(status().isNoContent());
        postAs("/api/moderation/users/" + member + "/unmute", staff, "{}")
                .andExpect(status().isNoContent());
    }

    @Test
    void onlyAnAdministratorSilencesTheTeam() throws Exception {
        String staff = demoToken("EquipoSerenidad");
        String admin = demoToken("admin");

        postAs("/api/moderation/users/admin/mute", staff, "{\"hours\":1,\"reason\":\"intento\"}")
                .andExpect(status().isForbidden());
        postAs("/api/moderation/users/EquipoSerenidad/mute", admin, "{\"hours\":1,\"reason\":\"prueba\"}")
                .andExpect(status().isNoContent());
        postAs("/api/moderation/users/EquipoSerenidad/unmute", admin, "{}")
                .andExpect(status().isNoContent());
    }

    @Test
    void aDelegatedModeratorKeepsTheSanctionsPermission() throws Exception {
        String member = registerNamed("delegada");
        String target = registerNamed("objetivo");
        String admin = demoToken("admin");

        // The catalogue lets an administrator hand the sanctions permission to a
        // member who is not staff; the gate must honour the grant instead of
        // falling back on the role.
        putAs("/api/admin/users/" + member + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.bans\",\"allowed\":true}]}")
                .andExpect(status().isOk());

        String memberToken = login(member, "Serenidad123");
        postAs("/api/moderation/users/" + target + "/mute", memberToken,
                "{\"hours\":2,\"reason\":\"delegación en vigor\"}")
                .andExpect(status().isNoContent());

        // The private representation carries the effective keys, so the SPA can
        // open the console to the delegate and hide what was not granted (B-72).
        var mine = jsonOf(getAs("/api/auth/me", memberToken)).path("permissions");
        assertThat(mine.toString()).isEqualTo("[\"moderation.bans\"]");
        assertThat(jsonOf(getAs("/api/auth/me", login(target, "Serenidad123"))).path("permissions")).isEmpty();
        var staff = jsonOf(getAs("/api/auth/me", demoToken("EquipoSerenidad"))).path("permissions").toString();
        assertThat(staff).contains("moderation.reports", "moderation.safety").doesNotContain("admin.");
        assertThat(jsonOf(getAs("/api/auth/me", admin)).path("permissions")).hasSize(11);
    }

    @Test
    void nobodySanctionsThemselves() throws Exception {
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/EquipoSerenidad/mute", staff, "{\"hours\":1,\"reason\":\"yo misma\"}")
                .andExpect(status().is4xxClientError());
    }

    private String demoToken(String username) throws Exception {
        return login(username, DEMO_PASSWORD);
    }
}
