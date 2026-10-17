package com.serenity.forum.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.security.TotpService;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.time.Instant;
import java.util.Locale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Properties of the sign-in that a member cannot see but an attacker can
 * measure: the rejection never says which accounts exist, an unknown
 * identifier costs the same work as a known one, and the second factor leaves
 * its trail both when it fails and when it completes.
 */
@org.springframework.test.context.TestPropertySource(properties = "serenity.security.password-cost=5")
class LoginHardeningTest extends BaseIntegrationTest {

    /** Address used where the test needs to tell one access from another. */
    private static final String DISTINCT_ADDRESS = "203.0.113.7";

    /** Steps of the TOTP clock, matching the server's 30-second window. */
    private static final long STEP_SECONDS = 30L;

    @MockitoSpyBean
    private PasswordEncoder passwordEncoder;

    @Autowired
    private TotpService totp;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AuthService authService;

    @Test
    void knownAndUnknownAccountsAreRejectedWithTheSameAnswer() throws Exception {
        String username = registerNamed("mismarespuesta");

        JsonNode known = jsonOf(postAs("/api/auth/login", null, credentials(username, "ClaveErronea123"))
                .andExpect(status().isUnauthorized()));
        JsonNode unknown = jsonOf(postAs("/api/auth/login", null,
                credentials("fantasma" + System.nanoTime() + "@inexistente.local", "ClaveErronea123"))
                .andExpect(status().isUnauthorized()));

        assertThat(unknown.path("title").asText()).isEqualTo(known.path("title").asText());
        assertThat(unknown.path("detail").asText()).isEqualTo(known.path("detail").asText());
    }

    @Test
    void unknownAccountStillPaysForAPasswordComparison() throws Exception {
        Mockito.clearInvocations(passwordEncoder);

        postAs("/api/auth/login", null,
                credentials("fantasma" + System.nanoTime() + "@inexistente.local", "ClaveErronea123"))
                .andExpect(status().isUnauthorized());

        // Without the dummy comparison the answer comes back in a tenth of the
        // time, and the response time alone lists the registered accounts.
        Mockito.verify(passwordEncoder).matches(anyString(), anyString());
    }

    @Test
    void theDecoyHashCarriesTheConfiguredCost() {
        // The decoy must cost the same as a real hash: a cheaper one would
        // give the timing difference back. Cost 5 is this class's setting
        // (the test profile uses 4; one above leaves room for the re-hash case).
        String decoy = (String) org.springframework.test.util.ReflectionTestUtils
                .getField(authService, "timingMitigationHash");
        assertThat(decoy).startsWith("$2a$05$");
        assertThat(passwordEncoder.upgradeEncoding(decoy)).isFalse();
    }

    @Test
    void aHashMadeWithALowerCostIsReplacedOnTheNextSignIn() throws Exception {
        String username = registerNamed("rehash");
        var user = userRepository.findByUsernameIgnoreCase(username).orElseThrow();
        // A hash from before the cost was raised, of the same password.
        String legacy = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder(4)
                .encode("Serenidad123");
        user.setPasswordHash(legacy);
        userRepository.save(user);
        assertThat(legacy).startsWith("$2a$04$");

        postAs("/api/auth/login", null, credentials(username, "Serenidad123")).andExpect(status().isOk());

        String stored = userRepository.findByUsernameIgnoreCase(username).orElseThrow().getPasswordHash();
        assertThat(stored).isNotEqualTo(legacy).startsWith("$2a$05$");
        assertThat(passwordEncoder.matches("Serenidad123", stored)).isTrue();
        // And a hash already at the configured cost is left alone.
        postAs("/api/auth/login", null, credentials(username, "Serenidad123")).andExpect(status().isOk());
        assertThat(userRepository.findByUsernameIgnoreCase(username).orElseThrow().getPasswordHash())
                .isEqualTo(stored);
    }

    @Test
    void aPasswordFromTheCommonListOpensTheSessionWithAnAdvice() throws Exception {
        // "Password2026": refused at registration today, but an account from
        // before the list existed may still carry it. It keeps working.
        String username = registerNamed("consejocomun");
        givePassword(username, "Password2026");

        JsonNode advised = jsonOf(postAs("/api/auth/login", null, credentials(username, "Password2026"))
                .andExpect(status().isOk()));
        assertThat(advised.path("token").asText()).isNotBlank();
        assertThat(advised.path("passwordAdvice").asText()).isEqualTo(PasswordPolicy.ADVICE_COMMON);

        // A sound password says nothing; the field is absent or null.
        JsonNode sound = jsonOf(postAs("/api/auth/login", null,
                credentials(registerNamed("consejosano"), "Serenidad123")).andExpect(status().isOk()));
        assertThat(sound.path("passwordAdvice").isMissingNode() || sound.path("passwordAdvice").isNull())
                .as("sin consejo cuando la contraseña no está en la lista")
                .isTrue();
    }

    @Test
    void aPasswordCarryingTheIdentityIsAdvisedToo() throws Exception {
        String username = registerNamed("consejonombre");
        givePassword(username, username + "Clave99");

        JsonNode advised = jsonOf(postAs("/api/auth/login", null, credentials(username, username + "Clave99"))
                .andExpect(status().isOk()));
        assertThat(advised.path("passwordAdvice").asText()).isEqualTo(PasswordPolicy.ADVICE_IDENTITY);
    }

    @Test
    void theAdviceTravelsWithTheSecondFactorChallenge() throws Exception {
        String username = registerNamed("consejofactor");
        String secret = enableSecondFactor(username);
        givePassword(username, "Password2026");

        JsonNode step = jsonOf(postAs("/api/auth/login", null, credentials(username, "Password2026")));
        assertThat(step.path("totpRequired").asBoolean()).isTrue();
        // The challenge itself carries no advice: nothing about the password
        // leaves the server before the second factor is verified.
        assertThat(step.path("passwordAdvice").isMissingNode() || step.path("passwordAdvice").isNull()).isTrue();

        JsonNode session = jsonOf(postAs("/api/auth/login/verify", null,
                verification(step.path("challengeToken").asText(), currentCode(secret)))
                .andExpect(status().isOk()));
        assertThat(session.path("passwordAdvice").asText()).isEqualTo(PasswordPolicy.ADVICE_COMMON);
    }

    /** Stores a hash straight into the account, bypassing the policy the API applies. */
    private void givePassword(String username, String password) {
        var user = userRepository.findByUsernameIgnoreCase(username).orElseThrow();
        user.setPasswordHash(passwordEncoder.encode(password));
        userRepository.save(user);
    }

    @Test
    void rejectedSecondFactorReachesTheSecurityTrail() throws Exception {
        String username = registerNamed("factorfallido");
        String secret = enableSecondFactor(username);
        String challengeToken = challengeOf(username);

        postAs("/api/auth/login/verify", null, verification(challengeToken, codeFarFromNow(secret)))
                .andExpect(status().isUnauthorized());

        String admin = login("admin", "Serenidad2026");
        boolean recorded = false;
        for (JsonNode entry : jsonOf(getAs("/api/admin/audit?page=0&size=50", admin)).path("items")) {
            recorded = recorded || ("login_failed".equals(entry.path("action").asText())
                    && username.equals(entry.path("actor").asText())
                    && entry.path("detail").asText().contains("Segundo factor"));
        }
        assertThat(recorded)
                .as("el intento fallido de segundo factor queda en la pista de seguridad")
                .isTrue();
    }

    @Test
    void completedSecondFactorRecordsTheAddressOfTheAccess() throws Exception {
        String username = registerNamed("factorcompleto");
        String secret = enableSecondFactor(username);
        String challengeToken = challengeOf(username);

        mockMvc.perform(post("/api/auth/login/verify").with(remoteAddress(DISTINCT_ADDRESS))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(verification(challengeToken, currentCode(secret))))
                .andExpect(status().isOk());

        // The challenge step no longer stamps an access that did not happen,
        // and the completed one records where the member signed in from.
        assertThat(userRepository.findByUsername(username).orElseThrow().getLastIp())
                .isEqualTo(DISTINCT_ADDRESS);
    }

    @Test
    void theSameSecondFactorCodeDoesNotOpenTheDoorTwice() throws Exception {
        String username = registerNamed("reenvio");
        String secret = enableSecondFactor(username);
        String code = currentCode(secret);

        postAs("/api/auth/login/verify", null, verification(challengeOf(username), code))
                .andExpect(status().isOk());

        // A fresh challenge and the very same code: the step is already spent,
        // so a code relayed by somebody else stops working after its first use.
        postAs("/api/auth/login/verify", null, verification(challengeOf(username), code))
                .andExpect(status().isUnauthorized());
    }

    /** Enables TOTP for a fresh member and returns the secret in use. */
    private String enableSecondFactor(String username) throws Exception {
        String token = login(username, "Serenidad123");
        String secret = jsonOf(postAs("/api/auth/2fa/setup", token, null)).path("secret").asText();
        postAs("/api/auth/2fa/enable", token, "{\"code\":\"" + currentCode(secret) + "\"}")
                .andExpect(status().isOk());
        return secret;
    }

    /** First login step of a TOTP account: the challenge, not the session. */
    private String challengeOf(String username) throws Exception {
        JsonNode answer = jsonOf(postAs("/api/auth/login", null, credentials(username, "Serenidad123")));
        assertThat(answer.path("totpRequired").asBoolean()).isTrue();
        return answer.path("challengeToken").asText();
    }

    private static String credentials(String identifier, String password) {
        return "{\"identifier\":\"" + identifier + "\",\"password\":\"" + password + "\"}";
    }

    private static String verification(String challengeToken, String code) {
        return "{\"challengeToken\":\"" + challengeToken + "\",\"code\":\"" + code + "\"}";
    }

    /** The code of the current step, as an authenticator app would show it. */
    private String currentCode(String secret) {
        return totp.codeText(base32(secret), Instant.now().getEpochSecond() / STEP_SECONDS);
    }

    /** A code of a step far away: never inside the drift window the server accepts. */
    private String codeFarFromNow(String secret) {
        return totp.codeText(base32(secret), Instant.now().getEpochSecond() / STEP_SECONDS + 500L);
    }

    /**
     * Base32 (RFC 4648) decoding written here on purpose: the test builds the
     * key without borrowing the server's decoder, so a mistake on either side
     * shows up as a failure instead of cancelling out.
     */
    private static byte[] base32(String secret) {
        String alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        String clean = secret.trim().toUpperCase(Locale.ROOT).replace("=", "");
        byte[] decoded = new byte[clean.length() * 5 / 8];
        int buffer = 0;
        int bitsLeft = 0;
        int index = 0;
        for (char character : clean.toCharArray()) {
            int digit = alphabet.indexOf(character);
            if (digit < 0) {
                continue;
            }
            buffer = (buffer << 5) | digit;
            bitsLeft += 5;
            if (bitsLeft >= 8) {
                decoded[index] = (byte) ((buffer >> (bitsLeft - 8)) & 0xFF);
                index++;
                bitsLeft -= 8;
            }
        }
        return decoded;
    }

    private static RequestPostProcessor remoteAddress(String address) {
        return request -> {
            request.setRemoteAddr(address);
            return request;
        };
    }
}
