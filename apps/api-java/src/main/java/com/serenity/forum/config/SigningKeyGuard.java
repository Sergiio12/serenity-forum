package com.serenity.forum.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Refuses to start a deployment signed with the development key.
 *
 * <p>{@code application.yml} ships a literal JWT secret so the forum runs
 * out of the box, and {@code application-prod.yml} removes that default so
 * {@code prod} cannot inherit it (S-09 accepted the rest). Two gaps remained: a deployment that
 * activates {@code postgres} without {@code prod} —a real database, the
 * published key— and an operator who fills {@code SERENITY_JWT_SECRET} by
 * pasting the literal from the repository. With that key anyone can mint an
 * administrator's token. This bean knows the literal and fails the start of any
 * deployment profile that signs with it; under development it only warns, so
 * {@code make api-run} keeps working.</p>
 */
@Component
public class SigningKeyGuard implements InitializingBean {

    /** The default of {@code serenity.jwt.secret} in {@code application.yml}; public by definition. */
    static final String DEVELOPMENT_SECRET =
            "Y2hhbmdlLW1lLWluLXByb2R1Y3Rpb24tcGxlYXNlLWNoYW5nZS1tZS1pbi1wcm9kdWN0aW9uLXNoYQ";

    /** Profiles that mean a deployment rather than a developer's machine. */
    static final List<String> DEPLOYMENT_PROFILES = List.of("prod", "postgres");

    private static final Logger log = LoggerFactory.getLogger(SigningKeyGuard.class);

    private final AppProperties properties;
    private final Environment environment;

    public SigningKeyGuard(AppProperties properties, Environment environment) {
        this.properties = properties;
        this.environment = environment;
    }

    @Override
    public void afterPropertiesSet() {
        check(properties.jwt().secret(), environment.getActiveProfiles());
    }

    /**
     * The rule on its own: the development key is refused when any deployment
     * profile is active and tolerated, with a warning, otherwise.
     *
     * @throws IllegalStateException when a deployment would sign with the public key
     */
    static void check(String secret, String... activeProfiles) {
        if (!DEVELOPMENT_SECRET.equals(secret)) {
            return;
        }
        for (String profile : activeProfiles) {
            if (DEPLOYMENT_PROFILES.contains(profile)) {
                throw new IllegalStateException("La clave de firma JWT es la de desarrollo publicada en el "
                        + "repositorio; con el perfil «" + profile + "» activo hay que definir SERENITY_JWT_SECRET "
                        + "con un valor propio (serenity.jwt.secret).");
            }
        }
        log.warn("Sesiones firmadas con la clave de desarrollo: válido solo en local. "
                + "Define SERENITY_JWT_SECRET antes de exponer el foro.");
    }
}
