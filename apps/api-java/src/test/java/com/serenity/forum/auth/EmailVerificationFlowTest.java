package com.serenity.forum.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.access.InviteCode;
import com.serenity.forum.access.InviteCodeRepository;
import com.serenity.forum.mail.OutboundMessage;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.support.MailRecorder;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Registration with the mail relay on (security audit S-18, ADR 0035): the
 * sign-up answers the same whether the address was free or already taken, the
 * account only opens from the link, and a sign-up that never confirms is
 * forgotten.
 */
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:serenity-verify;DB_CLOSE_DELAY=-1",
    "serenity.mail.verify-registration=true"
})
class EmailVerificationFlowTest extends BaseIntegrationTest {

    private static final Pattern TOKEN = Pattern.compile("/correo/verificar\\?token=([A-Za-z0-9_\\-.]+)");
    private static final AtomicInteger SEQ = new AtomicInteger();

    @Autowired
    private MailRecorder outbox;
    @Autowired
    private UserRepository users;
    @Autowired
    private InviteCodeRepository invites;
    @Autowired
    private EmailVerificationMaintenance maintenance;
    @Autowired
    private org.springframework.jdbc.core.JdbcTemplate jdbc;

    @BeforeEach
    void cleanOutbox() {
        outbox.refuse(false);
        outbox.clear();
    }

    @Test
    void aNewAccountOnlyOpensFromTheLinkInTheMail() throws Exception {
        String username = "verifica" + SEQ.incrementAndGet();
        String address = username + "@test.local";
        signUp(username, address)
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.emailVerificationPending").value(true))
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(jsonPath("$.user").doesNotExist());
        List<OutboundMessage> mails = outbox.sentTo(address);
        assertThat(mails).hasSize(1);
        assertThat(mails.get(0).subject()).startsWith("Activa tu cuenta en");
        String token = tokenIn(mails.get(0));

        // Right password, unopened link: no session, a reason the client can act on, and a fresh link.
        login(username, "Serenidad123", status().isForbidden())
                .andExpect(jsonPath("$.type").value("urn:serenity:problem:email-unverified"))
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.startsWith("Confirma tu dirección")));
        assertThat(outbox.sentTo(address)).hasSize(2);
        // The name is held meanwhile: nobody else can take it.
        mockMvc.perform(get("/api/auth/username-available").param("username", username))
                .andExpect(jsonPath("$.available").value(false));

        // The link opens the account and the first session at once.
        JsonNode session = jsonOf(verify(token).andExpect(status().isOk()));
        assertThat(session.path("token").asText()).isNotBlank();
        assertThat(session.path("user").path("username").asText()).isEqualTo(username);
        assertThat(session.path("emailVerificationPending").asBoolean()).isFalse();
        login(username, "Serenidad123", status().isOk());
        // The link worked once: from now on it is not a way in (S-19).
        verify(token).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.startsWith("Esa cuenta ya está activada")));
        assertThat(auditTrail.findAll()).anyMatch(entry -> entry.getActor().equals(username)
                && entry.getAction().equals("email_verified"));
    }

    @Test
    void theNoteFitsTheAccountBehindTheAddress() throws Exception {
        // A pending sign-up gets its activation link again, not a password it cannot use.
        String pending = "espera" + SEQ.incrementAndGet();
        String address = pending + "@test.local";
        signUpAndMail(pending, address);
        signUp("otra" + SEQ.incrementAndGet(), address).andExpect(status().isAccepted());
        List<OutboundMessage> mails = outbox.sentTo(address);
        assertThat(mails).hasSize(2);
        assertThat(mails.get(1).subject()).startsWith("Activa tu cuenta en");
        assertThat(tokenIn(mails.get(1))).isNotBlank();

        // A deleted account (ADR 0018) is told so, without a username that no longer answers.
        String gone = "idos" + SEQ.incrementAndGet();
        String goneAddress = gone + "@test.local";
        verify(tokenIn(signUpAndMail(gone, goneAddress))).andExpect(status().isOk());
        String admin = login("admin", "Serenidad2026");
        deleteAs("/api/admin/users/" + gone, admin).andExpect(status().is2xxSuccessful());
        outbox.clear();
        signUp("vuelve" + SEQ.incrementAndGet(), goneAddress).andExpect(status().isAccepted());
        List<OutboundMessage> note = outbox.sentTo(goneAddress);
        assertThat(note).hasSize(1);
        assertThat(note.get(0).text()).contains("cuenta ya eliminada").doesNotContain(gone)
                .doesNotContain("/correo/verificar");
    }

    @Test
    void anAddressThatAlreadyHasAnAccountGetsTheSameAnswerAndANoteInsteadOfAnAccount() throws Exception {
        String owner = "titular" + SEQ.incrementAndGet();
        String address = owner + "@test.local";
        verify(tokenIn(signUpAndMail(owner, address))).andExpect(status().isOk());
        outbox.clear();

        String intruder = "intruso" + SEQ.incrementAndGet();
        MvcResult second = signUp(intruder, address.toUpperCase())
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.emailVerificationPending").value(true))
                .andExpect(jsonPath("$.token").doesNotExist())
                .andReturn();
        MvcResult fresh = signUp("otro" + SEQ.incrementAndGet(), "otro" + SEQ.get() + "@test.local")
                .andExpect(status().isAccepted()).andReturn();
        // Byte for byte the same body: the form cannot tell the two cases apart.
        assertThat(second.getResponse().getContentAsString())
                .isEqualTo(fresh.getResponse().getContentAsString());

        assertThat(users.findByUsername(intruder)).isEmpty();
        List<OutboundMessage> note = outbox.sentTo(address);
        assertThat(note).hasSize(1);
        assertThat(note.get(0).subject()).startsWith("Ya tienes una cuenta en");
        assertThat(note.get(0).text()).contains("usuario «" + owner + "»").doesNotContain("/correo/verificar");
        assertThat(auditTrail.findAll()).noneMatch(entry -> entry.getDetail() != null
                && entry.getDetail().contains(address));
    }

    @Test
    void aRefusedMailLeavesNoAccountBehind() throws Exception {
        outbox.refuse(true);
        String username = "rechazo" + SEQ.incrementAndGet();
        signUp(username, username + "@test.local")
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.detail").value(
                        org.hamcrest.Matchers.startsWith("No hemos podido enviar el correo de confirmación")));
        assertThat(users.findByUsername(username)).isEmpty();
        outbox.refuse(false);
        signUp(username, username + "@test.local").andExpect(status().isAccepted());
    }

    @Test
    void aBrokenOrForeignTokenIsRefused() throws Exception {
        verify("no-es-un-token").andExpect(status().isBadRequest());
        // A digest confirmation token is not a verification token.
        String username = "cruce" + SEQ.incrementAndGet();
        String session = jsonOf(verify(tokenIn(signUpAndMail(username, username + "@test.local"))))
                .path("token").asText();
        outbox.clear();
        postAs("/api/digest", session, null).andExpect(status().isAccepted());
        Matcher digest = Pattern.compile("/correo/confirmar\\?token=([A-Za-z0-9_\\-.]+)")
                .matcher(outbox.sentTo(username + "@test.local").get(0).text());
        assertThat(digest.find()).isTrue();
        verify(digest.group(1)).andExpect(status().isBadRequest());
    }

    @Test
    void aSignUpThatNeverConfirmsIsForgottenAndGivesBackItsNameAndInvitation() throws Exception {
        String stale = "olvidado" + SEQ.incrementAndGet();
        signUpAndMail(stale, stale + "@test.local");
        String recent = "reciente" + SEQ.incrementAndGet();
        signUpAndMail(recent, recent + "@test.local");
        String confirmed = "firme" + SEQ.incrementAndGet();
        verify(tokenIn(signUpAndMail(confirmed, confirmed + "@test.local"))).andExpect(status().isOk());

        Instant longAgo = Instant.now().minus(EmailVerificationMaintenance.GRACE.plus(Duration.ofDays(1)));
        for (String name : List.of(stale, confirmed)) {
            // created_at is immutable through JPA: age the rows the way time would.
            jdbc.update("update users set created_at = ? where username = ?",
                    java.sql.Timestamp.from(longAgo), name);
        }
        InviteCode invite = new InviteCode("OLVIDO" + SEQ.get(), "prueba", "admin", null);
        invite.markUsed(stale);
        invites.save(invite);

        assertThat(maintenance.purgeStale(Instant.now().minus(EmailVerificationMaintenance.GRACE))).isEqualTo(1);

        assertThat(users.findByUsernameIncludingDeleted(stale)).isEmpty();
        assertThat(users.findPendingByUsername(recent)).isPresent();
        assertThat(users.findByUsername(confirmed)).isPresent();
        assertThat(invites.findByCodeIgnoreCase(invite.getCode()).orElseThrow().getUsedBy()).isNull();
        mockMvc.perform(get("/api/auth/username-available").param("username", stale))
                .andExpect(jsonPath("$.available").value(true));
        assertThat(auditTrail.findAll()).anyMatch(entry -> entry.getActor().equals(stale)
                && entry.getAction().equals("register_expired"));
    }

    @Test
    void aPendingSignUpIsNotAMemberYetAnywhereInPublic() throws Exception {
        String username = "invisible" + SEQ.incrementAndGet();
        OutboundMessage mail = signUpAndMail(username, username + "@test.local");
        long membersBefore = jsonOf(mockMvc.perform(get("/api/stats"))).get("members").asLong();

        // Directory, search by name, profile and "latest member": nothing betrays the pending account.
        mockMvc.perform(get("/api/members").param("q", username))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items").isEmpty());
        mockMvc.perform(get("/api/members").param("sort", "newest"))
                .andExpect(jsonPath("$.items[0].username").value(org.hamcrest.Matchers.not(username)));
        mockMvc.perform(get("/api/members/" + username)).andExpect(status().isNotFound());
        JsonNode stats = jsonOf(mockMvc.perform(get("/api/stats")));
        assertThat(stats.get("latestMemberUsername").asText()).isNotEqualTo(username);

        // Once the link is opened the account becomes a member like any other.
        verify(tokenIn(mail)).andExpect(status().isOk());
        mockMvc.perform(get("/api/members/" + username)).andExpect(status().isOk());
        mockMvc.perform(get("/api/members").param("q", username))
                .andExpect(jsonPath("$.items[0].username").value(username));
        JsonNode after = jsonOf(mockMvc.perform(get("/api/stats")));
        assertThat(after.get("members").asLong()).isEqualTo(membersBefore + 1);
        assertThat(after.get("latestMemberUsername").asText()).isEqualTo(username);
    }

    @Test
    void nothingCanBeAttachedToAPendingSignUp() throws Exception {
        String pending = "pendiente" + SEQ.incrementAndGet();
        signUpAndMail(pending, pending + "@test.local");
        String token = login("admin", "Serenidad2026");

        // Wall, follow, conversation, ignore and the staff tools answer as if
        // the name did not exist: a pending account is not a member yet (S-33).
        postAs("/api/members/" + pending + "/wall", token, "{\"body\":\"Bienvenida\"}")
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/members/" + pending + "/wall")).andExpect(status().isNotFound());
        postAs("/api/members/" + pending + "/follow", token, null).andExpect(status().isNotFound());
        postAs("/api/conversations", token, """
                {"title":"Hola","recipients":["%s"],"message":"¿Estás ahí?"}
                """.formatted(pending)).andExpect(status().isNotFound());
        postAs("/api/moderation/users/" + pending + "/ban", token, "{\"reason\":\"prueba\"}")
                .andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("select count(*) from profile_posts p join users u on u.id = p.owner_id "
                + "where u.username = ?", Long.class, pending)).isZero();
    }

    @Test
    void aStrayReferenceDoesNotFreezeTheWholeSweep() throws Exception {
        String blocked = "atascada" + SEQ.incrementAndGet();
        signUpAndMail(blocked, blocked + "@test.local");
        String free = "libre" + SEQ.incrementAndGet();
        signUpAndMail(free, free + "@test.local");
        Instant longAgo = Instant.now().minus(EmailVerificationMaintenance.GRACE.plus(Duration.ofDays(1)));
        for (String name : List.of(blocked, free)) {
            jdbc.update("update users set created_at = ? where username = ?",
                    java.sql.Timestamp.from(longAgo), name);
        }
        // A row the forum can no longer create (S-33) but an old database might still hold.
        Long blockedId = jdbc.queryForObject("select id from users where username = ?", Long.class, blocked);
        Long adminId = jdbc.queryForObject("select id from users where username = 'admin'", Long.class);
        jdbc.update("insert into profile_posts (owner_id, author_id, body, created_at, public_key) "
                + "values (?, ?, 'resto', current_timestamp, ?)", blockedId, adminId, "k-" + blockedId);

        assertThat(maintenance.purgeStale(Instant.now().minus(EmailVerificationMaintenance.GRACE))).isEqualTo(1);

        assertThat(users.findByUsernameIncludingDeleted(free)).isEmpty();
        assertThat(users.findPendingByUsername(blocked)).isPresent();
        jdbc.update("delete from profile_posts where owner_id = ?", blockedId);
    }

    private ResultActions signUp(String username, String email) throws Exception {
        String body = """
                {"ageConfirmed":true,"username":"%s","email":"%s","password":"Serenidad123"}
                """.formatted(username, email);
        return mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private OutboundMessage signUpAndMail(String username, String email) throws Exception {
        signUp(username, email).andExpect(status().isAccepted());
        List<OutboundMessage> mails = outbox.sentTo(email);
        return mails.get(mails.size() - 1);
    }

    private ResultActions verify(String token) throws Exception {
        return mockMvc.perform(post("/api/auth/verify-email").contentType(MediaType.APPLICATION_JSON)
                .content("{\"token\":\"%s\"}".formatted(token)));
    }

    private ResultActions login(String username, String password,
            org.springframework.test.web.servlet.ResultMatcher expected) throws Exception {
        return mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"%s\",\"password\":\"%s\"}".formatted(username, password)))
                .andExpect(expected);
    }

    private static String tokenIn(OutboundMessage mail) {
        Matcher matcher = TOKEN.matcher(mail.text());
        assertThat(matcher.find()).as("enlace de verificación en el correo").isTrue();
        return matcher.group(1);
    }
}
