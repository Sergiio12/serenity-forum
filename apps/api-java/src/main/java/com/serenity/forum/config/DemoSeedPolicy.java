package com.serenity.forum.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

/**
 * Whether the first start may create the demonstration forum: six accounts
 * whose password is written in the repository, {@code admin} among them.
 *
 * <p>The property {@code serenity.seed-demo-data} says yes on a developer's
 * machine and no under {@code prod}; {@code postgres} asks for it explicitly
 * ({@code SERENITY_SEED_DEMO_DATA}). This bean adds the rule the files alone
 * cannot express whatever the order of the profiles: with {@code prod} active
 * the demo accounts are never created, even when the variable says so (S-68).</p>
 */
@Component
public class DemoSeedPolicy {

    private static final Logger log = LoggerFactory.getLogger(DemoSeedPolicy.class);

    private final boolean requested;
    private final boolean production;
    private final boolean realDatabase;

    @Autowired
    public DemoSeedPolicy(AppProperties properties, Environment environment) {
        this(properties.seedDemoData(), environment.acceptsProfiles(Profiles.of("prod")),
                environment.acceptsProfiles(Profiles.of("postgres")));
    }

    DemoSeedPolicy(boolean requested, boolean production, boolean realDatabase) {
        this.requested = requested;
        this.production = production;
        this.realDatabase = realDatabase;
    }

    /** True when the demo forum may be written; logs why when the answer is unusual. */
    public boolean allows() {
        if (!requested) {
            return false;
        }
        if (production) {
            log.warn("Semilla de demostración pedida con el perfil «prod» activo: se ignora. "
                    + "Las cuentas de demostración llevan una contraseña publicada.");
            return false;
        }
        if (realDatabase) {
            log.warn("Semilla de demostración sobre PostgreSQL: se crearán cuentas con la contraseña publicada "
                    + "(admin incluida). Válido solo para desarrollo o demostración.");
        }
        return true;
    }
}
