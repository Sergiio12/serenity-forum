package com.serenity.forum.siteconfig;

import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Data access for the key/value board configuration.
 */
public interface SiteSettingRepository extends JpaRepository<SiteSetting, String> {
}
