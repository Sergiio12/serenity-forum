package com.serenity.forum.config;

import com.serenity.forum.security.SanctionWriteInterceptor;
import com.serenity.forum.security.StaffConsoleInterceptor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Wiring of the web layer that belongs after routing, not inside the security
 * chain: an interceptor sees the mapped handler, runs once the session is
 * resolved and its rejections come out through the same handler as any other
 * domain exception, with the same problem document.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final SanctionWriteInterceptor sanctions;
    private final StaffConsoleInterceptor staffConsoles;

    public WebConfig(SanctionWriteInterceptor sanctions, StaffConsoleInterceptor staffConsoles) {
        this.sanctions = sanctions;
        this.staffConsoles = staffConsoles;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        // The console perimeter goes first: a member without grants is refused
        // before the sanction gate or any handler sees the request (S-27).
        registry.addInterceptor(staffConsoles).addPathPatterns(PublicRoutes.STAFF_PREFIXES);
        registry.addInterceptor(sanctions).addPathPatterns("/api/**");
    }
}
