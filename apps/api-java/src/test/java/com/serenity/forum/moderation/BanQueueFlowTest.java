package com.serenity.forum.moderation;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.notification.Notification;
import com.serenity.forum.notification.NotificationRepository;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The active ban book and its pagination must agree with the clock, without changing history on reads. */
class BanQueueFlowTest extends BaseIntegrationTest {

    @Autowired
    private BanRepository bans;

    @Autowired
    private BanService banService;

    @Autowired
    private UserRepository users;

    @Autowired
    private AppealRepository appeals;

    @Autowired
    private NotificationRepository notifications;

    @Test
    void theLastFractionOfASecondIsNotReportedAsExpired() {
        Instant now = Instant.parse("2030-06-01T12:00:00Z");
        assertThat(BanService.remainingSeconds(now, null)).isEqualTo(-1);
        assertThat(BanService.remainingSeconds(now, now.minusNanos(1))).isZero();
        assertThat(BanService.remainingSeconds(now, now)).isZero();
        assertThat(BanService.remainingSeconds(now, now.plusNanos(1))).isEqualTo(1);
        assertThat(BanService.remainingSeconds(now, now.plusSeconds(1))).isEqualTo(1);
        assertThat(BanService.remainingSeconds(now, now.plusSeconds(1).plusNanos(1))).isEqualTo(2);
    }

    @Test
    @Transactional
    void activeQueueExcludesExpiredAndLiftedBansBeforeTheExpirySweep() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String username = registerNamed("colasan");
        ForumUser member = users.findByUsername(username).orElseThrow();
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        long beforeActive = jsonOf(getAs("/api/moderation/bans?filter=active&size=1", admin)
                .andExpect(status().isOk())).path("totalElements").asLong();
        long beforeHistory = jsonOf(getAs("/api/moderation/bans?filter=history&size=1", admin)
                .andExpect(status().isOk())).path("totalElements").asLong();

        Instant now = Instant.now();
        Ban expired = save(member, moderator, now.minusSeconds(3600), null);
        Ban lifted = save(member, moderator, null, now.minusSeconds(30));
        Ban timed = save(member, moderator, now.plusSeconds(3600), null);
        Ban permanent = save(member, moderator, null, null);

        JsonNode active = jsonOf(getAs("/api/moderation/bans?filter=active&size=100", admin)
                .andExpect(status().isOk()));
        assertThat(active.path("totalElements").asLong()).isEqualTo(beforeActive + 2);
        assertThat(ids(active)).contains(timed.getId(), permanent.getId())
                .doesNotContain(expired.getId(), lifted.getId());
        JsonNode first = jsonOf(getAs("/api/moderation/bans?filter=active&size=1&page=0", admin)
                .andExpect(status().isOk()));
        JsonNode second = jsonOf(getAs("/api/moderation/bans?filter=active&size=1&page=1", admin)
                .andExpect(status().isOk()));
        assertThat(first.path("totalElements").asLong()).isEqualTo(beforeActive + 2);
        assertThat(first.path("totalPages").asLong()).isEqualTo(beforeActive + 2);
        assertThat(ids(first)).containsExactly(permanent.getId());
        assertThat(ids(second)).containsExactly(timed.getId());

        JsonNode history = jsonOf(getAs("/api/moderation/bans?filter=history&size=100", admin)
                .andExpect(status().isOk()));
        assertThat(history.path("totalElements").asLong()).isEqualTo(beforeHistory + 4);
        assertThat(ids(history)).contains(expired.getId(), lifted.getId(), timed.getId(), permanent.getId());
        assertThat(bans.findById(expired.getId()).orElseThrow().getLiftedAt())
                .as("reading the queue must not run the expiry sweep").isNull();
    }

    @Test
    @Transactional
    void theActiveQueryUsesTheSameStrictBoundaryForItsRowsAndCount() throws Exception {
        String username = registerNamed("limitesan");
        ForumUser member = users.findByUsername(username).orElseThrow();
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        Instant boundary = Instant.parse("2030-06-01T12:00:00Z");
        long before = bans.countActive(boundary);
        Ban past = save(member, moderator, boundary.minusSeconds(1), null);
        Ban exact = save(member, moderator, boundary, null);
        Ban future = save(member, moderator, boundary.plusSeconds(1), null);
        Ban permanent = save(member, moderator, null, null);
        Ban lifted = save(member, moderator, null, boundary.minusSeconds(2));

        var page = bans.findActiveForConsole(boundary, PageRequest.of(0, 100));
        assertThat(page.getContent().stream().map(Ban::getId))
                .contains(future.getId(), permanent.getId())
                .doesNotContain(past.getId(), exact.getId(), lifted.getId());
        assertThat(page.getTotalElements()).isEqualTo(before + 2);
        assertThat(bans.findActiveForConsole(boundary, PageRequest.of(0, 1)).getTotalElements())
                .isEqualTo(before + 2);
        assertThat(bans.countActive(boundary)).isEqualTo(before + 2);
    }

    @Test
    @Transactional
    void anExpiredBanCannotBeLiftedOrClearANewerSuspension() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String username = registerNamed("levantardesfase");
        ForumUser member = users.findByUsername(username).orElseThrow();
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        Instant now = Instant.now();
        Ban expired = save(member, moderator, now.minusSeconds(60), null);
        Ban current = save(member, moderator, null, null);
        member.setBanned(true);
        member.setBanReason("Sanción posterior");
        users.saveAndFlush(member);

        postAs("/api/moderation/bans/" + expired.getId() + "/lift", admin, "{\"note\":\"intento tardío\"}")
                .andExpect(status().isBadRequest());
        assertThat(bans.findById(expired.getId()).orElseThrow().getLiftedAt()).isNull();
        assertThat(bans.findById(current.getId()).orElseThrow().isActive(Instant.now())).isTrue();
        assertThat(users.findByUsername(username).orElseThrow().isBanned()).isTrue();
        assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent())
                .extracting(Notification::getType).doesNotContain(NotificationType.SANCTION_LIFTED);
    }

    @Test
    @Transactional
    void acceptingAnOldAppealDoesNotLiftOrMisdescribeANewerSanction() throws Exception {
        String admin = login("admin", "Serenidad2026");
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        for (boolean alreadyLifted : List.of(false, true)) {
            String username = registerNamed(alreadyLifted ? "apellevantada" : "apelcaducada");
            ForumUser member = users.findByUsername(username).orElseThrow();
            Instant now = Instant.now();
            Ban old = alreadyLifted ? save(member, moderator, null, now.minusSeconds(60))
                    : save(member, moderator, now.minusSeconds(60), null);
            Ban current = save(member, moderator, null, null);
            member.setBanned(true);
            member.setBanReason("Sanción posterior");
            users.saveAndFlush(member);
            Appeal appeal = new Appeal();
            appeal.setUser(member);
            appeal.setBan(old);
            appeal.setAssignedTo(moderator);
            appeal.setMessage("Solicito que se revise la sanción anterior.");
            appeals.saveAndFlush(appeal);

            JsonNode response = jsonOf(postAs("/api/moderation/appeals/" + appeal.getId() + "/resolve", admin,
                    "{\"accept\":true,\"note\":\"revisada\"}").andExpect(status().isOk()));
            assertThat(response.path("status").asText()).isEqualTo("ACCEPTED");
            assertThat(bans.findById(current.getId()).orElseThrow().isActive(Instant.now())).isTrue();
            assertThat(users.findByUsername(username).orElseThrow().isBanned()).isTrue();
            var notices = notifications.pageFor(username, PageRequest.of(0, 100)).getContent();
            assertThat(notices).extracting(Notification::getType).contains(NotificationType.APPEAL_RESOLVED)
                    .doesNotContain(NotificationType.SANCTION_LIFTED);
            assertThat(notices).extracting(Notification::getTemplate)
                    .contains("Tu apelación ha sido ACEPTADA. La sanción apelada ya no estaba activa.");
            assertThat(old.getLiftedAt() != null).isEqualTo(alreadyLifted);
        }
    }

    @Test
    @Transactional
    void expiryOfAnOlderBanKeepsAnotherActiveAndDoesNotPromiseAccess() throws Exception {
        String username = registerNamed("barridoseguro");
        ForumUser member = users.findByUsername(username).orElseThrow();
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        Ban expired = save(member, moderator, Instant.now().minusSeconds(60), null);
        Ban current = save(member, moderator, null, null);
        current.setReason("Sanción posterior");
        bans.saveAndFlush(current);
        member.setBanned(true);
        member.setBanReason("Motivo anterior");
        users.saveAndFlush(member);

        banService.sweepExpired();
        assertThat(expired.getLiftedAt()).isNotNull();
        assertThat(current.isActive(Instant.now())).isTrue();
        assertThat(member.isBanned()).isTrue();
        assertThat(member.getBanReason()).isEqualTo("Sanción posterior");
        assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent())
                .extracting(Notification::getTemplate)
                .contains("Una sanción temporal ha expirado. Tu cuenta sigue suspendida por otra sanción.")
                .doesNotContain("Tu sanción temporal ha expirado. Ya puedes participar de nuevo.");
    }

    @Test
    void openingTheSanctionScreenPersistsLazyExpiry() throws Exception {
        String username = registerNamed("vencidapantalla");
        String memberToken = login(username, "Serenidad123");
        ForumUser member = users.findByUsername(username).orElseThrow();
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        Ban expired = save(member, moderator, Instant.now().minusSeconds(60), null);
        member.setBanned(true);
        member.setBanReason("Tiempo cumplido");
        users.saveAndFlush(member);

        JsonNode view = jsonOf(getAs("/api/me/sanction", memberToken).andExpect(status().isOk()));
        assertThat(view.path("banned").asBoolean()).isFalse();
        Ban saved = bans.findById(expired.getId()).orElseThrow();
        assertThat(saved.getLiftedAt()).isNotNull();
        assertThat(saved.getLiftedBy()).isNull();
        assertThat(saved.getLiftNote()).isEqualTo("Sanción expirada");
        assertThat(users.findByUsername(username).orElseThrow().isBanned()).isFalse();
        assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent())
                .extracting(Notification::getTemplate)
                .contains("Tu sanción temporal ha expirado. Ya puedes participar de nuevo.");
    }

    @Test
    @Transactional
    void replacingAnExpiredSanctionDoesNotPromiseAccessInTheSameTransaction() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String username = registerNamed("nuevaalexpirar");
        ForumUser member = users.findByUsername(username).orElseThrow();
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        save(member, moderator, Instant.now().minusSeconds(60), null);
        member.setBanned(true);
        member.setBanReason("Sanción antigua");
        users.saveAndFlush(member);

        postAs("/api/moderation/users/" + username + "/ban", admin,
                "{\"reason\":\"Sanción nueva\",\"durationSeconds\":null}").andExpect(status().isOk());
        assertThat(member.isBanned()).isTrue();
        assertThat(member.getBanReason()).isEqualTo("Sanción nueva");
        assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent())
                .extracting(Notification::getTemplate)
                .contains("Una sanción temporal ha expirado y se ha aplicado una nueva sanción.")
                .doesNotContain("Tu sanción temporal ha expirado. Ya puedes participar de nuevo.");
    }

    @Test
    @Transactional
    void anExpiredNewestBanDoesNotHideAnOlderActiveOne() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String username = registerNamed("sanmasantigua");
        String memberToken = login(username, "Serenidad123");
        ForumUser member = users.findByUsername(username).orElseThrow();
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        Ban active = save(member, moderator, null, null);
        active.setReason("La sanción que sigue vigente");
        bans.saveAndFlush(active);
        Ban expired = save(member, moderator, Instant.now().minusSeconds(60), null);
        member.setBanned(true);
        member.setBanReason("La sanción más reciente");
        users.saveAndFlush(member);

        assertThat(banService.activeBan(member.getId())).extracting(Ban::getId).isEqualTo(active.getId());
        assertThat(expired.getLiftedAt()).isNotNull();
        assertThat(member.isBanned()).isTrue();
        assertThat(member.getBanReason()).isEqualTo("La sanción que sigue vigente");
        JsonNode view = jsonOf(getAs("/api/me/sanction", memberToken).andExpect(status().isOk()));
        assertThat(view.path("banned").asBoolean()).isTrue();
        assertThat(view.path("reason").asText()).isEqualTo("La sanción que sigue vigente");
        postAs("/api/moderation/users/" + username + "/ban", admin,
                "{\"reason\":\"No duplicar\",\"durationSeconds\":null}").andExpect(status().isConflict());
    }

    @Test
    @Transactional
    void liftingOneBanKeepsAnyOtherActiveAndDoesNotPromiseAccess() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String username = registerNamed("variasancion");
        ForumUser member = users.findByUsername(username).orElseThrow();
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        Ban first = save(member, moderator, null, null);
        Ban current = save(member, moderator, null, null);
        current.setReason("Sanción posterior");
        bans.saveAndFlush(current);
        member.setBanned(true);
        member.setBanReason("Motivo anterior");
        users.saveAndFlush(member);

        postAs("/api/moderation/bans/" + first.getId() + "/lift", admin, "{\"note\":\"revisada\"}")
                .andExpect(status().isOk());
        assertThat(first.getLiftedAt()).isNotNull();
        assertThat(current.isActive(Instant.now())).isTrue();
        assertThat(member.isBanned()).isTrue();
        assertThat(member.getBanReason()).isEqualTo("Sanción posterior");
        assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent())
                .extracting(Notification::getTemplate)
                .contains("Una de tus sanciones ha sido levantada. Tu cuenta sigue suspendida por otra sanción.")
                .doesNotContain("Tu suspensión ha sido levantada. Bienvenido de nuevo.");
    }

    @Test
    @Transactional
    void anAcceptedAppealReportsIfAnotherSanctionRemains() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String username = registerNamed("apelvarias");
        ForumUser member = users.findByUsername(username).orElseThrow();
        ForumUser moderator = users.findByUsername("admin").orElseThrow();
        Ban appealed = save(member, moderator, null, null);
        Ban current = save(member, moderator, null, null);
        current.setReason("Sanción posterior");
        bans.saveAndFlush(current);
        member.setBanned(true);
        member.setBanReason("Sanción posterior");
        users.saveAndFlush(member);
        Appeal appeal = new Appeal();
        appeal.setUser(member);
        appeal.setBan(appealed);
        appeal.setAssignedTo(moderator);
        appeal.setMessage("Solicito que se revise esta sanción.");
        appeals.saveAndFlush(appeal);

        JsonNode response = jsonOf(postAs("/api/moderation/appeals/" + appeal.getId() + "/resolve", admin,
                "{\"accept\":true,\"note\":\"revisada\"}").andExpect(status().isOk()));
        assertThat(response.path("status").asText()).isEqualTo("ACCEPTED");
        assertThat(appealed.getLiftedAt()).isNotNull();
        assertThat(current.isActive(Instant.now())).isTrue();
        assertThat(member.isBanned()).isTrue();
        assertThat(member.getBanReason()).isEqualTo("Sanción posterior");
        assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent())
                .extracting(Notification::getTemplate)
                .contains("Tu apelación fue ACEPTADA. La sanción apelada se levantó, pero otra sigue activa.")
                .doesNotContain("Tu apelación ha sido ACEPTADA. Tu sanción quedó levantada.");
    }

    @Test
    void anAppealCannotBeFiledAgainstANewerSanctionThanTheOneShown() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String username = registerNamed("apelvista");
        String member = login(username, "Serenidad123");
        JsonNode old = jsonOf(postAs("/api/moderation/users/" + username + "/ban", admin,
                "{\"reason\":\"Primera sanción\",\"durationSeconds\":null}").andExpect(status().isOk()));
        long oldId = old.path("id").asLong();
        JsonNode oldView = jsonOf(getAs("/api/me/sanction", member).andExpect(status().isOk()));
        assertThat(oldView.path("banId").asLong()).isEqualTo(oldId);

        postAs("/api/moderation/bans/" + oldId + "/lift", admin, "{\"note\":\"revisada\"}")
                .andExpect(status().isOk());
        JsonNode current = jsonOf(postAs("/api/moderation/users/" + username + "/ban", admin,
                "{\"reason\":\"Sanción posterior\",\"durationSeconds\":null}").andExpect(status().isOk()));
        long currentId = current.path("id").asLong();
        assertThat(currentId).isNotEqualTo(oldId);

        String message = "Solicito revisar la sanción que estaba viendo.";
        postAs("/api/appeals", member, "{\"banId\":" + oldId + ",\"message\":\"" + message + "\"}")
                .andExpect(status().isConflict());
        assertThat(appeals.findByBanId(oldId)).isEmpty();
        assertThat(appeals.findByBanId(currentId)).isEmpty();
        JsonNode currentView = jsonOf(getAs("/api/me/sanction", member).andExpect(status().isOk()));
        assertThat(currentView.path("banId").asLong()).isEqualTo(currentId);
        assertThat(currentView.path("appeal").isNull()).isTrue();

        JsonNode saved = jsonOf(postAs("/api/appeals", member,
                "{\"banId\":" + currentId + ",\"message\":\"" + message + "\"}")
                .andExpect(status().isCreated()));
        assertThat(saved.path("banId").asLong()).isEqualTo(currentId);
        assertThat(appeals.findByBanId(currentId)).isPresent();
    }

    @Test
    void anOlderClientCanStillAppealAndAStaleViewWithoutAnActiveBanIsRejected() throws Exception {
        String username = registerNamed("apelcliente");
        String member = login(username, "Serenidad123");
        String message = "Solicito revisar esta sanción.";
        postAs("/api/appeals", member, "{\"banId\":99,\"message\":\"" + message + "\"}")
                .andExpect(status().isConflict());
        postAs("/api/appeals", member, "{\"banId\":0,\"message\":\"" + message + "\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/appeals", member, "{\"message\":\"" + message + "\"}")
                .andExpect(status().isBadRequest());

        String admin = login("admin", "Serenidad2026");
        long banId = jsonOf(postAs("/api/moderation/users/" + username + "/ban", admin,
                "{\"reason\":\"Sanción para revisar\",\"durationSeconds\":null}")
                .andExpect(status().isOk())).path("id").asLong();
        JsonNode appeal = jsonOf(postAs("/api/appeals", member, "{\"message\":\"" + message + "\"}")
                .andExpect(status().isCreated()));
        assertThat(appeal.path("banId").asLong()).isEqualTo(banId);
    }

    private Ban save(ForumUser member, ForumUser moderator, Instant expiresAt, Instant liftedAt) {
        Ban ban = new Ban();
        ban.setUser(member);
        ban.setIssuedBy(moderator);
        ban.setReason("Sanción de prueba de la cola");
        ban.setExpiresAt(expiresAt);
        ban.setLiftedAt(liftedAt);
        if (liftedAt != null) {
            ban.setLiftedBy(moderator);
        }
        return bans.saveAndFlush(ban);
    }

    private List<Long> ids(JsonNode page) {
        List<Long> ids = new ArrayList<>();
        page.path("items").forEach(item -> ids.add(item.path("id").asLong()));
        return ids;
    }
}
