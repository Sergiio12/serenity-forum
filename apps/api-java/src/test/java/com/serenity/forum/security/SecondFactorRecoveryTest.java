package com.serenity.forum.security;

import com.serenity.forum.notification.NotificationRepository;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.support.MailRecorder;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * ADR 0037: a member locked out of the authenticator gets back in through an
 * administrator, and the reset leaves every trace a wrongful one would need.
 */
class SecondFactorRecoveryTest extends BaseIntegrationTest {

    @Autowired
    private TotpService totp;
    @Autowired
    private UserRepository users;
    @Autowired
    private NotificationRepository notifications;
    @Autowired
    private MailRecorder outbox;

    @Test
    void anAdministratorClearsTheFactorAndTheOwnerLearnsItEveryWay() throws Exception {
        String username = registerNamed("sincodigo");
        String session = enableSecondFactor(username);
        outbox.clear();
        String admin = login("admin", "Serenidad2026");

        deleteAs("/api/admin/users/" + username + "/second-factor", admin).andExpect(status().isNoContent());

        var user = users.findByUsernameIgnoreCase(username).orElseThrow();
        assertThat(user.isTotpEnabled()).isFalse();
        assertThat(user.getTotpSecret()).isNull();
        // The session that existed before the reset is gone with it.
        getAs("/api/auth/me", session).andExpect(status().isUnauthorized());
        // The password alone opens the door now, no challenge in between.
        var answer = jsonOf(postAs("/api/auth/login", null,
                "{\"identifier\":\"" + username + "\",\"password\":\"Serenidad123\"}"));
        assertThat(answer.path("totpRequired").asBoolean()).isFalse();
        assertThat(answer.path("token").asText()).isNotBlank();

        assertThat(notifications.pageFor(username, PageRequest.of(0, 10)).getContent())
                .as("la campana avisa a la persona")
                .anyMatch(entry -> entry.getType().name().equals("SECURITY"));
        assertThat(outbox.sentTo(username + "@test.local")).as("y el correo también").hasSize(1);
        assertThat(auditTrail.findAll()).as("y la auditoría nombra al administrador")
                .anyMatch(entry -> "totp_reset".equals(entry.getAction()) && "admin".equals(entry.getActor())
                        && entry.getDetail().contains(username));
        // A second reset has nothing to clear: the console gets a 400, not a silent 204.
        deleteAs("/api/admin/users/" + username + "/second-factor", admin).andExpect(status().isBadRequest());
    }

    @Test
    void onlyAdministratorsAndNeverOnThemselves() throws Exception {
        String username = registerNamed("blindado");
        enableSecondFactor(username);

        deleteAs("/api/admin/users/" + username + "/second-factor", login("EquipoSerenidad", "Serenidad2026"))
                .andExpect(status().isForbidden());
        deleteAs("/api/admin/users/" + username + "/second-factor", signInWithCode(username))
                .andExpect(status().isForbidden());
        deleteAs("/api/admin/users/admin/second-factor", login("admin", "Serenidad2026"))
                .andExpect(status().isBadRequest());
        assertThat(users.findByUsernameIgnoreCase(username).orElseThrow().isTotpEnabled()).isTrue();
    }

    /** Enables TOTP for a fresh member and returns the session that did it. */
    private String enableSecondFactor(String username) throws Exception {
        String token = login(username, "Serenidad123");
        String secret = jsonOf(postAs("/api/auth/2fa/setup", token, null)).path("secret").asText();
        String code = totp.codeText(totp.base32DecodeForTests(secret), Instant.now().getEpochSecond() / 30L);
        postAs("/api/auth/2fa/enable", token, "{\"code\":\"" + code + "\"}").andExpect(status().isOk());
        return token;
    }

    /** Sign-in of a TOTP account: challenge first, then the current code. */
    private String signInWithCode(String username) throws Exception {
        var user = users.findByUsernameIgnoreCase(username).orElseThrow();
        var step = jsonOf(postAs("/api/auth/login", null,
                "{\"identifier\":\"" + username + "\",\"password\":\"Serenidad123\"}"));
        String code = totp.codeText(totp.base32DecodeForTests(user.getTotpSecret()),
                Instant.now().getEpochSecond() / 30L);
        return jsonOf(postAs("/api/auth/login/verify", null, "{\"challengeToken\":\""
                + step.path("challengeToken").asText() + "\",\"code\":\"" + code + "\"}")).path("token").asText();
    }
}
