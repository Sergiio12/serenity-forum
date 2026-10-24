package com.serenity.forum.siteconfig;

import com.serenity.forum.user.AgePolicy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reads and writes the board configuration with safe defaults, so a fresh or
 * partially migrated database always yields a usable configuration.
 */
@Service
public class SiteConfigService {

    /** Configuration keys, as stored in {@code site_settings}. */
    public static final String SITE_NAME = "site_name";
    public static final String SITE_TAGLINE = "site_tagline";
    public static final String REGISTRATION_OPEN = "registration_open";
    public static final String RULES_TEXT = "rules_text";
    /** PUBLIC: reading is open. PRIVATE: the whole board demands a session. */
    public static final String ACCESS_MODE = "access_mode";
    /** Public address of the team for whoever cannot sign in (ADR 0037); blank when there is none. */
    public static final String CONTACT_EMAIL = "contact_email";

    public static final String MODE_PUBLIC = "PUBLIC";
    public static final String MODE_PRIVATE = "PRIVATE";

    private static final String DEFAULT_SITE_NAME = "Serenity";
    private static final String DEFAULT_TAGLINE = "Foro comunitario de salud mental";
    private static final String TRUE = "true";

    private final SiteSettingRepository settings;
    private final com.serenity.forum.mail.OutboundMail mail;

    public SiteConfigService(SiteSettingRepository settings, com.serenity.forum.mail.OutboundMail mail) {
        this.settings = settings;
        this.mail = mail;
    }

    /**
     * The full configuration as the public API returns it.
     */
    @Transactional(readOnly = true)
    public SiteConfigDto current() {
        return new SiteConfigDto(
                value(SITE_NAME, DEFAULT_SITE_NAME),
                value(SITE_TAGLINE, DEFAULT_TAGLINE),
                registrationOpen(),
                value(RULES_TEXT, ""),
                accessMode(),
                AgePolicy.MINIMUM_AGE,
                mail.available(),
                value(CONTACT_EMAIL, null));
    }

    /**
     * Whether new accounts may register right now.
     */
    @Transactional(readOnly = true)
    public boolean registrationOpen() {
        return TRUE.equals(value(REGISTRATION_OPEN, TRUE));
    }

    /**
     * The current access mode: PUBLIC or PRIVATE.
     */
    @Transactional(readOnly = true)
    public String accessMode() {
        String stored = value(ACCESS_MODE, MODE_PUBLIC).toUpperCase(java.util.Locale.ROOT);
        return MODE_PRIVATE.equals(stored) ? MODE_PRIVATE : MODE_PUBLIC;
    }

    /**
     * Whether the whole board is locked behind the login.
     */
    @Transactional(readOnly = true)
    public boolean isPrivate() {
        return MODE_PRIVATE.equals(accessMode());
    }

    /**
     * Replaces the editable configuration with the given values. The optional
     * texts (tagline, rules, contact address) follow a patch rule: a field the
     * client leaves out ({@code null}) keeps its stored value, an empty string
     * clears it. A console that only edits the access mode can therefore never
     * wipe the texts it did not load (S-49).
     */
    @Transactional
    public void update(UpdateSiteConfigRequest request) {
        save(SITE_NAME, request.siteName().trim());
        save(SITE_TAGLINE, keepOrTrim(SITE_TAGLINE, request.tagline()));
        save(REGISTRATION_OPEN, Boolean.toString(request.registrationOpen()));
        save(RULES_TEXT, keepOrTrim(RULES_TEXT, request.rulesText()));
        save(ACCESS_MODE, MODE_PRIVATE.equals(request.accessMode()) ? MODE_PRIVATE : MODE_PUBLIC);
        save(CONTACT_EMAIL, keepOrTrim(CONTACT_EMAIL, request.contactEmail()));
    }

    private String keepOrTrim(String key, String incoming) {
        if (incoming != null) {
            return incoming.trim();
        }
        return settings.findById(key).map(SiteSetting::getValue).orElse("");
    }

    private String value(String key, String fallback) {
        return settings.findById(key).map(SiteSetting::getValue)
                .filter(v -> v != null && !v.isBlank())
                .orElse(fallback);
    }

    private void save(String key, String value) {
        SiteSetting setting = settings.findById(key).orElseGet(() -> new SiteSetting(key, value));
        setting.setValue(value);
        settings.save(setting);
    }
}
