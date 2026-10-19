package com.serenity.forum.security;

import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.support.MailRecorder;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Round 9 of the security review: whoever owns the mailbox learns at once
 * when the password, the second factor or the life of the account change
 * from an open session, so a phished password cannot quietly become a
 * takeover.
 */
class AccountSecurityMailTest extends BaseIntegrationTest {

    @Autowired
    private TotpService totp;
    @Autowired
    private MailRecorder outbox;

    @Test
    void everySensitiveSelfServiceChangeReachesTheMailbox() throws Exception {
        String username = registerNamed("avisada");
        String address = username + "@test.local";
        String token = login(username, "Serenidad123");
        outbox.clear();

        // Second factor on.
        String secret = jsonOf(postAs("/api/auth/2fa/setup", token, null)).path("secret").asText();
        postAs("/api/auth/2fa/enable", token, "{\"code\":\"" + code(secret) + "\"}").andExpect(status().isOk());
        assertThat(outbox.sentTo(address)).hasSize(1);
        assertThat(outbox.sentTo(address).get(0).subject()).contains("activada");

        // Second factor off again (same code window is fine: enable and disable verify independently).
        postAs("/api/auth/2fa/disable", token, "{\"code\":\"" + code(secret) + "\"}").andExpect(status().isOk());
        assertThat(outbox.sentTo(address)).hasSize(2);
        assertThat(outbox.sentTo(address).get(1).subject()).contains("desactivada");

        // Password change.
        String fresh = jsonOf(postAs("/api/auth/change-password", token,
                "{\"currentPassword\":\"Serenidad123\",\"newPassword\":\"OtraClaveLarga456\"}")
                .andExpect(status().isOk())).path("token").asText();
        assertThat(outbox.sentTo(address)).hasSize(3);
        assertThat(outbox.sentTo(address).get(2).subject()).contains("Contraseña cambiada");
        assertThat(outbox.sentTo(address).get(2).text()).contains("cambia tu contraseña ahora mismo");

        // Deletion request names the day and the way back.
        postAs("/api/members/me/deletion", fresh, "{\"password\":\"OtraClaveLarga456\"}").andExpect(status().isOk());
        assertThat(outbox.sentTo(address)).hasSize(4);
        assertThat(outbox.sentTo(address).get(3).text()).contains("Ajustes");

        // A failed attempt tells nobody: the mail is a receipt, not an oracle.
        postAs("/api/auth/change-password", fresh,
                "{\"currentPassword\":\"equivocada_999\",\"newPassword\":\"OtraClaveLarga789\"}")
                .andExpect(status().isBadRequest());
        assertThat(outbox.sentTo(address)).hasSize(4);
    }

    @Test
    void aRefusingRelayDoesNotUndoTheChange() throws Exception {
        String username = registerNamed("sinrelay");
        String token = login(username, "Serenidad123");
        outbox.refuse(true);
        try {
            postAs("/api/auth/change-password", token,
                    "{\"currentPassword\":\"Serenidad123\",\"newPassword\":\"OtraClaveLarga456\"}")
                    .andExpect(status().isOk());
        } finally {
            outbox.refuse(false);
        }
        assertThat(login(username, "OtraClaveLarga456")).isNotBlank();
    }

    private String code(String secret) {
        return totp.codeText(totp.base32DecodeForTests(secret), Instant.now().getEpochSecond() / 30L);
    }
}
