package com.serenity.forum.security;

import com.serenity.forum.common.RateLimitedException;
import com.serenity.forum.config.AppProperties;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Anti-flood guard of the member content channels. The registration wall
 * stops loose bots, but a legit account gone rogue —or hijacked— could
 * still drown the forum: every content channel gets a per-account hourly
 * ceiling sized for a very active human, so floods hit HTTP 429 instead of
 * the database. Staff consoles and read paths stay free.
 */
@Component
public class PostingRateGuard {

    /** Domain exception the REST handler translates into HTTP 429 with its {@code Retry-After}. */
    public static class FloodingException extends RateLimitedException {

        public FloodingException(String message, Duration retryAfter) {
            super(message, retryAfter);
        }
    }

    private static final Duration HOUR = Duration.ofHours(1);
    /** Avatar uploads per account and hour: each one decodes an image and writes a file (S-86). */
    static final int AVATARS_PER_HOUR = 12;
    public static final int PUSH_SUBSCRIPTIONS_PER_HOUR = 20;
    /**
     * New private conversations per account and hour (S-110). A reply goes to
     * people already talking to the sender; opening a conversation rings the
     * bell —and the phone— of up to five members who never chose to, so it
     * has a budget of its own on top of the message budget. Nobody starts
     * more than ten conversations an hour; a spam script would.
     */
    public static final int CONVERSATIONS_PER_HOUR = 10;

    private final RateLimiter limiter;
    private final AppProperties.Posting limits;

    public PostingRateGuard(RateLimiter limiter, AppProperties properties) {
        this.limiter = limiter;
        this.limits = properties.posting();
    }

    /** Throws 429 when this account has started too many threads this hour. */
    public void checkThread(String account) {
        guard("thread|" + account, limits.threadsPerHour(),
                "Has abierto demasiados hilos en la última hora. Espera un poco antes de crear otro.");
    }

    /** Throws 429 when this account has written too many replies this hour. */
    public void checkPost(String account) {
        guard("post|" + account, limits.postsPerHour(),
                "Estás escribiendo demasiado deprisa. Espera un poco antes de seguir respondiendo.");
    }

    /** Throws 429 past the hourly wall actions (posts or comments on profiles). */
    public void checkWall(String account) {
        guard("wall|" + account, limits.wallActionsPerHour(),
                "Demasiadas acciones en muros durante la última hora. Inténtalo más tarde.");
    }

    /** Throws 429 past the hourly private messages. */
    public void checkMessage(String account) {
        guard("message|" + account, limits.messagesPerHour(),
                "Has enviado demasiados mensajes privados en la última hora. Inténtalo más tarde.");
    }

    /** Throws 429 past the hourly new conversations: unsolicited bells have their own ceiling (S-110). */
    public void checkConversation(String account) {
        guard("conversation|" + account, CONVERSATIONS_PER_HOUR,
                "Has iniciado demasiadas conversaciones en la última hora. Inténtalo más tarde.");
    }

    /** Throws 429 past the hourly reports, keeping the queue actionable. */
    public void checkReport(String account) {
        guard("report|" + account, limits.reportsPerHour(),
                "Has enviado demasiados reportes seguidos. El equipo ya está revisando los anteriores.");
    }

    /**
     * Reactions and follows: cheap for the sender, a bell (and a phone) for
     * the receiver. One bucket for both, so switching between them does not
     * double the budget (S-78).
     */
    public void checkSocial(String account) {
        guard("social|" + account, limits.socialActionsPerHour(),
                "Demasiadas reacciones o seguimientos en la última hora. Inténtalo más tarde.");
    }

    /**
     * Avatar uploads are the one write that costs CPU before anything is
     * checked (decoding up to the pixel cap) and leaves a file behind. Nobody
     * changes their picture twelve times an hour; a script would.
     */
    public void checkAvatar(String account) {
        guard("avatar|" + account, AVATARS_PER_HOUR,
                "Has cambiado el avatar demasiadas veces seguidas. Inténtalo más tarde.");
    }

    /**
     * Registering a push endpoint writes a row that names a browser; the
     * ceiling of eight devices retires the oldest, so without a budget a
     * script could leave an unbounded trail of retired rows (S-97). Twenty an
     * hour covers every real reinstall and re-login.
     */
    public void checkPushSubscription(String account) {
        guard("push|" + account, PUSH_SUBSCRIPTIONS_PER_HOUR,
                "Has registrado demasiados dispositivos seguidos. Inténtalo más tarde.");
    }

    private void guard(String bucket, int threshold, String message) {
        if (!limiter.tryAcquire(bucket, threshold, HOUR)) {
            throw new FloodingException(message, limiter.retryAfter(bucket));
        }
    }
}
