package com.serenity.forum.security;

import com.serenity.forum.config.AppProperties;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The anti-flood wall: each content channel accepts the configured number of
 * actions per account and hour, hits the ceiling exactly once past it, and
 * never punishes other accounts or other channels of the same account.
 */
class PostingRateGuardTest {

    private PostingRateGuard guard(int threads, int posts, int wall, int messages, int reports) {
        AppProperties properties = new AppProperties(
                new AppProperties.Jwt("clave-de-prueba-larga-suficiente-32", 60, 30),
                new AppProperties.Cors(List.of()), true,
                new AppProperties.Security(8, 15, 10, 60, 0, 0),
                new AppProperties.Moderation(3),
                new AppProperties.Posting(threads, posts, wall, messages, reports, 10));
        return new PostingRateGuard(new RateLimiter(), properties);
    }

    @Test
    void allowsUpToTheCeilingAndThenReplies429() {
        PostingRateGuard guard = guard(2, 60, 30, 120, 10);
        assertThatCode(() -> {
            guard.checkThread("nube_tinta");
            guard.checkThread("nube_tinta");
        }).doesNotThrowAnyException();

        assertThatThrownBy(() -> guard.checkThread("nube_tinta"))
                .isInstanceOf(PostingRateGuard.FloodingException.class)
                .hasMessageContaining("hilos");
    }

    @Test
    void channelsAndAccountsKeepIndependentWindows() {
        PostingRateGuard guard = guard(1, 60, 30, 2, 1);
        guard.checkThread("nube_tinta");
        guard.checkReport("nube_tinta");
        guard.checkMessage("nube_tinta");
        guard.checkMessage("nube_tinta");

        // Las demás cuentas siguen sin castigo alguno.
        assertThatCode(() -> {
            guard.checkThread("otra_cuenta");
            guard.checkReport("otra_cuenta");
            guard.checkMessage("otra_cuenta");
        }).doesNotThrowAnyException();

        // Y los canales del mismo autor no comparten ventana.
        assertThatThrownBy(() -> guard.checkThread("nube_tinta"))
                .isInstanceOf(PostingRateGuard.FloodingException.class);
        assertThatThrownBy(() -> guard.checkReport("nube_tinta"))
                .isInstanceOf(PostingRateGuard.FloodingException.class);
        assertThatThrownBy(() -> guard.checkMessage("nube_tinta"))
                .isInstanceOf(PostingRateGuard.FloodingException.class);
        assertThatCode(() -> guard.checkWall("nube_tinta")).doesNotThrowAnyException();
    }

    @Test
    void reactionsAndFollowsShareOneSocialBucket() {
        PostingRateGuard guard = guard(5, 60, 30, 120, 10);
        // El presupuesto social de la fábrica es 10: cinco reacciones y cinco
        // seguimientos lo agotan; cambiar de gesto no lo duplica (S-78).
        assertThatCode(() -> {
            for (int i = 0; i < 10; i++) {
                guard.checkSocial("nube_tinta");
            }
        }).doesNotThrowAnyException();
        assertThatThrownBy(() -> guard.checkSocial("nube_tinta"))
                .isInstanceOf(PostingRateGuard.FloodingException.class);
        assertThatCode(() -> guard.checkSocial("otra_cuenta")).doesNotThrowAnyException();
    }
}
