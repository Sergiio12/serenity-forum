package com.serenity.forum.access;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The private board: invite-only registration, the whole API behind the
 * login, the brute-force guard of the login and the security audit trail.
 */
class AccessFlowTest extends BaseIntegrationTest {

    private static final String BODY_PUBLIC = "{\"siteName\":\"Serenity\","
            + "\"tagline\":\"Foro comunitario de salud mental\","
            + "\"registrationOpen\":true,\"rulesText\":\"\",\"accessMode\":\"PUBLIC\"}";

    @AfterEach
    void restorePublicMode() throws Exception {
        putAs("/api/admin/site", login("admin", "Serenidad2026"), BODY_PUBLIC).andExpect(status().isOk());
    }

    private String setPrivateMode(String adminToken) throws Exception {
        String body = "{\"siteName\":\"Serenity\",\"tagline\":\"Foro comunitario de salud mental\","
                + "\"registrationOpen\":true,\"rulesText\":\"\",\"accessMode\":\"PRIVATE\"}";
        return jsonOf(putAs("/api/admin/site", adminToken, body)).path("accessMode").asText();
    }

    @Test
    void onlyAdminsManageInvitesAndCodesBurnOnFirstUse() throws Exception {
        String admin = login("admin", "Serenidad2026");

        String member = registerNamed("curioso");
        postAs("/api/admin/invites", login(member, "Password123"), "{\"note\":\"x\",\"validDays\":7}")
                .andExpect(status().isForbidden());

        var created = jsonOf(postAs("/api/admin/invites", admin, "{\"note\":\"Amiga del grupo\",\"validDays\":30}"));
        String code = created.path("code").asText();
        assertThat(code).matches("[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}");

        var listed = jsonOf(getAs("/api/admin/invites", admin));
        assertThat(listed.toString()).contains(code);

        deleteAs("/api/admin/invites/ZZZZ-ZZZZ-ZZZZ", admin).andExpect(status().isBadRequest());

        getAs("/api/admin/audit", login(member, "Password123")).andExpect(status().isForbidden());
        var audit = jsonOf(getAs("/api/admin/audit?page=0&size=10", admin));
        assertThat(audit.path("items").get(0).path("action").asText()).isEqualTo("invite_created");
    }

    @Test
    void privateModeLocksTheBoardAndDemandsInvites() throws Exception {
        String admin = login("admin", "Serenidad2026");
        assertThat(setPrivateMode(admin)).isEqualTo("PRIVATE");

        // The bootstrap stays open, everything else demands a session.
        getAs("/api/site", null).andExpect(status().isOk());
        getAs("/api/auth/username-available?username=libre123", null).andExpect(status().isOk());
        getAs("/api/threads/1", null).andExpect(status().isUnauthorized());
        getAs("/api/members", null).andExpect(status().isUnauthorized());

        // Registration without an invite is rejected; with a live one it works and burns the code.
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/auth/register").contentType("application/json")
                        .content("{\"username\":\"sin_invitacion\",\"email\":\"si@test.local\","
                                + "\"password\":\"Password123\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/auth/register").contentType("application/json")
                        .content("{\"username\":\"sin_invitacion\",\"email\":\"si@test.local\","
                                + "\"password\":\"Password123\",\"inviteCode\":\"XXXX-XXXX-XXXX\"}"))
                .andExpect(status().isBadRequest());

        var created = jsonOf(postAs("/api/admin/invites", admin, "{\"note\":\"acceso autorizado\",\"validDays\":7}"));
        String code = created.path("code").asText();
        var session = jsonOf(mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/auth/register").contentType("application/json")
                        .content("{\"username\":\"autorizada\",\"email\":\"auto@test.local\","
                                + "\"password\":\"Password123\",\"inviteCode\":\"" + code + "\"}"))
                .andExpect(status().isCreated()));
        assertThat(session.path("token").asText()).isNotBlank();

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/auth/register").contentType("application/json")
                        .content("{\"username\":\"autorizada2\",\"email\":\"auto2@test.local\","
                                + "\"password\":\"Password123\",\"inviteCode\":\"" + code + "\"}"))
                .andExpect(status().isBadRequest());

        // With a session the private board opens again.
        String member = login("autorizada", "Password123");
        getAs("/api/threads/1", member).andExpect(status().isOk());
    }

    @Test
    void failedLoginsLeaveAnAuditTrail() throws Exception {
        String username = registerNamed("tropezon");
        postAs("/api/auth/login", null,
                "{\"identifier\":\"" + username + "\",\"password\":\"WrongPassword123\"}")
                .andExpect(status().isUnauthorized());

        String admin = login("admin", "Serenidad2026");
        var audit = jsonOf(getAs("/api/admin/audit?page=0&size=30", admin));
        boolean hasFailedLogin = false;
        for (var entry : audit.path("items")) {
            if ("login_failed".equals(entry.path("action").asText())) {
                hasFailedLogin = true;
            }
        }
        assertThat(hasFailedLogin).isTrue();
    }

    @Test
    void guestActionsLandInTheSecurityTrailWithTheirAddress() throws Exception {
        postAs("/api/auth/2fa/setup", null, null).andExpect(status().isUnauthorized());

        String admin = login("admin", "Serenidad2026");
        var audit = jsonOf(getAs("/api/admin/audit?page=0&size=30", admin));
        boolean anonymousAttempt = false;
        for (var entry : audit.path("items")) {
            if ("request_unauthenticated".equals(entry.path("action").asText())
                    && "anónimo".equals(entry.path("actor").asText())
                    && entry.path("detail").asText().contains("ip=")
                    && entry.path("detail").asText().contains("/api/auth/2fa/setup")) {
                anonymousAttempt = true;
            }
        }
        assertThat(anonymousAttempt).isTrue();
    }

    @Test
    void oneRejectedGuestRequestLeavesEntriesInEveryLaneCorrelated() throws Exception {
        var result = postAs("/api/auth/2fa/setup", null, null)
                .andExpect(status().isUnauthorized()).andReturn();
        String rid = result.getResponse().getHeader("X-Request-Id");
        assertThat(rid).isNotBlank();

        String admin = login("admin", "Serenidad2026");
        var events = jsonOf(getAs("/api/system/events?correlation=" + rid + "&size=20", admin));
        var channels = new java.util.HashSet<String>();
        int count = 0;
        for (var entry : events.path("items")) {
            if (rid.equals(entry.path("correlationId").asText())) {
                channels.add(entry.path("channel").asText());
                count++;
            }
        }
        // El intento auditable (canal audit) y el incidente del system log
        // (canal system) comparten la misma correlación de la petición.
        assertThat(count).isGreaterThanOrEqualTo(2);
        assertThat(channels).contains("audit", "system");
    }


    @Test
    void deniedAuthenticatedRequestNamesTheActorWithTheSameCorrelation() throws Exception {
        String memberName = registerNamed("husmeador");
        String member = login(memberName, "Password123");
        var result = getAs("/api/system/events?size=1", member)
                .andExpect(status().isForbidden()).andReturn();
        String rid = result.getResponse().getHeader("X-Request-Id");
        assertThat(rid).isNotBlank();

        String admin = login("admin", "Serenidad2026");
        var events = jsonOf(getAs("/api/system/events?correlation=" + rid + "&size=20", admin));
        boolean auditNamesTheMember = false;
        boolean systemLane = false;
        for (var entry : events.path("items")) {
            if (!rid.equals(entry.path("correlationId").asText())) {
                continue;
            }
            if ("audit".equals(entry.path("channel").asText())
                    && "request_forbidden".equals(entry.path("action").asText())
                    && memberName.equals(entry.path("actor").asText())
                    && entry.path("detail").asText().contains("ip=")) {
                auditNamesTheMember = true;
            }
            if (entry.path("channel").asText().startsWith("system")) {
                systemLane = true;
            }
        }
        // El 403 deja dos carriles correlados: el intento con actor en audit
        // y el incidente «Permiso insuficiente» en la fuente security.
        assertThat(auditNamesTheMember).isTrue();
        assertThat(systemLane).isTrue();
    }
}
