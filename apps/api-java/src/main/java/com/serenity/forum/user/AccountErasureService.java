package com.serenity.forum.user;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.auth.SessionRevoker;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.safety.SafetySignalService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The one way an account leaves the board, whoever asks for it: the
 * administration today, the member themselves after the reflection period
 * (ADR 0018). Tombstone (V15) plus erasure of what is personal and not
 * part of anybody else's conversation.
 *
 * <p>What stays: the username (reserved), the email (so the tombstone can
 * answer a claim and the same address does not re-register by accident),
 * the posts, replies, wall and private messages under that username, the
 * moderation history about the account. What goes: profile texts, birth
 * date, gender, avatar, second factor, last address, safety signals, mood
 * journal, push subscriptions, bookmarks, watched threads and tags, follows
 * in both directions, preferences and delegated permissions. Any live
 * channel still open under the account is closed with it (S-38).</p>
 */
@Service
public class AccountErasureService {

    private static final String TARGET_USER = "user";

    private final UserRepository users;
    private final SafetySignalService safety;
    private final PersonalDataEraser personalData;
    private final AvatarStorageService avatars;
    private final ModerationService moderation;
    private final AuditService audit;
    private final SessionRevoker sessions;

    public AccountErasureService(UserRepository users, SafetySignalService safety, PersonalDataEraser personalData,
            AvatarStorageService avatars, ModerationService moderation, AuditService audit,
            SessionRevoker sessions) {
        this.users = users;
        this.safety = safety;
        this.personalData = personalData;
        this.avatars = avatars;
        this.moderation = moderation;
        this.audit = audit;
        this.sessions = sessions;
    }

    /**
     * Applies the tombstone and the erasure. {@code actorUsername} is who
     * ordered it (an administrator, or the member for a self-service
     * request) and signs the moderation log entry; {@code reason} is the
     * sentence that entry keeps.
     */
    @Transactional
    public void erase(ForumUser target, String actorUsername, String reason) {
        // The avatar lookup only sees live accounts: remove the file before the stone.
        avatars.remove(target.getUsername());
        // Written before the tombstone as well: the log needs the actor to be a live member.
        moderation.log(actorUsername, ModAction.DELETE_ACCOUNT, TARGET_USER, target.getUsername(), reason);

        ForumUser actor = users.findByUsername(actorUsername).orElse(null);
        target.markDeleted(actor == null ? null : actor.getId());
        target.setDeletionRequestedAt(null);
        target.setBio(null);
        target.setLocation(null);
        target.setSignature(null);
        target.setBirthDate(null);
        target.setGender(null);
        target.setLastIp(null);
        target.setTotpSecret(null);
        target.setTotpEnabled(false);
        target.setLastSection(null);
        // Every token dies with the row anyway; what matters is the open stream.
        sessions.revokeAll(target);
        users.save(target);

        safety.eraseAllOf(target);
        PersonalDataEraser.Erased erased = personalData.eraseAllOf(target.getId(), target.getUsername());
        audit.record(actorUsername, "record_deleted", "Cuenta " + target.getId() + " eliminada (" + reason + ")");
        if (erased.total() > 0) {
            audit.record(actorUsername, "personal_data_erased",
                    "Datos personales borrados con la cuenta " + target.getId() + ": " + erased.summary());
        }
    }
}
