package com.serenity.forum.auth;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * How a forum deployed without demo data gets its first administrator.
 *
 * <p>The shared suite runs against the seeded database, where an administrator
 * exists from the start and the question never arises. A production deployment
 * ({@code seed-demo-data: false}) has no accounts at all, and the boards, the
 * staff and the registration policy can only be set by an administrator. This
 * case boots a second context on an empty schema, the way a container does on
 * its first start, and checks the rule that unlocks it: the first account is
 * the administrator, the second is an ordinary member, and the first can
 * already do administrative work.</p>
 */
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:serenity-empty;DB_CLOSE_DELAY=-1",
    "serenity.seed-demo-data=false"
})
class EmptyForumBootstrapTest extends BaseIntegrationTest {

    @Test
    void theFirstAccountOfAnEmptyForumIsItsAdministratorAndOnlyThatOne() throws Exception {
        String founder = register("fundadora");
        getAs("/api/auth/me", founder)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("ADMIN"));

        String second = register("segunda");
        getAs("/api/auth/me", second)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("MEMBER"));

        // The founder can build the forum: a category group, the first thing an
        // empty board needs, is an administrator-only write.
        postAs("/api/categories", founder,
                "{\"name\":\"Comunidad\",\"description\":\"El primer grupo del foro.\"}")
                .andExpect(status().isCreated());
        postAs("/api/categories", second,
                "{\"name\":\"Intrusa\",\"description\":\"Un miembro no crea grupos.\"}")
                .andExpect(status().isForbidden());

        // The trail says which account was born as administrator.
        String trail = jsonOf(getAs("/api/admin/audit?size=50", founder)).toString();
        assertThat(trail).contains("primera cuenta de un foro vacío");
    }
}
