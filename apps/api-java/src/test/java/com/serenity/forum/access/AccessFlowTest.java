package com.serenity.forum.access;

import com.serenity.forum.auth.JwtService;
import com.serenity.forum.auth.StaleTokens;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.security.SecurityRejectionHandler;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The private board: invite-only registration, the whole API behind the
 * login, the brute-force guard of the login and the security audit trail.
 */
class AccessFlowTest extends BaseIntegrationTest {

    @Autowired
    private SecurityRejectionHandler rejections;
    @Autowired
    private InviteService invites;
    @Autowired
    private InviteCodeRepository inviteCodes;
    @Autowired
    private JwtService jwt;
    @Autowired
    private UserRepository users;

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
        postAs("/api/admin/invites", login(member, "Serenidad123"), "{\"note\":\"x\",\"validDays\":7}")
                .andExpect(status().isForbidden());

        var created = jsonOf(postAs("/api/admin/invites", admin, "{\"note\":\"Amiga del grupo\",\"validDays\":30}"));
        String code = created.path("code").asText();
        assertThat(code).matches("[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}");

        var listed = jsonOf(getAs("/api/admin/invites", admin));
        assertThat(listed.toString()).contains(code);

        deleteAs("/api/admin/invites/ZZZZ-ZZZZ-ZZZZ", admin).andExpect(status().isBadRequest());

        getAs("/api/admin/audit", login(member, "Serenidad123")).andExpect(status().isForbidden());
        var audit = jsonOf(getAs("/api/admin/audit?page=0&size=10", admin));
        assertThat(audit.path("items").get(0).path("action").asText()).isEqualTo("invite_created");
    }

    @Test
    @DisplayName("a code judged usable on a snapshot is judged again under lock before it burns (S-101)")
    void aSingleUseCodeCannotBeBurnedTwiceByTwoRacingSignUps() {
        InviteDto minted = invites.create("admin", "carrera", 7);
        // The first sign-up decides on its snapshot; a second one burns the code meanwhile.
        InviteCode snapshot = invites.requireUsable(minted.code());
        invites.consume(inviteCodes.findById(snapshot.getId()).orElseThrow(), "primera");

        assertThatThrownBy(() -> invites.consume(snapshot, "segunda"))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("acaba de usarse");
        InviteCode burned = inviteCodes.findById(snapshot.getId()).orElseThrow();
        assertThat(burned.getUsedBy()).isEqualTo("primera");
        assertThat(auditTrail.findAll().stream()
                .filter(entry -> "invite_used".equals(entry.getAction()) && entry.getDetail().contains(minted.code()))
                .count()).isEqualTo(1);
    }

    @Test
    @DisplayName("minting a code asks an old session to re-prove the credentials (S-103)")
    void mintingAnInviteStepsUp() throws Exception {
        ForumUser admin = users.findByUsernameIgnoreCase("admin").orElseThrow();
        String stale = StaleTokens.of(jwt, admin);
        getAs("/api/admin/invites", stale).andExpect(status().isOk());
        postAs("/api/admin/invites", stale, "{\"note\":\"x\",\"validDays\":7}")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value("urn:serenity:problem:step-up-required"));
    }

    @Test
    void delegatingPermissionsHandsOverNeitherTheSiteNorTheSecurityTrail() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String delegate = registerNamed("delegante");
        putAs("/api/admin/users/" + delegate + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"admin.permissions\",\"allowed\":true}]}")
                .andExpect(status().isOk());
        String token = login(delegate, "Serenidad123");

        // The key opens what its label says: the permissions dialog.
        getAs("/api/admin/permissions", token).andExpect(status().isOk());
        // Before S-39 the same key opened invites, site settings, the trail and its export.
        getAs("/api/admin/invites", token).andExpect(status().isForbidden());
        postAs("/api/admin/invites", token, "{\"note\":\"x\",\"validDays\":7}").andExpect(status().isForbidden());
        putAs("/api/admin/site", token, BODY_PUBLIC).andExpect(status().isForbidden());
        getAs("/api/admin/audit", token).andExpect(status().isForbidden());
        getAs("/api/admin/audit/export", token).andExpect(status().isForbidden());
        postAs("/api/admin/search/reindex", token, null).andExpect(status().isForbidden());

        // Each of those has its own key now.
        putAs("/api/admin/users/" + delegate + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"admin.site\",\"allowed\":true},"
                        + "{\"permission\":\"admin.audit\",\"allowed\":true}]}")
                .andExpect(status().isOk());
        getAs("/api/admin/invites", token).andExpect(status().isOk());
        getAs("/api/admin/audit", token).andExpect(status().isOk());
        assertThat(jsonOf(getAs("/api/auth/me", token)).path("permissions").toString())
                .contains("admin.site", "admin.audit", "admin.permissions");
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
                        .content("{\"ageConfirmed\":true,\"username\":\"sin_invitacion\",\"email\":\"si@test.local\","
                                + "\"password\":\"Serenidad123\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/auth/register").contentType("application/json")
                        .content("{\"ageConfirmed\":true,\"username\":\"sin_invitacion\",\"email\":\"si@test.local\","
                                + "\"password\":\"Serenidad123\",\"inviteCode\":\"XXXX-XXXX-XXXX\"}"))
                .andExpect(status().isBadRequest());

        var created = jsonOf(postAs("/api/admin/invites", admin, "{\"note\":\"acceso autorizado\",\"validDays\":7}"));
        String code = created.path("code").asText();
        var session = jsonOf(mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/auth/register").contentType("application/json")
                        .content("{\"ageConfirmed\":true,\"username\":\"autorizada\",\"email\":\"auto@test.local\","
                                + "\"password\":\"Serenidad123\",\"inviteCode\":\"" + code + "\"}"))
                .andExpect(status().isCreated()));
        assertThat(session.path("token").asText()).isNotBlank();

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/auth/register").contentType("application/json")
                        .content("{\"ageConfirmed\":true,\"username\":\"autorizada2\",\"email\":\"auto2@test.local\","
                                + "\"password\":\"Serenidad123\",\"inviteCode\":\"" + code + "\"}"))
                .andExpect(status().isBadRequest());

        // With a session the private board opens again.
        String member = login("autorizada", "Serenidad123");
        getAs("/api/threads/1", member).andExpect(status().isOk());
    }

    @Test
    void theTrailFiltersByActorAndByAction() throws Exception {
        String username = registerNamed("filtrada");
        postAs("/api/auth/login", null,
                "{\"identifier\":\"" + username + "\",\"password\":\"WrongSerenidad123\"}")
                .andExpect(status().isUnauthorized());
        String admin = login("admin", "Serenidad2026");
        // something the admin did, so the actor filter has two actors to tell apart
        postAs("/api/admin/invites", admin, "{\"note\":\"para el filtro\",\"validDays\":7}")
                .andExpect(status().isCreated());

        // the registration and the rejected login, nothing of anybody else
        var byActor = jsonOf(getAs("/api/admin/audit?actor=" + username, admin));
        assertThat(byActor.path("totalElements").asLong()).isEqualTo(2);
        assertThat(byActor.path("items")).extracting(entry -> entry.path("action").asText())
                .containsExactly("login_failed", "register");
        assertThat(byActor.path("items")).allSatisfy(entry ->
                assertThat(entry.path("actor").asText()).isEqualTo(username));

        var byAction = jsonOf(getAs("/api/admin/audit?action=invite_created&size=5", admin));
        assertThat(byAction.path("items")).isNotEmpty()
                .allSatisfy(entry -> assertThat(entry.path("action").asText()).isEqualTo("invite_created"));

        // both at once, and a blank filter means no filter
        var both = jsonOf(getAs("/api/admin/audit?actor=" + username + "&action=invite_created", admin));
        assertThat(both.path("totalElements").asLong()).isZero();
        var unfiltered = jsonOf(getAs("/api/admin/audit?actor=&action=", admin));
        assertThat(unfiltered.path("totalElements").asLong()).isGreaterThanOrEqualTo(2);
    }

    @Test
    void failedLoginsLeaveAnAuditTrail() throws Exception {
        String username = registerNamed("tropezon");
        postAs("/api/auth/login", null,
                "{\"identifier\":\"" + username + "\",\"password\":\"WrongSerenidad123\"}")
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

        // Carril funcional: el rastro de seguridad guarda el intento, con la
        // correlación dentro del detalle.
        boolean audited = auditTrail.findAll().stream()
                .anyMatch(entry -> entry.getDetail() != null && entry.getDetail().contains("rid=" + rid));
        assertThat(audited).as("el intento anónimo debe quedar en el rastro").isTrue();

        // Carril técnico: el incidente sale hacia el servicio de auditoría con la
        // MISMA correlación. Es lo que permite seguir una petición a través de los
        // dos sistemas, que viven en procesos distintos y no comparten base.
        techSignals.awaitCount("WARN", "security", 1);
        assertThat(techSignals.all())
                .anyMatch(signal -> rid.equals(signal.correlationId())
                        && "security".equals(signal.source()));
    }


    /**
     * A member without the moderation permission is refused, and that refusal
     * is <em>not</em> a technical incident.
     *
     * <p>Worth stating because it is easy to get backwards: a missing permission
     * is the forum working as designed, so it belongs in the audit trail, not in
     * the incident feed. Sending it there would bury real faults under routine
     * denials — the exact noise the split into two systems exists to avoid.
     */
    @Test
    void aDomainPermissionRefusalIsNotATechnicalIncident() throws Exception {
        String member = login(registerNamed("husmeador"), "Serenidad123");
        getAs("/api/admin/invites", member).andExpect(status().isForbidden());

        settleTechSignals();
        assertThat(techSignals.count("ERROR", "security"))
                .as("que a alguien le falte un permiso no es un incidente")
                .isZero();
    }

    /**
     * A member refused by the granular permission layer leaves a trace.
     *
     * <p>It did not used to. Every administration route is guarded by
     * {@code PermissionService} rather than by a role rule in the filter chain,
     * which made the thrown 403 the only place the attempt could be witnessed —
     * and it was thrown and forgotten. Probing the administration was invisible.
     *
     * <p>The window is what makes this safe to turn on: a console that renders
     * several forbidden widgets at once would otherwise write one row per widget.
     */
    @Test
    void aPermissionRefusalLeavesATraceNamingWhoAndWhat() throws Exception {
        String memberName = registerNamed("sondeador");
        String member = login(memberName, "Serenidad123");
        long before = auditTrail.findAll().stream()
                .filter(entry -> "permission_denied".equals(entry.getAction())).count();

        getAs("/api/admin/invites", member).andExpect(status().isForbidden());
        getAs("/api/admin/invites", member).andExpect(status().isForbidden());

        var denials = auditTrail.findAll().stream()
                .filter(entry -> "permission_denied".equals(entry.getAction()))
                .filter(entry -> memberName.equals(entry.getActor()))
                .toList();
        assertThat(denials).as("la negativa debe nombrar al miembro").isNotEmpty();
        assertThat(denials.getFirst().getDetail()).contains("permiso denegado:");
        // Dos peticiones, una fila: la ventana anti-ruido funciona.
        assertThat(auditTrail.findAll().stream()
                .filter(entry -> "permission_denied".equals(entry.getAction())).count())
                .as("una negativa repetida es un hecho, no dos")
                .isEqualTo(before + 1);
    }

    /**
     * The filter-chain refusal lane still records who tried and reports the
     * incident with the same correlation.
     *
     * <p>This drives the handler directly, and that is deliberate. Since the
     * technical observability left, no URL rule denies by role any more, so no
     * request reaches the access-denied handler through the chain. The lane is a
     * safety net rather than a live route — but a safety net that silently rots
     * is worse than none, because whoever adds the next role-based rule will
     * trust it. Testing the net directly keeps that trust earned.
     */
    @Test
    void theFilterChainRefusalLaneStillNamesTheActorAndCorrelates() throws Exception {
        String memberName = registerNamed("husmeador2");
        var request = new org.springframework.mock.web.MockHttpServletRequest("GET", "/api/admin/probe");
        request.setRemoteAddr("203.0.113.9");
        var response = new org.springframework.mock.web.MockHttpServletResponse();
        var previous = org.springframework.security.core.context.SecurityContextHolder.getContext();
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                        memberName, null, java.util.List.of()));
        try {
            rejections.reject(request, response, HttpServletResponse.SC_FORBIDDEN,
                    com.serenity.forum.security.SecurityRejectionHandler.FORBIDDEN,
                    new org.springframework.security.access.AccessDeniedException("prueba"));
        } finally {
            org.springframework.security.core.context.SecurityContextHolder.setContext(previous);
        }

        assertThat(response.getStatus()).isEqualTo(HttpServletResponse.SC_FORBIDDEN);

        boolean named = auditTrail.findAll().stream()
                .anyMatch(entry -> "request_forbidden".equals(entry.getAction())
                        && memberName.equals(entry.getActor())
                        && entry.getDetail() != null && entry.getDetail().contains("203.0.113.9"));
        assertThat(named).as("la negativa debe nombrar al actor y su dirección").isTrue();

        settleTechSignals();
        assertThat(techSignals.all()).anyMatch(signal -> "security".equals(signal.source())
                && "WARN".equals(signal.normalizedLevel())
                && "/api/admin/probe".equals(signal.path())
                && signal.httpStatus() == 403);
    }
}
