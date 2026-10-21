package com.serenity.forum.moderation;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Only administrators delete accounts, and never accounts of the team. A
 * deleted account cannot log in, its profile is gone and its old token
 * carries no authority. Tests only ever delete fresh accounts: demo members
 * are shared state of the whole suite.
 */
class AccountDeletionFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void adminsDeleteAccountsAndDeletedMembersLoseAllAccess() throws Exception {
        String member = registerNamed("condenado");
        String memberToken = login(member, "Serenidad123");
        String adminToken = login("admin", DEMO_PASSWORD);

        long membersBefore = jsonOf(getAs("/api/stats", null)).path("members").asLong();

        deleteAs("/api/admin/users/" + member, adminToken)
                .andExpect(status().isNoContent());

        // Login is refused and the profile disappears.
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/auth/login")
                        .contentType("application/json")
                        .content("{\"identifier\":\"" + member + "\",\"password\":\"Serenidad123\"}"))
                .andExpect(status().isUnauthorized());
        getAs("/api/members/" + member, null).andExpect(status().isNotFound());

        // The content search does not resurrect the tombstone either.
        getAs("/api/search?author=" + member, null).andExpect(status().isNotFound());

        // The old token no longer authenticates anything.
        getAs("/api/auth/me", memberToken).andExpect(status().isUnauthorized());

        // The member total shrinks and the directory hides the account.
        long membersAfter = jsonOf(getAs("/api/stats", null)).path("members").asLong();
        assertThat(membersAfter).isEqualTo(membersBefore - 1);
        var directory = jsonOf(getAs("/api/members?size=100", adminToken));
        assertThat(directory.path("items").toString()).doesNotContain("\"" + member + "\"");

        // Deleting twice is refused, and team accounts can never be deleted.
        deleteAs("/api/admin/users/" + member, adminToken).andExpect(status().isBadRequest());
        deleteAs("/api/admin/users/admin", adminToken).andExpect(status().isBadRequest());
        deleteAs("/api/admin/users/EquipoSerenidad", adminToken).andExpect(status().isBadRequest());

        // Promoted administrators are team accounts too: deletion is refused.
        String promoted = registerNamed("ascendido");
        putAs("/api/moderation/users/" + promoted + "/role", adminToken, "{\"role\":\"ADMIN\"}")
                .andExpect(status().isOk());
        deleteAs("/api/admin/users/" + promoted, adminToken).andExpect(status().isBadRequest());

        // Only administrators can delete accounts.
        String intruder = registerNamed("intruso");
        deleteAs("/api/admin/users/" + intruder, login(intruder, "Serenidad123"))
                .andExpect(status().isForbidden());
    }
}
