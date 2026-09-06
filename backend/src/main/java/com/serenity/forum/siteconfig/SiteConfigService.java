package com.serenity.forum.siteconfig;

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

    private static final String DEFAULT_SITE_NAME = "Serenity";
    private static final String DEFAULT_TAGLINE = "Foro comunitario de salud mental";
    private static final String TRUE = "true";

    private final SiteSettingRepository settings;

    public SiteConfigService(SiteSettingRepository settings) {
        this.settings = settings;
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
                value(RULES_TEXT, ""));
    }

    /**
     * Whether new accounts may register right now.
     */
    @Transactional(readOnly = true)
    public boolean registrationOpen() {
        return TRUE.equals(value(REGISTRATION_OPEN, TRUE));
    }

    /**
     * Replaces the editable configuration with the given values.
     */
    @Transactional
    public void update(UpdateSiteConfigRequest request) {
        save(SITE_NAME, request.siteName().trim());
        save(SITE_TAGLINE, request.tagline() == null ? "" : request.tagline().trim());
        save(REGISTRATION_OPEN, Boolean.toString(request.registrationOpen()));
        save(RULES_TEXT, request.rulesText() == null ? "" : request.rulesText().trim());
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
