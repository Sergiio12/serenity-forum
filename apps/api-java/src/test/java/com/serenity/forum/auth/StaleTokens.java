package com.serenity.forum.auth;

import com.serenity.forum.security.StepUp;
import com.serenity.forum.user.ForumUser;

import java.time.Duration;
import java.time.Instant;

/**
 * Valid session tokens whose proof of credentials is older than the step-up
 * window, for tests outside this package: the signer is package-private on
 * purpose so production code cannot issue a token with a chosen {@code iat}.
 */
public final class StaleTokens {

    private StaleTokens() {
    }

    /** A token for {@code user} issued one minute before {@link StepUp#WINDOW} ran out. */
    public static String of(JwtService jwt, ForumUser user) {
        Instant issued = Instant.now().minus(StepUp.WINDOW).minus(Duration.ofMinutes(1));
        return jwt.generateToken(user.getUsername(), user.getRole().name(), user.getTokenVersion(), false, issued);
    }
}
