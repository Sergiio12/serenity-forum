package com.serenity.forum.notification;

import com.serenity.forum.security.PostingRateGuard;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The authenticated Web Push lifecycle: one endpoint belongs to one member,
 * can be rotated, revoked and queried without revealing another account's
 * devices. No provider is contacted by these tests; delivery is covered by
 * the protocol unit tests and is deliberately asynchronous after commit.
 */
@TestPropertySource(properties = {
        "serenity.push.enabled=true",
        "serenity.push.public-key=BAQ7RMSewWWkBBs067cDmIIpT8uhnkx0qMuHpvpSV96pkChps3hO3b3U2YZTUfk-"
                + "0BDzhW2dOXvKv1lVhaPO22U",
        "serenity.push.private-key=g_wsLaTKRGDRDY-DSpGlLvrcuomCLzQ2Ng_9-SyOH3E",
        "serenity.push.subject=mailto:test@example.invalid",
        "serenity.push.ttl-seconds=60"
})
class WebPushFlowTest extends BaseIntegrationTest {

    @Autowired
    private PushSubscriptionRepository repository;

    @Autowired
    private NotificationMaintenance maintenance;

    @Autowired
    private JdbcTemplate jdbc;

    private static final String P256DH = encoded(new byte[] {
            4, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
            25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47,
            48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64
    });
    private static final String AUTH = encoded(new byte[] {
            65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80
    });

    @Test
    void registersAndRevokesOnlyTheCurrentMembersEndpoint() throws Exception {
        String member = registerNamed("pushmember");
        String token = login(member, "Serenidad123");
        String outsider = registerNamed("pushoutsider");
        String outsiderToken = login(outsider, "Serenidad123");
        String endpoint = endpoint();

        getAs("/api/notifications/push/config", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.publicKey").value(
                        "BAQ7RMSewWWkBBs067cDmIIpT8uhnkx0qMuHpvpSV96pkChps3hO3b3U2YZTUfk-"
                                + "0BDzhW2dOXvKv1lVhaPO22U"))
                .andExpect(jsonPath("$.subscribed").value(false));

        putAs("/api/notifications/push/subscription", token, subscriptionJson(endpoint, P256DH, AUTH))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.subscribed").value(true));
        postAs("/api/notifications/push/subscription/status", token,
                "{\"endpoint\":\"" + endpoint + "\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.subscribed").value(true));

        // The endpoint exists, but its ownership is not disclosed to another account.
        postAs("/api/notifications/push/subscription/status", outsiderToken,
                "{\"endpoint\":\"" + endpoint + "\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.subscribed").value(false));

        mockMvc.perform(delete("/api/notifications/push/subscription")
                        .param("endpoint", endpoint)
                        .header("Authorization", "Bearer " + outsiderToken))
                .andExpect(status().isNoContent());
        getAs("/api/notifications/push/config", token)
                .andExpect(jsonPath("$.subscribed").value(true));

        mockMvc.perform(delete("/api/notifications/push/subscription")
                        .param("endpoint", endpoint)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
        getAs("/api/notifications/push/config", token)
                .andExpect(jsonPath("$.subscribed").value(false));
        postAs("/api/notifications/push/subscription/status", token,
                "{\"endpoint\":\"" + endpoint + "\"}")
                .andExpect(jsonPath("$.subscribed").value(false));
    }

    @Test
    void rejectsMalformedCredentialsBeforeWritingAnything() throws Exception {
        String token = login(registerNamed("pushinvalid"), "Serenidad123");

        putAs("/api/notifications/push/subscription", token,
                subscriptionJson("http://push.example.test/not-https", P256DH, AUTH))
                .andExpect(status().isBadRequest());
        putAs("/api/notifications/push/subscription", token,
                subscriptionJson(endpoint(), encoded(new byte[64]), AUTH))
                .andExpect(status().isBadRequest());
        putAs("/api/notifications/push/subscription", token,
                subscriptionJson(endpoint(), P256DH, encoded(new byte[15])))
                .andExpect(status().isBadRequest());
    }

    @Test
    void rejectsEndpointsInsideTheDeployment() throws Exception {
        String token = login(registerNamed("pushinside"), "Serenidad123");

        // The API would POST to whatever address is registered here: loopback,
        // private literals and internal names are refused before any row exists.
        for (String inside : List.of("https://127.0.0.1/push", "https://10.0.0.5/push",
                "https://[::1]/push", "https://localhost/push", "https://api/push",
                "https://db.internal/push", "https://printer.local/push")) {
            putAs("/api/notifications/push/subscription", token, subscriptionJson(inside, P256DH, AUTH))
                    .andExpect(status().isBadRequest());
        }
        putAs("/api/notifications/push/subscription", token,
                subscriptionJson("https://fcm.googleapis.com/fcm/send/abc", P256DH, AUTH))
                .andExpect(status().isCreated());
    }

    @Test
    void rejectsAConflictingActiveEndpoint() throws Exception {
        String firstToken = login(registerNamed("pushowner"), "Serenidad123");
        String secondToken = login(registerNamed("pushclaim"), "Serenidad123");
        String endpoint = endpoint();

        putAs("/api/notifications/push/subscription", firstToken, subscriptionJson(endpoint, P256DH, AUTH))
                .andExpect(status().isCreated());
        putAs("/api/notifications/push/subscription", secondToken,
                subscriptionJson(endpoint, differentP256dh(), AUTH))
                .andExpect(status().isConflict());
    }

    @Test
    void anAccountKeepsAtMostEightDevicesAndTheOldestGivesWay() throws Exception {
        String member = registerNamed("pushmany");
        String token = login(member, "Serenidad123");
        String first = endpoint();
        putAs("/api/notifications/push/subscription", token, subscriptionJson(first, P256DH, AUTH))
                .andExpect(status().isCreated());
        for (int i = 1; i <= PushSubscriptionService.MAX_PER_USER; i++) {
            putAs("/api/notifications/push/subscription", token, subscriptionJson(endpoint(), P256DH, AUTH))
                    .andExpect(status().isCreated());
        }

        // Nine registered: the first one was retired to make room (S-76)…
        postAs("/api/notifications/push/subscription/status", token, "{\"endpoint\":\"" + first + "\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.subscribed").value(false));
        // …and the account holds exactly the ceiling, never more.
        assertThat(repository.findByUserUsername(member)).hasSize(PushSubscriptionService.MAX_PER_USER);

        // The retired row still names a browser: a month later the nightly job removes it, history
        // included; the live ones stay (S-97).
        Instant now = Instant.now();
        Long retiredId = jdbc.queryForObject("select id from push_subscriptions where endpoint = ?", Long.class, first);
        jdbc.update("update push_subscriptions set deleted_at = ? where id = ?",
                Timestamp.from(now.minus(NotificationMaintenance.RETIRED_DEVICE_RETENTION).minus(Duration.ofDays(1))),
                retiredId);
        assertThat(maintenance.pruneRetiredDevicesAt(now)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from push_subscriptions where id = ?",
                Integer.class, retiredId)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from push_subscriptions_aud where id = ?",
                Integer.class, retiredId)).isZero();
        assertThat(repository.findByUserUsername(member)).hasSize(PushSubscriptionService.MAX_PER_USER);
        assertThat(maintenance.pruneRetiredDevicesAt(now)).isZero();
    }

    @Test
    void registeringDevicesHasAnHourlyBudget() throws Exception {
        String token = login(registerNamed("pushflood"), "Serenidad123");
        for (int i = 0; i < PostingRateGuard.PUSH_SUBSCRIPTIONS_PER_HOUR; i++) {
            putAs("/api/notifications/push/subscription", token, subscriptionJson(endpoint(), P256DH, AUTH))
                    .andExpect(status().isCreated());
        }
        putAs("/api/notifications/push/subscription", token, subscriptionJson(endpoint(), P256DH, AUTH))
                .andExpect(status().isTooManyRequests());
    }

    private static String endpoint() {
        return "https://push.example.test/subscription/" + System.nanoTime();
    }

    private static String differentP256dh() {
        byte[] bytes = new byte[65];
        bytes[0] = 4;
        bytes[1] = 99;
        return encoded(bytes);
    }

    private static String subscriptionJson(String endpoint, String p256dh, String auth) {
        return "{\"endpoint\":\"" + endpoint + "\",\"keys\":{\"p256dh\":\""
                + p256dh + "\",\"auth\":\"" + auth + "\"}}";
    }

    private static String encoded(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
