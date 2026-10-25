package com.serenity.forum.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Second-factor coverage of the team (B-83): who holds permissions, what
 * protects each account, most exposed first; `/auth/me` tells each member
 * how many passkeys they hold.
 */
class TeamSecondFactorTest extends BaseIntegrationTest {

    private static final String ORIGIN = "http://localhost:4200";

    @Test
    void theCoverageListsEveryPermissionHolderMostExposedFirst() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String delegate = registerNamed("delegado");
        putAs("/api/admin/users/" + delegate + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.reports\",\"allowed\":true}]}").andExpect(status().isOk());
        String delegateToken = login(delegate, "Serenidad123");
        assertThat(jsonOf(getAs("/api/auth/me", delegateToken)).path("passkeyCount").asInt()).isZero();

        // The delegate registers a passkey: now phishing resistant.
        FakeAuthenticator authenticator = new FakeAuthenticator();
        JsonNode options = jsonOf(postAs("/api/auth/passkeys/options", delegateToken, "{}"));
        postAs("/api/auth/passkeys", delegateToken, authenticator.registrationBody("Móvil",
                options.path("rp").path("id").asText(), options.path("challenge").asText(), ORIGIN))
                .andExpect(status().isCreated());
        assertThat(jsonOf(getAs("/api/auth/me", delegateToken)).path("passkeyCount").asInt()).isEqualTo(1);

        JsonNode rows = jsonOf(getAs("/api/admin/users/second-factor", admin).andExpect(status().isOk()));
        List<String> order = new ArrayList<>();
        rows.forEach(row -> order.add(row.path("username").asText()));
        // Demo team (admin, EquipoSerenidad) has no factor: they come first; the delegate with a key, last.
        assertThat(order).contains("admin", "EquipoSerenidad", delegate);
        assertThat(order.indexOf("admin")).isLessThan(order.indexOf(delegate));
        assertThat(order.indexOf("EquipoSerenidad")).isLessThan(order.indexOf(delegate));
        assertThat(order.get(order.size() - 1)).isEqualTo(delegate);

        JsonNode delegateRow = null;
        for (JsonNode row : rows) {
            if (row.path("username").asText().equals(delegate)) {
                delegateRow = row;
            }
        }
        assertThat(delegateRow).isNotNull();
        assertThat(delegateRow.path("role").asText()).isEqualTo("MEMBER");
        assertThat(delegateRow.path("passkeyCount").asInt()).isEqualTo(1);
        assertThat(delegateRow.path("totpEnabled").asBoolean()).isFalse();
        assertThat(delegateRow.path("phishingResistant").asBoolean()).isTrue();
        assertThat(delegateRow.path("permissions")).hasSize(1);
        // No ordinary member appears, and no secret travels.
        rows.forEach(row -> {
            assertThat(row.path("permissions").size()).isPositive();
            assertThat(row.has("publicKey")).isFalse();
        });
    }

    @Test
    void theCoverageIsForTheSecurityTrailPermissionOnly() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String delegate = registerNamed("sinaudit");
        putAs("/api/admin/users/" + delegate + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"admin.permissions\",\"allowed\":true}]}").andExpect(status().isOk());
        String delegateToken = login(delegate, "Serenidad123");
        getAs("/api/admin/users/second-factor", delegateToken).andExpect(status().isForbidden());
        getAs("/api/admin/users/second-factor", login("nube_tinta", "Serenidad2026")).andExpect(status().isForbidden());
        // A STAFF account with its default moderation keys is listed; it does not hold admin.audit either.
        String staff = login("EquipoSerenidad", "Serenidad2026");
        getAs("/api/admin/users/second-factor", staff).andExpect(status().isForbidden());
    }
}
