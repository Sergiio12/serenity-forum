package com.serenity.forum.profilepost;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The wall follows the same granular content permission as threads and posts. */
class WallContentAuthorityTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad2026";
    private static final String REVOKE = "{\"grants\":[{\"permission\":\"moderation.posts\",\"allowed\":false}]}";
    private static final String GRANT = "{\"grants\":[{\"permission\":\"moderation.posts\",\"allowed\":true}]}";

    @Test
    void revokedStaffCannotModerateOthersButAuthorsAndWallOwnersKeepTheirRights() throws Exception {
        String owner = registerNamed("wallownerperm");
        String author = registerNamed("wallauthorperm");
        String authorToken = login(author, "Serenidad123");
        String staffName = registerNamed("wallstaffperm");
        String admin = login("admin", PASSWORD);
        putAs("/api/moderation/users/" + staffName + "/role", admin, "{\"role\":\"STAFF\"}")
                .andExpect(status().isOk());
        String staff = login(staffName, "Serenidad123");
        long otherPost = postOn(owner, authorToken, "Palabras de otra persona.");
        long ownPost = postOn(owner, staff, "Palabras propias del equipo.");
        long onOwnWall = postOn(staffName, authorToken, "Mensaje en el muro del equipo.");

        putAs("/api/admin/users/" + staffName + "/permissions", admin, REVOKE).andExpect(status().isOk());
        try {
            putAs("/api/profile-posts/" + otherPost, staff, "{\"body\":\"No debe cambiar.\"}")
                    .andExpect(status().isForbidden());
            deleteAs("/api/profile-posts/" + otherPost, staff).andExpect(status().isForbidden());
            putAs("/api/profile-posts/" + ownPost, staff, "{\"body\":\"El autor corrige lo suyo.\"}")
                    .andExpect(status().isOk());
            deleteAs("/api/profile-posts/" + onOwnWall, staff).andExpect(status().isNoContent());
            var wall = jsonOf(getAs("/api/members/" + owner + "/wall", null));
            assertThat(wall.path("totalElements").asLong()).isEqualTo(2);
            assertThat(wall.toString()).contains("Palabras de otra persona.");
            deleteAs("/api/profile-posts/" + ownPost, staff).andExpect(status().isNoContent());
            var ownActions = jsonOf(getAs("/api/moderation/log?moderator=" + staffName, admin)).path("items");
            assertThat(ownActions.findValuesAsText("targetLabel")).doesNotContain(owner, staffName);
        } finally {
            putAs("/api/admin/users/" + staffName + "/permissions", admin, GRANT).andExpect(status().isOk());
        }
    }

    @Test
    void aDelegatedMemberCanModerateAnotherWallWithTheKey() throws Exception {
        String owner = registerNamed("wallownergrant");
        String author = registerNamed("wallauthorgrant");
        String authorToken = login(author, "Serenidad123");
        String delegate = registerNamed("wallmoderator");
        String token = login(delegate, "Serenidad123");
        long postId = postOn(owner, authorToken, "Mensaje para moderar.");
        String url = "/api/profile-posts/" + postId;
        putAs(url, token, "{\"body\":\"Sin permiso.\"}").andExpect(status().isForbidden());
        deleteAs(url, token).andExpect(status().isForbidden());
        assertThat(auditTrail.findAll()).anySatisfy(entry -> {
            assertThat(entry.getActor()).isEqualTo(delegate);
            assertThat(entry.getAction()).isEqualTo("permission_denied");
            assertThat(entry.getDetail()).contains("moderation.posts");
        });

        String admin = login("admin", PASSWORD);
        putAs("/api/admin/users/" + delegate + "/permissions", admin, GRANT).andExpect(status().isOk());
        putAs(url, token, "{\"body\":\"Editado por una persona delegada.\"}").andExpect(status().isOk());
        deleteAs(url, token).andExpect(status().isNoContent());
        assertThat(jsonOf(getAs("/api/members/" + owner + "/wall", null)).path("totalElements").asLong()).isZero();
        var actions = jsonOf(getAs("/api/moderation/log?moderator=" + delegate, admin)).path("items");
        assertThat(actions.findValuesAsText("action")).contains("EDIT_PROFILE_POST", "DELETE_PROFILE_POST");
        assertThat(actions.findValuesAsText("targetLabel")).containsOnly(owner);
        assertThat(actions.findValuesAsText("targetType")).containsOnly("MURO");
    }

    private long postOn(String owner, String token, String body) throws Exception {
        return jsonOf(postAs("/api/members/" + owner + "/wall", token,
                "{\"body\":\"" + body + "\"}").andExpect(status().isCreated())).path("id").asLong();
    }
}
