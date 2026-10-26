package com.serenity.forum.auth;

import com.serenity.forum.mail.MailTokenService;
import com.serenity.forum.mail.OutboundMessage;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.support.MailRecorder;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Duration;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * "I forgot my password" end to end (ADR 0036): the request answers the same
 * for everybody, the link works once and only while the password it was
 * issued for is still the password, and the change signs every device out.
 */
class PasswordResetFlowTest extends BaseIntegrationTest {

    private static final Pattern TOKEN = Pattern.compile("/correo/contrasena\\?token=([A-Za-z0-9_\\-.]+)");

    @Autowired
    private MailRecorder outbox;
    @Autowired
    private MailTokenService tokens;

    @BeforeEach
    void cleanOutbox() {
        outbox.refuse(false);
        outbox.clear();
    }

    @Test
    void theLinkChangesThePasswordOnceAndSignsEveryDeviceOut() throws Exception {
        String session = register("olvido");
        String username = jsonOf(getAs("/api/auth/me", session)).path("username").asText();
        String address = username + "@test.local";

        // By address or by username; the answer never says which one existed.
        MvcResult byAddress = request(address).andExpect(status().isAccepted()).andReturn();
        MvcResult nobody = request("nadie_" + username + "@test.local").andExpect(status().isAccepted()).andReturn();
        assertThat(byAddress.getResponse().getContentAsString()).isEqualTo(nobody.getResponse().getContentAsString());
        OutboundMessage mail = awaitMail(address, 1).get(0);
        assertThat(mail.subject()).startsWith("Restablece tu contraseña en");
        assertThat(mail.text()).contains("solo sirve una vez");
        String token = tokenIn(mail);

        // The policy still applies: the new password cannot be the username or a common one.
        confirm(token, username + "ABC123def").andExpect(status().isBadRequest());
        confirm(token, "NuevaClave2026").andExpect(status().isNoContent());

        // The receipt (S-75): a second message says the password was reset.
        assertThat(awaitMail(address, 2).get(1).subject()).startsWith("Contraseña restablecida en");

        // Old sessions are dead, the old password is gone, the new one works.
        getAs("/api/auth/me", session).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"%s\",\"password\":\"Serenidad123\"}".formatted(username)))
                .andExpect(status().isUnauthorized());
        assertThat(login(username, "NuevaClave2026")).isNotBlank();

        // The link was bound to the password it replaced: it does not work again.
        confirm(token, "OtraClave2026").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("ya se usó")));
        assertThat(auditTrail.findAll()).anyMatch(entry -> entry.getActor().equals(username)
                && entry.getAction().equals("password_reset"));
    }

    @Test
    void aLinkDiesWhenThePasswordChangesAnyOtherWay() throws Exception {
        String session = register("cambio");
        String username = jsonOf(getAs("/api/auth/me", session)).path("username").asText();
        request(username).andExpect(status().isAccepted());
        String token = tokenIn(awaitMail(username + "@test.local", 1).get(0));

        postAs("/api/auth/change-password", session,
                "{\"currentPassword\":\"Serenidad123\",\"newPassword\":\"OtroRumbo2026\"}")
                .andExpect(status().is2xxSuccessful());

        confirm(token, "YaNoVale2026").andExpect(status().isBadRequest());
        assertThat(login(username, "OtroRumbo2026")).isNotBlank();
    }

    @Test
    void aForgedOrForeignTokenIsRefusedAndTheAccountBudgetHolds() throws Exception {
        String session = register("ajeno");
        String username = jsonOf(getAs("/api/auth/me", session)).path("username").asText();
        confirm("no.token", "LoQueSea2026").andExpect(status().isBadRequest());
        // A verification token names the account but is not bound to its password.
        String foreign = tokens.issue(MailTokenService.Purpose.VERIFY_EMAIL, username, Duration.ofHours(1));
        confirm(foreign, "LoQueSea2026").andExpect(status().isBadRequest());
        // A reset token without binding (never issued by the service) is not enough either.
        String unbound = tokens.issue(MailTokenService.Purpose.RESET_PASSWORD, username, Duration.ofHours(1));
        confirm(unbound, "LoQueSea2026").andExpect(status().isBadRequest());

        // Three mails an hour per account, whoever asks; the answer stays 202.
        for (int i = 0; i < 5; i++) {
            request(username).andExpect(status().isAccepted());
        }
        assertThat(awaitMail(username + "@test.local", 3)).hasSize(3);
        Thread.sleep(50);
        assertThat(outbox.sentTo(username + "@test.local")).hasSize(3);
    }

    private ResultActions request(String identifier) throws Exception {
        return mockMvc.perform(post("/api/auth/password-reset").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"%s\"}".formatted(identifier)));
    }

    private ResultActions confirm(String token, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/password-reset/confirm").contentType(MediaType.APPLICATION_JSON)
                .content("{\"token\":\"%s\",\"password\":\"%s\"}".formatted(token, password)));
    }

    /** The mail goes out on a background thread: wait for it, briefly. */
    private List<OutboundMessage> awaitMail(String address, int count) throws InterruptedException {
        for (int i = 0; i < 200; i++) {
            List<OutboundMessage> sent = outbox.sentTo(address);
            if (sent.size() >= count) {
                return sent;
            }
            Thread.sleep(10);
        }
        return outbox.sentTo(address);
    }

    private static String tokenIn(OutboundMessage mail) {
        Matcher matcher = TOKEN.matcher(mail.text());
        assertThat(matcher.find()).as("enlace de restablecimiento en el correo").isTrue();
        return matcher.group(1);
    }
}
