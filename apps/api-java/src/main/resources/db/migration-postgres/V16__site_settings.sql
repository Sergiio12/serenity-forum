-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Site configuration (ADMIN editable, public readable): the board identity
-- and operating switches without redeploying the application.
CREATE TABLE IF NOT EXISTS site_settings (
    setting_key   VARCHAR(100) PRIMARY KEY,
    setting_value VARCHAR(2000)
);

INSERT INTO site_settings (setting_key, setting_value) VALUES
    ('site_name', 'Serenity'),
    ('site_tagline', 'Foro comunitario de salud mental'),
    ('registration_open', 'true'),
    ('rules_text', '');
