package com.serenity.forum.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * What the compact member card is allowed to publish.
 *
 * <p>The card is the most travelled payload of the API: the public member list
 * and the search —both open without an account—, the author chip under every
 * message, the participants of a conversation, the followers of a profile. It
 * carried {@code banned} and {@code mutedUntil} for every caller, so anybody
 * could enumerate who was suspended or silenced, and until when, which is
 * moderation data about members of a support community. The two fields are now
 * filled for the member the card belongs to and for the staff; the staff console
 * reads sanctions from its own permission-gated dossier, never from a card.</p>
 */
class MemberCardPrivacyTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void aSilenceIsNotPublishedToTheWholeForum() throws Exception {
        String silenced = registerNamed("silenciada");
        String neighbour = registerNamed("vecina");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + silenced + "/mute", staff,
                "{\"hours\":12,\"reason\":\"tono en la conversación\"}")
                .andExpect(status().isNoContent());

        // The profile and the search are open without an account; the sanction is not.
        assertThat(mutedUntil(anonymousCard(silenced))).isNull();
        assertThat(mutedUntil(searchedCard(silenced))).isNull();

        // Another member reads the same clean card.
        assertThat(mutedUntil(cardFor(silenced, login(neighbour, "Serenidad123")))).isNull();

        // The staff still reads the truth, and so does the member it belongs to.
        assertThat(mutedUntil(cardFor(silenced, staff))).isNotNull();
        assertThat(mutedUntil(cardFor(silenced, login(silenced, "Serenidad123")))).isNotNull();
    }

    @Test
    void aSuspensionIsNotPublishedEither() throws Exception {
        String suspended = registerNamed("suspendida");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + suspended + "/ban", staff,
                "{\"reason\":\"acoso a otra miembro\"}")
                .andExpect(status().isOk());

        assertThat(anonymousCard(suspended).path("banned").asBoolean()).isFalse();
        assertThat(cardFor(suspended, staff).path("banned").asBoolean()).isTrue();
        // A suspension closes writes, not the eyes: the member reads their own state.
        assertThat(cardFor(suspended, login(suspended, "Serenidad123")).path("banned").asBoolean()).isTrue();
    }

    @Test
    void liftingTheSilenceLeavesNothingToHide() throws Exception {
        String member = registerNamed("callada");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + member + "/mute", staff,
                "{\"hours\":6,\"reason\":\"descanso\"}")
                .andExpect(status().isNoContent());
        assertThat(mutedUntil(cardFor(member, staff))).isNotNull();

        postAs("/api/moderation/users/" + member + "/unmute", staff, "{}")
                .andExpect(status().isNoContent());
        assertThat(mutedUntil(cardFor(member, staff))).isNull();
        assertThat(mutedUntil(anonymousCard(member))).isNull();
    }

    @Test
    void warningPointsAreReadByTheMemberAndTheStaffOnly() throws Exception {
        String warned = registerNamed("avisada");
        String neighbour = registerNamed("curiosa");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + warned + "/warn", staff,
                "{\"reason\":\"tono en un hilo\",\"points\":3}")
                .andExpect(status().isOk());

        // The tally is moderation data: neither the anonymous reader nor a
        // neighbour learns that this member carries warnings.
        assertThat(anonymousProfile(warned).path("warningPoints").isNull()).isTrue();
        assertThat(profileFor(warned, login(neighbour, "Serenidad123")).path("warningPoints").isNull()).isTrue();

        // The member reads their own tally, and so does the staff.
        assertThat(profileFor(warned, login(warned, "Serenidad123")).path("warningPoints").asLong()).isEqualTo(3);
        assertThat(profileFor(warned, staff).path("warningPoints").asLong()).isEqualTo(3);
        // A member without warnings reads a zero, not a hole.
        assertThat(profileFor(neighbour, staff).path("warningPoints").asLong()).isZero();
    }

    @Test
    void theSectionBeingViewedHidesWithThePresence() throws Exception {
        String reserved = registerNamed("reservada");
        String token = login(reserved, "Serenidad123");

        postAs("/api/presence/ping", token, "{\"section\":\"Leyendo Desahogo\"}")
                .andExpect(status().isNoContent());
        assertThat(anonymousProfile(reserved).path("lastSection").asText()).isEqualTo("Leyendo Desahogo");

        putAs("/api/members/me/settings", token, "{\"showOnline\":false}").andExpect(status().isOk());

        // The card already hid `online` and `lastSeenAt`; "viewing …" leaked the
        // very thing the member asked to keep private.
        JsonNode hidden = anonymousProfile(reserved);
        assertThat(hidden.path("member").path("lastSeenAt").isNull()).isTrue();
        assertThat(hidden.path("lastSection").isNull()).isTrue();
    }

    /** The whole profile payload, read without an account. */
    @Test
    void theProfileSignatureFollowsTheSameRuleAsTheMessages() throws Exception {
        String writer = registerNamed("firmante");
        String writerToken = login(writer, "Serenidad123");
        String neighbour = login(registerNamed("lectora"), "Serenidad123");
        putAs("/api/members/me", writerToken,
                "{\"bio\":\"Hola.\",\"location\":null,\"signature\":\"Un paso cada vez.\",\"birthDate\":null}")
                .andExpect(status().isOk());

        // The signature already travels under every message the member
        // writes: the profile shows the same text to the same people…
        JsonNode seen = profileFor(writer, neighbour);
        assertThat(seen.path("signature").asText()).isEqualTo("Un paso cada vez.");
        assertThat(seen.path("threadCount").asLong()).isZero();
        // …and nothing the card never carried: the profile of somebody else
        // has no address, no birth date and no last IP (S-73).
        assertThat(seen.has("email")).isFalse();
        assertThat(seen.has("lastIp")).isFalse();
        assertThat(seen.path("birthDate").isNull()).isTrue();

        // Switching the signature off hides it in both places at once.
        putAs("/api/members/me/settings", writerToken, "{\"signatureEnabled\":false}").andExpect(status().isOk());
        assertThat(profileFor(writer, neighbour).path("signature").isNull()).isTrue();
        assertThat(anonymousProfile(writer).path("signature").isNull()).isTrue();
    }

    private JsonNode anonymousProfile(String username) throws Exception {
        return jsonOf(mockMvc.perform(get("/api/members/" + username)));
    }

    /** The whole profile payload, read by somebody signed in. */
    private JsonNode profileFor(String username, String token) throws Exception {
        return jsonOf(getAs("/api/members/" + username, token));
    }

    /** The card of a public profile, read without an account. */
    private JsonNode anonymousCard(String username) throws Exception {
        return jsonOf(mockMvc.perform(get("/api/members/" + username))).path("member");
    }

    /** The same card, read by somebody signed in. */
    private JsonNode cardFor(String username, String token) throws Exception {
        return jsonOf(getAs("/api/members/" + username, token)).path("member");
    }

    /** The card the public search returns for a username. */
    private JsonNode searchedCard(String username) throws Exception {
        return jsonOf(mockMvc.perform(get("/api/search").param("q", username)))
                .path("members").path("items").path(0);
    }

    /** The end of the silence of a card, or null when the card does not tell. */
    private static String mutedUntil(JsonNode card) {
        JsonNode value = card.path("mutedUntil");
        return value.isNull() || value.isMissingNode() ? null : value.asText();
    }

    private String demoToken(String username) throws Exception {
        return login(username, DEMO_PASSWORD);
    }
}
