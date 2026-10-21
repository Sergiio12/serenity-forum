package com.serenity.forum.user;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The revision history of a member (Envers, ADR 0006) keeps who changed the
 * row and when; it must not keep a copy of every secret and personal field the
 * row ever held (security audit S-17, ADR 0034): password hashes, second-factor
 * secrets, e-mail, IP, birth date, biography, location, gender and signature
 * stay out of {@code users_aud}; V55 dropped the columns an older version of
 * the forum filled, so nothing remains to scrub when an account is erased.
 */
class UserRevisionPrivacyFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";
    private static final List<String> PERSONAL_COLUMNS = List.of("password_hash", "totp_secret", "email",
            "last_ip", "birth_date", "bio", "location", "gender", "signature", "last_section");

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private AccountDeletionService deletions;

    @Test
    void revisionsOfAMemberCarryNoSecretsNorPersonalFields() throws Exception {
        String member = registerNamed("historial");
        String token = login(member, PASSWORD);
        String birth = LocalDate.now().minusYears(30).toString();
        putAs("/api/members/me", token, "{\"bio\":\"Una biografía\",\"location\":\"Cáceres\","
                + "\"signature\":\"Firma\",\"birthDate\":\"" + birth + "\",\"gender\":\"FEMALE\"}")
                .andExpect(status().isOk());
        postAs("/api/auth/change-password", token, "{\"currentPassword\":\"" + PASSWORD + "\","
                + "\"newPassword\":\"OtraClaveLarga77\"}").andExpect(status().isOk());
        long id = jdbc.queryForObject("select id from users where username = ?", Long.class, member);

        List<Map<String, Object>> revisions = jdbc.queryForList("select * from users_aud where id = ?", id);
        assertThat(revisions).as("la fila tiene historia: alta, perfil y contraseña").hasSizeGreaterThanOrEqualTo(2);
        for (Map<String, Object> revision : revisions) {
            for (String column : PERSONAL_COLUMNS) {
                assertThat(revision.get(column.toUpperCase()))
                        .as("users_aud.%s en la revisión %s", column, revision.get("REV"))
                        .isNull();
            }
        }
        // What the history is for stays: the username and the revision itself.
        assertThat(revisions).extracting(r -> r.get("USERNAME")).containsOnly(member);
    }

    @Test
    void theRevisionTableNoLongerHasTheColumnsAndErasureKeepsTheTimeline() throws Exception {
        // V55 dropped the ten columns: no row, old or new, can hold the data.
        List<String> columns = jdbc.queryForList("select column_name from information_schema.columns "
                + "where lower(table_name) = 'users_aud'", String.class).stream().map(String::toLowerCase).toList();
        assertThat(columns).doesNotContainAnyElementsOf(PERSONAL_COLUMNS)
                .contains("id", "rev", "revtype", "username", "role", "banned", "deleted");

        String member = registerNamed("historiaviej");
        String token = login(member, PASSWORD);
        long id = jdbc.queryForObject("select id from users where username = ?", Long.class, member);
        postAs("/api/members/me/deletion", token, "{\"password\":\"" + PASSWORD + "\"}").andExpect(status().isOk());

        int erased = deletions.executeDueAt(Instant.now().plus(AccountDeletionService.REFLECTION).plusSeconds(1));

        assertThat(erased).isEqualTo(1);
        Integer kept = jdbc.queryForObject("select count(*) from users_aud where id = ?", Integer.class, id);
        assertThat(kept).as("la historia de quién y cuándo se conserva tras la baja").isGreaterThan(0);
    }
}
