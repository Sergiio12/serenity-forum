package com.serenity.forum.auth;

import com.serenity.forum.mail.OutboundMessage;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.support.MailRecorder;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Moving an account to another mailbox (ADR 0046, S-81): the password proves
 * the request, the new address proves itself with the link, the old one is
 * told twice, and a link dies with the password it was issued under.
 */
class EmailChangeFlowTest extends BaseIntegrationTest {

    private static final Pattern TOKEN = Pattern.compile("/correo/cambiar\\?token=([A-Za-z0-9_\\-.]+)");

    @Autowired
    private MailRecorder outbox;

    @BeforeEach
    void cleanOutbox() {
        outbox.refuse(false);
        outbox.clear();
    }

    @Test
    void theLinkToTheNewAddressMovesTheAccountOnceAndTheOldOneHearsAboutIt() throws Exception {
        String session = register("mudanza");
        String username = jsonOf(getAs("/api/auth/me", session)).path("username").asText();
        String oldAddress = username + "@test.local";
        String newAddress = username + ".nueva@test.local";

        // The password is the proof; the address the account already has is no change.
        request(session, "Equivocada123", newAddress).andExpect(status().isBadRequest());
        request(session, "Serenidad123", oldAddress).andExpect(status().isBadRequest());
        request(session, "Serenidad123", "sin arroba").andExpect(status().isBadRequest());

        request(session, "Serenidad123", newAddress).andExpect(status().isAccepted())
                .andExpect(jsonPath("$.pending").value(true))
                .andExpect(jsonPath("$.email").value(username.charAt(0) + "***@test.local"));
        // Nothing moved yet: the session still answers with the old address.
        getAs("/api/auth/me", session).andExpect(jsonPath("$.email").value(oldAddress));
        OutboundMessage link = awaitMail(newAddress, 1).get(0);
        assertThat(link.subject()).startsWith("Confirma tu nuevo correo en");
        OutboundMessage heads = awaitMail(oldAddress, 1).get(0);
        assertThat(heads.subject()).startsWith("Cambio de correo pedido en");
        assertThat(heads.text()).contains(username.charAt(0) + "***@test.local");
        assertThat(heads.text()).doesNotContain(newAddress);

        String token = tokenIn(link);
        confirm(token).andExpect(status().isNoContent());
        getAs("/api/auth/me", session).andExpect(jsonPath("$.email").value(newAddress));
        // The receipt went to the mailbox the account left, not to the one that clicked.
        assertThat(awaitMail(oldAddress, 2).get(1).subject()).startsWith("Correo de tu cuenta cambiado en");
        assertThat(outbox.sentTo(newAddress)).hasSize(1);
        // Once: the binding named the old address.
        confirm(token).andExpect(status().isBadRequest());
        assertThat(auditTrail.findAll()).anyMatch(entry -> entry.getActor().equals(username)
                && entry.getAction().equals("email_changed") && !entry.getDetail().contains(newAddress));

        // The new address signs in; the old one is nobody.
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"%s\",\"password\":\"Serenidad123\"}".formatted(newAddress)))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"%s\",\"password\":\"Serenidad123\"}".formatted(oldAddress)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void aLinkDiesWithThePasswordAndATakenAddressAnswersLikeAFreeOne() throws Exception {
        String session = register("mudanzab");
        String username = jsonOf(getAs("/api/auth/me", session)).path("username").asText();
        String newAddress = username + ".otra@test.local";
        String neighbour = register("vecina");
        String neighbourAddress = jsonOf(getAs("/api/auth/me", neighbour)).path("email").asText();

        request(session, "Serenidad123", newAddress).andExpect(status().isAccepted());
        String token = tokenIn(awaitMail(newAddress, 1).get(0));

        // The password changes after the request: whoever asked may not be the owner any more.
        postAs("/api/auth/change-password", session,
                "{\"currentPassword\":\"Serenidad123\",\"newPassword\":\"OtraClave2026\"}").andExpect(status().isOk());
        confirm(token).andExpect(status().isBadRequest());
        getAs("/api/auth/me", login(username, "OtraClave2026"))
                .andExpect(jsonPath("$.email").value(username + "@test.local"));

        // An address another account holds: same 202, a note to its owner, no link anywhere.
        String fresh = login(username, "OtraClave2026");
        request(fresh, "OtraClave2026", neighbourAddress).andExpect(status().isAccepted())
                .andExpect(jsonPath("$.pending").value(true));
        OutboundMessage note = awaitMail(neighbourAddress, 1).get(0);
        assertThat(note.subject()).startsWith("Ya tienes una cuenta en");
        assertThat(note.text()).doesNotContain(username);
        assertThat(note.text()).doesNotContain("/correo/cambiar");
    }

    @Test
    void anAdministratorCanSendTheLinkForAMemberWhoLostTheMailbox() throws Exception {
        String session = register("rescate");
        String username = jsonOf(getAs("/api/auth/me", session)).path("username").asText();
        String oldAddress = username + "@test.local";
        String newAddress = username + ".rescatada@test.local";
        String admin = login("admin", "Serenidad2026");
        String member = register("curiosa");

        // Administrators only, never on oneself, never to a taken address.
        putAs("/api/admin/users/" + username + "/email", member,
                "{\"email\":\"%s\"}".formatted(newAddress)).andExpect(status().isForbidden());
        putAs("/api/admin/users/admin/email", admin,
                "{\"email\":\"%s\"}".formatted(newAddress)).andExpect(status().isBadRequest());
        putAs("/api/admin/users/" + username + "/email", admin,
                "{\"email\":\"%s\"}".formatted(jsonOf(getAs("/api/auth/me", member)).path("email").asText()))
                .andExpect(status().isConflict());

        putAs("/api/admin/users/" + username + "/email", admin,
                "{\"email\":\"%s\",\"reason\":\"Identidad comprobada por videollamada\"}".formatted(newAddress))
                .andExpect(status().isAccepted());
        // Nothing moved: the member confirms from the new mailbox, without a session.
        getAs("/api/auth/me", session).andExpect(jsonPath("$.email").value(oldAddress));
        OutboundMessage link = awaitMail(newAddress, 1).get(0);
        assertThat(link.subject()).startsWith("Confirma tu nuevo correo en");
        OutboundMessage heads = awaitMail(oldAddress, 1).get(0);
        assertThat(heads.text()).contains("La administración");
        assertThat(jsonOf(getAs("/api/notifications", session)).path("items").get(0).path("type").asText())
                .isEqualTo("SECURITY");
        confirm(tokenIn(link)).andExpect(status().isNoContent());
        getAs("/api/auth/me", session).andExpect(jsonPath("$.email").value(newAddress));
        assertThat(auditTrail.findAll()).anyMatch(entry -> entry.getActor().equals("admin")
                && entry.getAction().equals("email_change_requested")
                && entry.getDetail().contains("videollamada") && !entry.getDetail().contains(newAddress));
    }

    @Test
    void theHourlyBudgetStopsAFourthRequest() throws Exception {
        String session = register("insistente");
        String username = jsonOf(getAs("/api/auth/me", session)).path("username").asText();
        for (int i = 1; i <= EmailChangeService.REQUESTS_PER_ACCOUNT_PER_HOUR; i++) {
            request(session, "Serenidad123", username + i + "@test.local").andExpect(status().isAccepted());
        }
        request(session, "Serenidad123", username + "9@test.local").andExpect(status().isTooManyRequests());
    }

    private ResultActions request(String session, String password, String address) throws Exception {
        return postAs("/api/auth/change-email", session,
                "{\"currentPassword\":\"%s\",\"newEmail\":\"%s\"}".formatted(password, address));
    }

    private ResultActions confirm(String token) throws Exception {
        return mockMvc.perform(post("/api/auth/change-email/confirm").contentType(MediaType.APPLICATION_JSON)
                .content("{\"token\":\"%s\"}".formatted(token)));
    }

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
        assertThat(matcher.find()).as("enlace de cambio de correo en el correo").isTrue();
        return matcher.group(1);
    }
}
