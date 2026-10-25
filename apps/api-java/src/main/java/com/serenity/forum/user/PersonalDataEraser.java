package com.serenity.forum.user;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Hard deletion of the rows that belong to one member and to nobody else's
 * conversation: the mood journal, the push and mail digest subscriptions, the bookmarks, the
 * watched threads and tags, the follow graph, the ignore list, the inbox of
 * notifications, the trophies, the per-forum visit markers and the sign-in
 * addresses (ADR 0018; second round in 2.104.0), the preferences and the
 * delegated permissions (third round, S-38).
 *
 * <p>Native SQL on purpose: these tables carry {@code deleted} flags or
 * Envers history that a JPQL delete would respect or leave behind, and a
 * tombstone must not keep a diary that nobody can read any more. The
 * revision tables of the audited ones ({@code mood_entries_aud},
 * {@code push_subscriptions_aud}, {@code notifications_aud}) go with the
 * live rows. Posts, replies, wall and private messages, poll votes, reactions
 * and thanks are not touched: they are part of other people's threads and
 * stay under the reserved username (V15).</p>
 */
@Component
public class PersonalDataEraser {

    /** How many rows each statement removed, for the audit trail. */
    public record Erased(int moodEntries, int pushSubscriptions, int digestSubscriptions, int bookmarks,
            int watches, int follows, int ignores, int notifications, int trophies, int visits,
            int loginAddresses, int settings, int permissions, int passkeys) {

        /** Total rows removed across every table. */
        public int total() {
            return moodEntries + pushSubscriptions + digestSubscriptions + bookmarks + watches + follows + ignores
                    + notifications + trophies + visits + loginAddresses + settings + permissions + passkeys;
        }

        /** One-line summary for the audit record. */
        public String summary() {
            return "ánimo " + moodEntries + ", push " + pushSubscriptions + ", resumen por correo "
                    + digestSubscriptions + ", marcadores " + bookmarks
                    + ", seguimientos de hilos y etiquetas " + watches + ", seguidos y seguidores " + follows
                    + ", ignorados " + ignores + ", notificaciones " + notifications + ", trofeos " + trophies
                    + ", visitas " + visits + ", direcciones de acceso " + loginAddresses
                    + ", preferencias " + settings + ", permisos delegados " + permissions
                    + ", llaves de acceso " + passkeys;
        }
    }

    @PersistenceContext
    private EntityManager entityManager;

    /** Removes every personal row of the member and returns the counts. */
    @Transactional
    public Erased eraseAllOf(Long userId, String username) {
        entityManager.flush();
        // History first, live rows after: the counts reported are the live ones.
        delete("delete from mood_entries_aud where user_id = ?1", userId);
        int moods = delete("delete from mood_entries where user_id = ?1", userId);
        delete("delete from push_subscriptions_aud where user_id = ?1", userId);
        int push = delete("delete from push_subscriptions where user_id = ?1", userId);
        delete("delete from email_digest_subscriptions_aud where user_id = ?1", userId);
        int digests = delete("delete from email_digest_subscriptions where user_id = ?1", userId);
        int bookmarks = delete("delete from bookmarks where user_id = ?1", userId);
        int threadWatches = delete("delete from thread_watches where user_id = ?1", userId);
        int tagWatches = delete("delete from tag_watches where user_id = ?1", userId);
        int follows = delete("delete from user_follows where follower_id = ?1 or followed_id = ?1", userId);
        int ignores = delete("delete from user_ignores where ignorer_id = ?1 or ignored_id = ?1", userId);
        delete("delete from notifications_aud where recipient_id = ?1", userId);
        int notifications = delete("delete from notifications where recipient_id = ?1", userId);
        int trophies = delete("delete from user_trophies where user_id = ?1", userId);
        int visits = delete("delete from forum_visits where user_id = ?1", userId);
        int logins = delete("delete from user_login_ips where username = ?1", username);
        int settings = delete("delete from user_settings where user_id = ?1", userId);
        int permissions = delete("delete from user_permissions where user_id = ?1", userId);
        int passkeys = delete("delete from passkey_credentials where user_id = ?1", userId);
        entityManager.clear();
        return new Erased(moods, push, digests, bookmarks, threadWatches + tagWatches, follows, ignores,
                notifications, trophies, visits, logins, settings, permissions, passkeys);
    }

    private int delete(String sql, Object key) {
        return entityManager.createNativeQuery(sql).setParameter(1, key).executeUpdate();
    }
}
